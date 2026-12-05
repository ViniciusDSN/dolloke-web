import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, type ChildProcess } from 'node:child_process';
import { db } from './db';
import { hub } from './events';
import { PATHS } from './paths';
import { invalidarBiblioteca } from './library';
import { atualizarItemFila, finalizarItemFila } from './store';
import type { JobInfo } from '../shared/types';

// ==========================================
// FILA DE PROCESSAMENTO NO SERVIDOR
// Antes quem disparava o processamento era a aba aberta no PC (fechou, parou).
// Agora o servidor guarda a fila no banco e processa até 2 músicas juntas, em esteira:
// o motor tem travas por recurso (uma separação por vez na GPU, uma letra por vez na CPU),
// então enquanto uma música faz a letra a próxima já baixa e separa.
// Tudo roda com prioridade abaixo do normal: a música tocando vem primeiro.
// ==========================================

const MAX_JUNTOS = 2;

export type Etapa = 'separar' | 'notas' | 'letra' | 'volume';

export interface ParamsBaixar {
  ytUrl: string;
  ytId: string;
  songId: string;
  titulo: string;
  artista?: string;
  lrc?: string;
  capaUrl?: string | null;
  duracao?: number;
}

interface Worker {
  rodando: boolean;
  /** jobs rodando agora (id -> processo) */
  atuais: Map<string, { proc: ChildProcess; songId: string | null }>;
  timer: ReturnType<typeof setTimeout> | null;
  /** quando o timer foi marcado (timer velho = perdido numa recarga do servidor) */
  timerEm?: number;
  ultimoAviso: Map<string, number>;
}
const g = globalThis as unknown as { __dollokeWorker?: Worker };
const W: Worker = g.__dollokeWorker ?? { rodando: false, atuais: new Map(), timer: null, ultimoAviso: new Map() };
W.atuais ??= new Map(); // objeto antigo de antes desta versão (recarga do servidor)
g.__dollokeWorker = W;

function linhaParaJob(r: Record<string, unknown>): JobInfo {
  return {
    id: String(r.id),
    tipo: r.tipo as JobInfo['tipo'],
    songId: (r.song_id as string | null) ?? null,
    filaId: (r.fila_id as string | null) ?? null,
    titulo: String(r.titulo),
    status: r.status as JobInfo['status'],
    progresso: Number(r.progresso) || 0,
    etapa: String(r.etapa || ''),
    erro: (r.erro as string | null) ?? undefined,
  };
}

export function obterJob(id: string): JobInfo | null {
  const r = db().prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  return r ? linhaParaJob(r) : null;
}

export function listarJobs(): JobInfo[] {
  return db()
    .prepare(
      "SELECT * FROM jobs WHERE status IN ('fila','rodando') OR atualizado_em > ? ORDER BY criado_em DESC LIMIT 50",
    )
    .all(Date.now() - 60 * 60 * 1000)
    .map(linhaParaJob);
}

function criarJob(tipo: JobInfo['tipo'], titulo: string, songId: string | null, filaId: string | null, params: unknown): JobInfo {
  const id = 'job' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const agora = Date.now();
  db()
    .prepare(
      "INSERT INTO jobs (id, tipo, song_id, fila_id, titulo, params, status, progresso, etapa, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, 'fila', 0, 'Na fila', ?, ?)",
    )
    .run(id, tipo, songId, filaId, titulo, JSON.stringify(params), agora, agora);
  const job = obterJob(id)!;
  hub.emit('job', job);
  garantirWorker();
  return job;
}

export function enfileirarDownload(p: ParamsBaixar, filaId: string): JobInfo {
  return criarJob('baixar', p.titulo, p.songId, filaId, p);
}

export function enfileirarReprocessamento(songId: string, titulo: string, etapas: Etapa[]): JobInfo {
  // não duplica se já tem um pendente para a mesma música
  const pend = db()
    .prepare("SELECT id FROM jobs WHERE song_id = ? AND tipo = 'reprocessar' AND status IN ('fila','rodando')")
    .get(songId);
  if (pend) return obterJob(String(pend.id))!;
  return criarJob('reprocessar', titulo, songId, null, { songId, etapas });
}

/**
 * Música entrou na fila com o gabarito antigo (pyin, sem "metodo": "crepe")? Refaz só as notas
 * em segundo plano (~8 s): as antigas tinham buracos em voz distorcida e notas graves falsas.
 */
export function atualizarNotasAntigas(songId: string, titulo: string): void {
  try {
    const dir = path.join(PATHS.BIBLIOTECA, songId);
    const arq = path.join(dir, 'notas.json');
    if (!fs.existsSync(arq)) return;
    const n = JSON.parse(fs.readFileSync(arq, 'utf8')) as { metodo?: string };
    if (n.metodo === 'crepe') return;
    enfileirarReprocessamento(songId, titulo, ['notas']);
  } catch { /* arquivo ruim: o reprocessamento manual resolve */ }
}

function atualizar(id: string, patch: Partial<{ status: string; progresso: number; etapa: string; erro: string | null }>, forcarAviso = false): void {
  const campos: string[] = [];
  const valores: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    campos.push(`${k} = ?`);
    valores.push(v);
  }
  campos.push('atualizado_em = ?');
  valores.push(Date.now());
  db().prepare(`UPDATE jobs SET ${campos.join(', ')} WHERE id = ?`).run(...valores, id);
  const agora = Date.now();
  if (forcarAviso || agora - (W.ultimoAviso.get(id) ?? 0) > 400) {
    W.ultimoAviso.set(id, agora);
    const job = obterJob(id);
    if (job) hub.emit('job', job);
  }
}

export function cancelarJob(id: string): boolean {
  const job = obterJob(id);
  if (!job || (job.status !== 'fila' && job.status !== 'rodando')) return false;
  const rodando = W.atuais.get(id);
  if (rodando?.proc.pid) {
    // mata o processo e os filhos (separação roda em outro Python)
    spawn('taskkill', ['/PID', String(rodando.proc.pid), '/T', '/F'], { windowsHide: true });
  }
  atualizar(id, { status: 'cancelado', etapa: 'Cancelado' }, true);
  if (job.filaId) finalizarItemFila(job.filaId, null, 'Processamento cancelado');
  return true;
}

export function repetirJob(id: string): JobInfo | null {
  const job = obterJob(id);
  if (!job || job.status === 'fila' || job.status === 'rodando') return job;
  atualizar(id, { status: 'fila', progresso: 0, etapa: 'Na fila', erro: null }, true);
  if (job.filaId) atualizarItemFila(job.filaId, { status: 'aguardando', erro: undefined });
  garantirWorker();
  return obterJob(id);
}

// ------------------------------------------
// Worker
// ------------------------------------------

export function garantirWorker(): void {
  if (!W.rodando) {
    W.rodando = true;
    // processos que estavam rodando quando o servidor caiu voltam para a fila
    db().prepare("UPDATE jobs SET status = 'fila', etapa = 'Na fila (retomado)' WHERE status = 'rodando'").run();
  }
  // processo que já terminou mas ficou marcado (recarga do servidor no meio)
  for (const [id, a] of W.atuais) {
    if (a.proc.exitCode !== null || a.proc.signalCode !== null) W.atuais.delete(id);
  }
  // timer que nunca disparou (o módulo foi recarregado)
  if (W.timer && Date.now() - (W.timerEm ?? 0) > 5000) {
    clearTimeout(W.timer);
    W.timer = null;
  }
  if (W.atuais.size < MAX_JUNTOS && !W.timer) agendar(50);
}

function agendar(ms: number): void {
  W.timerEm = Date.now();
  W.timer = setTimeout(proximo, ms);
}

function proximo(): void {
  W.timer = null;
  while (W.atuais.size < MAX_JUNTOS) {
    // o mais antigo da fila, sem pegar duas vezes a mesma música ao mesmo tempo
    const ocupadas = new Set([...W.atuais.values()].map(a => a.songId).filter(Boolean));
    const r = db()
      .prepare("SELECT * FROM jobs WHERE status = 'fila' ORDER BY criado_em ASC LIMIT 20")
      .all()
      .find(l => !l.song_id || !ocupadas.has(String(l.song_id)));
    if (!r) return;
    executar(linhaParaJob(r), JSON.parse(String(r.params)));
  }
}

function executar(job: JobInfo, params: Record<string, unknown>): void {
  if (!fs.existsSync(PATHS.ENGINE_PY)) {
    const msg = `Motor Python não instalado (${PATHS.ENGINE_PY}). Rode scripts\\setup.ps1.`;
    atualizar(job.id, { status: 'erro', erro: msg, etapa: 'Erro' }, true);
    if (job.filaId) finalizarItemFila(job.filaId, null, msg);
    agendar(50);
    return;
  }
  fs.mkdirSync(PATHS.JOBS_DIR, { recursive: true });
  const jobFile = path.join(PATHS.JOBS_DIR, `${job.id}.json`);
  fs.writeFileSync(
    jobFile,
    JSON.stringify({ ...params, tipo: job.tipo, dataDir: PATHS.DATA_DIR, runnerDir: PATHS.RUNNER_DIR, jobId: job.id }),
    'utf-8',
  );

  atualizar(job.id, { status: 'rodando', progresso: 1, etapa: 'Iniciando' }, true);
  if (job.filaId) atualizarItemFila(job.filaId, { status: 'processando', jobId: job.id });

  const proc = spawn(PATHS.ENGINE_PY, ['-u', PATHS.ENGINE_SCRIPT, jobFile], {
    cwd: path.dirname(PATHS.ENGINE_SCRIPT),
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    windowsHide: true,
    shell: false,
  });
  W.atuais.set(job.id, { proc, songId: job.songId });

  let songId = job.songId;
  let fim = false;
  let ultimoErro = '';
  const stderrTail: string[] = [];

  readline.createInterface({ input: proc.stdout! }).on('line', linha => {
    if (!linha.startsWith('@@')) return;
    let ev: Record<string, unknown>;
    try {
      ev = JSON.parse(linha.slice(2));
    } catch {
      return;
    }
    if (ev.tipo === 'progresso') {
      atualizar(job.id, { progresso: Math.round(Number(ev.pct) || 0), etapa: String(ev.etapa || '') });
    } else if (ev.tipo === 'fim') {
      fim = true;
      if (typeof ev.songId === 'string') songId = ev.songId;
    } else if (ev.tipo === 'erro') {
      ultimoErro = String(ev.msg || 'Erro no processamento');
    }
  });
  readline.createInterface({ input: proc.stderr! }).on('line', linha => {
    stderrTail.push(linha);
    if (stderrTail.length > 15) stderrTail.shift();
  });

  proc.on('close', code => {
    W.atuais.delete(job.id);
    try {
      fs.unlinkSync(jobFile);
    } catch { /* ignora */ }
    const atual = obterJob(job.id);
    if (atual?.status === 'cancelado') {
      // já tratado em cancelarJob
    } else if (fim && code === 0) {
      atualizar(job.id, { status: 'ok', progresso: 100, etapa: 'Pronto' }, true);
      invalidarBiblioteca();
      if (job.filaId) finalizarItemFila(job.filaId, songId);
    } else {
      const msg = ultimoErro || stderrTail.slice(-3).join(' | ') || `Processo terminou com código ${code}`;
      atualizar(job.id, { status: 'erro', erro: msg.slice(0, 500), etapa: 'Erro' }, true);
      if (job.filaId) finalizarItemFila(job.filaId, null, msg.slice(0, 300));
      invalidarBiblioteca();
    }
    agendar(200);
  });
  proc.on('error', err => {
    ultimoErro = `Não foi possível iniciar o Python: ${err.message}`;
  });
}
