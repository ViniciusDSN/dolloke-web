import fs from 'node:fs';
import path from 'node:path';
import { db, kvGet, kvSet } from './db';
import { hub } from './events';
import { PATHS } from './paths';
import { aparelhoValido, playerIdValido, registrarAlias, songDir, songIdValido, textoCurto, numeroEntre, urlYoutube } from './safe';
import {
  capaUrl,
  lerInfo,
  lerLeaderboard,
  listarBiblioteca,
  montarLetra,
  obterMusica,
  registrarRecordes,
  salvarInfo,
  urlMidia,
} from './library';
import { DEFAULT_CONFIG, CORES_JOGADORES } from '../shared/constants';
import { calcularPontuacao } from '../shared/scoring';
import { normalizarNotas } from '../shared/notes';
import type {
  AppConfig,
  FilaItem,
  HistoricoItem,
  JobInfo,
  Jogador,
  LiveState,
  NotaAlvo,
  PitchFrame,
  SurpresaInterna,
  Tocando,
} from '../shared/types';

// ==========================================
// ESTADO AO VIVO (memória + SQLite)
// Antes: um JSON de 9 MB relido e regravado a cada clique e mandado inteiro
// para cada celular. Agora: estado pequeno em memória, salvo em segundo plano.
// ==========================================

interface Interno {
  state: LiveState;
  carregado: boolean;
  timerSalvar: ReturnType<typeof setTimeout> | null;
  timerAviso: ReturnType<typeof setTimeout> | null;
  notasCache: Map<string, NotaAlvo[]>;
  /** telas de TV/PC com o canal ao vivo aberto agora */
  telas?: { tv: number; pc: number };
  /** revela a música surpresa na hora certa */
  timerRevelar?: ReturnType<typeof setTimeout> | null;
}

/** Guarda a trilha de voz enviada (diagnóstico da pontuação); mantém só as 30 mais novas */
function guardarTrilha(songId: string, j: Jogador, frames: PitchFrame[], r: { score: number; pct: number; atraso: number }) {
  try {
    const dir = path.join(PATHS.JOBS_DIR, 'vozes');
    fs.mkdirSync(dir, { recursive: true });
    const nome = `${Date.now()}_${songId}_${j.id}.json`.replace(/[^\w.-]/g, '_');
    const meta = { songId, nome: j.nome, local: Boolean(j.deviceId), canal: j.canal ?? null, ...r };
    fs.writeFileSync(path.join(dir, nome), JSON.stringify({ meta, frames }));
    const velhos = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().slice(0, -30);
    for (const f of velhos) fs.rmSync(path.join(dir, f), { force: true });
  } catch (e) {
    console.warn('[Dolloke] não guardou a trilha de voz:', e);
  }
}

const g = globalThis as unknown as { __dollokeStore?: Interno };
const S: Interno =
  g.__dollokeStore ??
  ({
    state: { fila: [], tocando: null, jogadores: [], config: { ...DEFAULT_CONFIG } },
    carregado: false,
    timerSalvar: null,
    timerAviso: null,
    notasCache: new Map(),
  } satisfies Interno);
g.__dollokeStore = S;

/** Canal ao vivo de uma tela de TV/PC abriu (+1) ou fechou (-1) */
export function registrarTela(modo: string | null, delta: 1 | -1): void {
  if (modo !== 'tv' && modo !== 'pc') return;
  const t = (S.telas ??= { tv: 0, pc: 0 });
  t[modo] = Math.max(0, t[modo] + delta);
}

/** Pedido sem tela definida (veio do celular): se a tela do anfitrião atual não está aberta, usa a outra */
function escolherAnfitriao(c: AppConfig): void {
  const t = S.telas;
  if (!t || t[c.hostType] > 0) return;
  const outro = c.hostType === 'tv' ? 'pc' : 'tv';
  if (t[outro] > 0) c.hostType = outro;
}

function novoId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// ------------------------------------------
// Carregar / migrar
// ------------------------------------------

function carregar(): void {
  if (S.carregado) return;
  // se o banco falhar aqui, não marca como carregado: tenta de novo na próxima chamada
  const salvo = kvGet<LiveState>('estado');
  if (salvo) {
    S.state = {
      fila: Array.isArray(salvo.fila) ? salvo.fila : [],
      tocando: salvo.tocando ?? null,
      jogadores: Array.isArray(salvo.jogadores) ? salvo.jogadores : [],
      config: { ...DEFAULT_CONFIG, ...(salvo.config || {}) },
    };
  } else {
    migrarEstadoAntigo();
  }
  for (const i of S.state.fila) if (i.sp) registrarAlias(i.sp.alias, i.songId);
  if (S.state.tocando?.sp) registrarAlias(S.state.tocando.sp.alias, S.state.tocando.songId);
  S.carregado = true;
}

/** Pasta da música a partir de um item do estado antigo (só 1/3 dos itens tinha "folder") */
function pastaAntiga(h: Record<string, unknown>): string | null {
  if (songIdValido(h.folder)) return h.folder;
  for (const k of ['instrumentalUrl', 'vocalsUrl']) {
    const u = h[k];
    const m = typeof u === 'string' ? u.match(/[?&]folder=([^&]+)/) : null;
    if (m) {
      const f = decodeURIComponent(m[1]);
      if (songIdValido(f)) return f;
    }
  }
  if (typeof h.titulo === 'string') {
    const f = h.titulo.replace(/[^a-zA-Z0-9]/g, '_');
    if (songIdValido(f)) return f;
  }
  return null;
}

/** Importa o estado_fila.json antigo (uma vez): configurações, histórico (com fotos), títulos e links */
function migrarEstadoAntigo(): void {
  let antigo: Record<string, unknown> | null = null;
  try {
    antigo = JSON.parse(fs.readFileSync(PATHS.ESTADO_ANTIGO, 'utf-8'));
  } catch {
    antigo = null;
  }
  if (!antigo) {
    salvarAgora();
    return;
  }
  // volumes e efeitos vêm do antigo; atrasos e pontuação ficam no padrão novo (o cálculo de tempo mudou)
  const cfg = (antigo.config || {}) as Partial<AppConfig> & Record<string, unknown>;
  const config: AppConfig = { ...DEFAULT_CONFIG };
  for (const k of ['hostType', 'volumeGeral', 'instVolume', 'vocVolume', 'vocalsEnabled', 'micEffectsEnabled'] as const) {
    if (cfg[k] !== undefined && typeof cfg[k] === typeof DEFAULT_CONFIG[k]) {
      (config as unknown as Record<string, unknown>)[k] = cfg[k];
    }
  }

  // o arquivo antigo guarda do mais novo para o mais velho
  const historico = Array.isArray(antigo.historico) ? (antigo.historico as Record<string, unknown>[]) : [];

  // fotos: a mais recente de cada cantor vira arquivo (antes iam em base64 dentro do estado)
  const fotos = new Map<string, string | null>();
  for (const h of historico) {
    for (const j of Array.isArray(h.leaderboard) ? (h.leaderboard as Record<string, unknown>[]) : []) {
      const id = String(j.id ?? '');
      if (!playerIdValido(id) || fotos.has(id) || typeof j.foto !== 'string') continue;
      try {
        fotos.set(id, salvarFoto(id, j.foto) ?? null);
      } catch {
        fotos.set(id, null);
      }
    }
  }

  const infos = new Map<string, { titulo: string; ytId?: string }>();
  const banco = db();
  const inserir = banco.prepare('INSERT INTO historico (data, song_id, titulo, capa_url, jogadores) VALUES (?, ?, ?, ?, ?)');
  banco.exec('BEGIN');
  try {
    for (const h of [...historico].reverse()) {
      const songId = pastaAntiga(h);
      if (!songId) continue;
      const titulo = String(h.titulo || songId).slice(0, 200);
      const ytId = urlYoutube(h.ytUrl)?.id;
      infos.set(songId, { titulo, ytId: ytId ?? infos.get(songId)?.ytId });
      const thumb = typeof h.thumbnailUrl === 'string' && h.thumbnailUrl.startsWith('http') ? h.thumbnailUrl : null;
      const maxScore = Number(h.maxScore) || 0;
      const lb = Array.isArray(h.leaderboard) ? (h.leaderboard as Record<string, unknown>[]) : [];
      const jogadores = lb
        .map(j => ({
          nome: String(j.nome || 'Cantor').slice(0, 40),
          fotoUrl: fotos.get(String(j.id ?? '')) ?? null,
          score: Number(j.score) || 0,
          pct: maxScore ? Math.min(100, Math.round(((Number(j.score) || 0) / maxScore) * 100)) : undefined,
        }))
        .sort((a, b) => b.score - a.score);
      const data = Number(h.syncTimestamp) || Number(h.createdAt) || Number(h.id) || Date.now();
      inserir.run(data, songId, titulo, thumb, JSON.stringify(jogadores));
    }
    banco.exec('COMMIT');
  } catch (e) {
    banco.exec('ROLLBACK');
    throw e;
  }

  // músicas antigas sem info.json ganham o título com acento e o link do vídeo
  for (const [songId, { titulo, ytId }] of infos) {
    const dir = songDir(songId);
    if (!dir || !fs.existsSync(dir)) continue;
    const info = lerInfo(songId);
    const patch: Record<string, string> = {};
    if (!info.titulo) patch.titulo = titulo;
    if (!info.ytId && ytId) patch.ytId = ytId;
    if (Object.keys(patch).length) {
      try {
        salvarInfo(songId, patch);
      } catch { /* ignora */ }
    }
  }

  S.state = { fila: [], tocando: null, jogadores: [], config };
  salvarAgora();
  try {
    fs.renameSync(PATHS.ESTADO_ANTIGO, path.join(PATHS.DATA_DIR, 'estado_fila.migrado.json'));
  } catch { /* ignora */ }
}

function salvarAgora(): void {
  kvSet('estado', S.state);
}

/** Salva em segundo plano e avisa os aparelhos (agrupando mudanças seguidas) */
function mudou(): void {
  if (!S.timerSalvar) {
    S.timerSalvar = setTimeout(() => {
      S.timerSalvar = null;
      try {
        salvarAgora();
      } catch (e) {
        console.error('[Dolloke] falha ao salvar estado:', e);
      }
    }, 400);
  }
  if (!S.timerAviso) {
    S.timerAviso = setTimeout(() => {
      S.timerAviso = null;
      hub.emit('state', S.state);
    }, 30);
  }
}

export function getState(): LiveState {
  carregar();
  return S.state;
}

// ------------------------------------------
// Notas (gabarito) com cache
// ------------------------------------------

export function notasDaMusica(songId: string): NotaAlvo[] {
  const dir = songDir(songId);
  if (!dir) return [];
  const file = path.join(dir, 'notas.json');
  let chave = songId;
  try {
    chave += ':' + fs.statSync(file).mtimeMs;
  } catch {
    return [];
  }
  const c = S.notasCache.get(chave);
  if (c) return c;
  let notas: NotaAlvo[] = [];
  try {
    notas = normalizarNotas(JSON.parse(fs.readFileSync(file, 'utf-8')));
  } catch {
    notas = [];
  }
  S.notasCache.set(chave, notas);
  return notas;
}

// ------------------------------------------
// Fila
// ------------------------------------------

export function itemDaBiblioteca(songId: string): FilaItem | null {
  const m = obterMusica(songId);
  if (!m || !m.pronto) return null;
  return { id: novoId(), songId, titulo: m.titulo, artista: m.artista, capaUrl: m.capaUrl, status: 'pronto' };
}

export function adicionarNaFila(item: FilaItem): void {
  carregar();
  S.state.fila.push(item);
  mudou();
}

export function atualizarItemFila(filaId: string, patch: Partial<FilaItem>): void {
  carregar();
  const item = S.state.fila.find(i => i.id === filaId);
  if (!item) return;
  Object.assign(item, patch);
  mudou();
}

function corLivre(): string {
  const usadas = new Set(S.state.jogadores.map(j => j.cor));
  return CORES_JOGADORES.find(c => !usadas.has(c)) ?? CORES_JOGADORES[S.state.jogadores.length % CORES_JOGADORES.length];
}

/** Foto do cantor: recebe dataURL pequeno, grava em arquivo, devolve URL */
function salvarFoto(playerId: string, foto: unknown): string | null | undefined {
  if (foto === null) return null;
  if (typeof foto !== 'string') return undefined;
  if (foto.startsWith('/api/foto/')) return foto;
  const m = foto.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return undefined;
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 400_000) return undefined;
  fs.mkdirSync(PATHS.FOTOS, { recursive: true });
  for (const ext of ['jpeg', 'png', 'webp']) {
    try {
      fs.unlinkSync(path.join(PATHS.FOTOS, `${playerId}.${ext}`));
    } catch { /* não existia */ }
  }
  fs.writeFileSync(path.join(PATHS.FOTOS, `${playerId}.${m[1]}`), buf);
  return `/api/foto/${playerId}?v=${Date.now().toString(36)}`;
}

function montarTocando(item: FilaItem): Tocando | null {
  if (!item.songId) return null;
  const inst = urlMidia(item.songId, 'instrumental');
  const voc = urlMidia(item.songId, 'vocal');
  if (!inst || !voc) return null;
  const info = lerInfo(item.songId);
  return {
    filaId: item.id,
    songId: item.songId,
    titulo: item.titulo,
    artista: item.artista,
    capaUrl: item.capaUrl ?? capaUrl(item.songId, info),
    instrumentalUrl: inst,
    vocalUrl: voc,
    lufs: typeof info.lufs === 'number' ? info.lufs : null,
    duracao: typeof info.duracao === 'number' ? info.duracao : undefined,
    fase: 'lobby',
    isPlaying: false,
    anchor: { pos: 0, at: Date.now(), playing: false },
    recordes: lerLeaderboard(item.songId).slice(0, 5),
  };
}

function registrarHistorico(t: Tocando, jogadores: Jogador[]): void {
  db()
    .prepare('INSERT INTO historico (data, song_id, titulo, capa_url, jogadores) VALUES (?, ?, ?, ?, ?)')
    .run(
      Date.now(),
      t.songId,
      t.titulo,
      t.capaUrl && !t.capaUrl.startsWith('data:') ? t.capaUrl : null,
      JSON.stringify(
        [...jogadores]
          .sort((a, b) => b.score - a.score)
          // quem cantou sem pontuar entra com 0 (o ranking da noite ignora 0)
          .map(j => (j.semPontos ? { nome: j.nome, fotoUrl: j.fotoUrl, score: 0, v: 2, semPontos: true } : { nome: j.nome, fotoUrl: j.fotoUrl, score: j.score, pct: j.pct, v: 2 })),
      ),
    );
  hub.emit('history');
}

export function listarHistorico(limite = 30): HistoricoItem[] {
  const rows = db()
    .prepare('SELECT id, data, song_id, titulo, capa_url, jogadores FROM historico ORDER BY id DESC LIMIT ?')
    .all(Math.min(200, Math.max(1, limite)));
  return rows.map(r => ({
    id: Number(r.id),
    data: Number(r.data),
    songId: String(r.song_id),
    titulo: String(r.titulo),
    capaUrl: (r.capa_url as string | null) ?? null,
    jogadores: (() => {
      try {
        return JSON.parse(String(r.jogadores));
      } catch {
        return [];
      }
    })(),
  }));
}

// ------------------------------------------
// Ações vindas dos aparelhos
// ------------------------------------------

type Body = Record<string, unknown>;

export function aplicarAcao(body: Body): { ok: boolean; erro?: string; dados?: unknown } {
  carregar();
  const st = S.state;
  const acao = String(body.action || '');

  switch (acao) {
    case 'ADD_SONG': {
      if (!songIdValido(body.songId)) return { ok: false, erro: 'Música inválida' };
      const item = itemDaBiblioteca(body.songId);
      if (!item) return { ok: false, erro: 'Música não está pronta' };
      if (body.surpresa === true) {
        if (!aparelhoValido(body.aparelho)) return { ok: false, erro: 'Aparelho não identificado' };
        marcarSurpresa(item, body.aparelho, false);
      }
      st.fila.push(item);
      break;
    }
    case 'REMOVE':
      st.fila = st.fila.filter(i => i.id !== body.id);
      break;

    case 'MOVE': {
      const index = Number(body.index);
      const dir = Number(body.direction) > 0 ? 1 : -1;
      const alvo = index + dir;
      if (Number.isInteger(index) && index >= 0 && alvo >= 0 && alvo < st.fila.length && index < st.fila.length) {
        [st.fila[index], st.fila[alvo]] = [st.fila[alvo], st.fila[index]];
      }
      break;
    }
    case 'SHUFFLE':
      for (let i = st.fila.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [st.fila[i], st.fila[j]] = [st.fila[j], st.fila[i]];
      }
      break;

    case 'SET_HOST_TYPE':
      if (body.type === 'pc' || body.type === 'tv') st.config.hostType = body.type;
      break;

    case 'SET_CONFIG': {
      const c = st.config;
      const num = (k: keyof AppConfig, min: number, max: number) => {
        const v = numeroEntre(body[k], min, max);
        if (v !== null) (c as unknown as Record<string, unknown>)[k] = v;
      };
      const bool = (k: keyof AppConfig) => {
        if (typeof body[k] === 'boolean') (c as unknown as Record<string, unknown>)[k] = body[k];
      };
      num('volumeGeral', 0, 1);
      num('instVolume', 0, 1);
      num('vocVolume', 0, 1);
      num('latencyCelular', 0, 1000);
      num('latencyPC', 0, 1000);
      bool('vocalsEnabled');
      bool('micEffectsEnabled');
      bool('micEnabled');
      bool('scoringEnabled');
      bool('normalizarVolume');
      c.graficoAoVivo = false; // pontuação ao vivo saiu (confundia e pesava no celular)
      if (body.dificuldade === 'facil' || body.dificuldade === 'normal' || body.dificuldade === 'dificil') {
        c.dificuldade = body.dificuldade;
      }
      break;
    }

    case 'PLAY': {
      const idx = body.id ? st.fila.findIndex(i => i.id === body.id) : st.fila.findIndex(i => i.status === 'pronto');
      if (idx === -1) return { ok: false, erro: 'Nenhuma música pronta na fila' };
      const t = montarTocando(st.fila[idx]);
      if (!t) return { ok: false, erro: 'Arquivos da música não encontrados' };
      const sp = st.fila[idx].sp;
      if (sp) t.sp = { ...sp, revelada: false, revelarEm: momentoRevelar(t.songId) };
      st.tocando = t;
      agendarRevelacao(); // limpa o cronômetro de uma surpresa anterior
      st.jogadores = [];
      st.config.micEnabled = false;
      if (body.host === 'pc' || body.host === 'tv') st.config.hostType = body.host;
      else escolherAnfitriao(st.config);
      st.fila.splice(idx, 1);
      break;
    }

    case 'JOIN_LOBBY':
    case 'UPDATE_PLAYER': {
      const p = (body.player || {}) as Body;
      if (!playerIdValido(p.id)) return { ok: false, erro: 'Cantor inválido' };
      const existente = st.jogadores.find(j => j.id === p.id);
      if (acao === 'JOIN_LOBBY' && !existente) {
        if (!st.tocando || st.tocando.fase !== 'lobby') return { ok: false, erro: 'Lobby fechado' };
        const foto = salvarFoto(p.id, p.foto ?? p.fotoUrl);
        st.jogadores.push({
          id: p.id,
          nome: textoCurto(p.nome, 40) || 'Voz Misteriosa',
          fotoUrl: foto ?? null,
          deviceId: typeof p.deviceId === 'string' ? p.deviceId.slice(0, 200) : undefined,
          canal: p.canal === 'L' || p.canal === 'R' ? p.canal : undefined,
          cor: corLivre(),
          score: 0,
          ...(p.semPontos === true ? { semPontos: true } : {}),
        });
      } else if (existente) {
        if (typeof p.nome === 'string') existente.nome = textoCurto(p.nome, 40) || existente.nome;
        const foto = salvarFoto(p.id, p.foto ?? p.fotoUrl);
        if (foto !== undefined) existente.fotoUrl = foto;
        if (typeof p.deviceId === 'string') existente.deviceId = p.deviceId.slice(0, 200);
        if (p.canal === 'L' || p.canal === 'R' || p.canal === 'mix') existente.canal = p.canal === 'mix' ? undefined : p.canal;
        if (typeof p.semPontos === 'boolean') {
          if (p.semPontos) existente.semPontos = true;
          else delete existente.semPontos;
        }
      }
      break;
    }
    case 'REMOVE_PLAYER':
      st.jogadores = st.jogadores.filter(j => j.id !== body.playerId);
      break;

    case 'START_SONG':
      if (st.tocando && st.tocando.fase === 'lobby') {
        // a tela que apertou "Começar" (TV ou PC) é quem toca o som
        if (body.host === 'pc' || body.host === 'tv') st.config.hostType = body.host;
        else escolherAnfitriao(st.config);
        st.tocando.fase = 'cantando';
        st.tocando.isPlaying = false;
        st.tocando.anchor = { pos: 0, at: Date.now(), playing: false };
        st.config.micEnabled = false;
        for (const j of st.jogadores) {
          j.score = 0;
          j.pct = undefined;
          j.enviou = false;
        }
      }
      break;

    case 'TOGGLE_PLAY':
      if (st.tocando && st.tocando.fase === 'cantando') st.tocando.isPlaying = !st.tocando.isPlaying;
      break;

    case 'END_SONG':
      // a música chegou ao fim no anfitrião: os celulares mandam a trilha e aparece o pódio
      if (st.tocando && st.tocando.fase === 'cantando' && (!body.filaId || body.filaId === st.tocando.filaId)) {
        st.tocando.fase = 'resultado';
        st.tocando.isPlaying = false;
        if (st.tocando.sp) st.tocando.sp.revelada = true;
        st.tocando.anchor = { pos: st.tocando.anchor.pos, at: Date.now(), playing: false };
      }
      break;

    case 'SEEK': {
      const pos = numeroEntre(body.pos, 0, 3600);
      if (st.tocando && pos !== null) {
        st.tocando.seek = { pos, n: (st.tocando.seek?.n ?? 0) + 1 };
      }
      break;
    }

    case 'ANCHOR': {
      // Enviado pelo anfitrião (TV/PC). Vai só como evento leve, sem reenviar o estado todo.
      if (!st.tocando) break;
      const pos = numeroEntre(body.pos, 0, 3600);
      if (pos === null) break;
      const atCliente = Number(body.at);
      const at = Number.isFinite(atCliente) && Math.abs(atCliente - Date.now()) < 3000 ? atCliente : Date.now();
      const playing = body.playing === true;
      st.tocando.anchor = { pos, at, playing };
      hub.emit('anchor', st.tocando.anchor);
      agendarRevelacao();
      let avisar = false;
      if (st.tocando.isPlaying !== playing) {
        st.tocando.isPlaying = playing; // mudou play/pause: avisa todo mundo
        avisar = true;
      }
      // música antiga sem duração no info.json: o anfitrião sabe pelo áudio
      const dur = numeroEntre(body.dur, 1, 7200);
      if (dur !== null && !st.tocando.duracao) {
        st.tocando.duracao = Math.round(dur * 100) / 100;
        try {
          salvarInfo(st.tocando.songId, { duracao: st.tocando.duracao });
        } catch { /* pasta sumiu */ }
        avisar = true;
      }
      if (avisar) break;
      agendarSalvar();
      return { ok: true };
    }

    case 'SUBMIT_TRACK': {
      if (!st.tocando || !playerIdValido(body.playerId)) return { ok: false, erro: 'Sem música tocando' };
      const player = st.jogadores.find(j => j.id === body.playerId);
      if (!player) return { ok: false, erro: 'Cantor não está na partida' };
      const frames = Array.isArray(body.frames) ? (body.frames as unknown[]) : [];
      const limpos: PitchFrame[] = [];
      for (const f of frames.slice(0, 200_000)) {
        if (Array.isArray(f) && typeof f[0] === 'number' && typeof f[1] === 'number' && Number.isFinite(f[0]) && Number.isFinite(f[1])) {
          limpos.push([f[0], f[1]]);
        }
      }
      const r = calcularPontuacao(notasDaMusica(st.tocando.songId), limpos, st.config.dificuldade);
      guardarTrilha(st.tocando.songId, player, limpos, r);
      player.score = r.score;
      player.pct = r.pct;
      player.atraso = r.atraso;
      player.enviou = true;
      break;
    }

    case 'FINISH': {
      if (!st.tocando) break;
      // pedido atrasado de outra música (ex.: tela espelho) não derruba a atual
      if (body.filaId && body.filaId !== st.tocando.filaId) return { ok: true };
      const t = st.tocando;
      if (body.completed === true && st.config.scoringEnabled && st.jogadores.some(j => !j.semPontos)) {
        try {
          t.recordes = registrarRecordes(
            t.songId,
            st.jogadores.filter(j => !j.semPontos).map(j => ({ nome: j.nome, score: j.score, pct: j.pct })),
          ).slice(0, 5);
        } catch (e) {
          console.error('[Dolloke] falha ao gravar recordes:', e);
        }
      }
      registrarHistorico(t, st.jogadores);
      st.tocando = null;
      st.jogadores = [];
      break;
    }

    case 'CANCEL':
      if (st.tocando) {
        const t = st.tocando;
        const sp = t.sp && !t.sp.revelada ? { dono: t.sp.dono, alias: t.sp.alias, nova: t.sp.nova } : undefined;
        st.fila.unshift({ id: t.filaId, songId: t.songId, titulo: t.titulo, artista: t.artista, capaUrl: t.capaUrl, status: 'pronto', ...(sp ? { sp } : {}) });
        st.tocando = null;
        st.jogadores = [];
      }
      break;

    case 'CLEAR_HISTORY':
      db().prepare('DELETE FROM historico').run();
      hub.emit('history');
      return { ok: true };

    default:
      return { ok: false, erro: 'Ação desconhecida' };
  }

  mudou();
  return { ok: true };
}

function agendarSalvar(): void {
  if (S.timerSalvar) return;
  S.timerSalvar = setTimeout(() => {
    S.timerSalvar = null;
    try {
      salvarAgora();
    } catch { /* tenta de novo na próxima */ }
  }, 2000);
}

/** Usado pelo processamento: marca item da fila como pronto/erro */
export function finalizarItemFila(filaId: string | null, songId: string | null, erro?: string): void {
  carregar();
  if (!filaId) return;
  const item = S.state.fila.find(i => i.id === filaId);
  if (!item) return;
  if (erro) {
    item.status = 'erro';
    item.erro = erro;
  } else if (songId) {
    const m = obterMusica(songId);
    item.status = m?.pronto ? 'pronto' : 'erro';
    item.songId = songId;
    if (item.sp) registrarAlias(item.sp.alias, songId);
    if (m) {
      item.titulo = m.titulo;
      item.capaUrl = m.capaUrl;
      item.artista = m.artista;
    }
    if (!m?.pronto) item.erro = 'Arquivos de áudio não foram gerados';
  }
  mudou();
}

export function totalBiblioteca(): number {
  return listarBiblioteca().length;
}

// ------------------------------------------
// Música surpresa
// Só o aparelho que pediu vê nome e capa; os outros recebem "Música surpresa" e um id falso.
// Revela para todos uns segundos depois de começar (ou logo antes da primeira linha).
// ------------------------------------------

const REVELAR_EM = 8; // s de música antes de revelar

/** Marca um item novo da fila como surpresa de um aparelho */
export function marcarSurpresa(item: FilaItem, aparelho: string, nova: boolean): void {
  const alias = 'surpresa-' + novoId();
  item.sp = { dono: aparelho, alias, nova };
  registrarAlias(alias, item.songId);
}

/** 8 s de música, ou 1 s antes da primeira linha da letra se ela vier antes */
function momentoRevelar(songId: string): number {
  try {
    const l = montarLetra(songId, songDir(songId) ?? '');
    const primeira = l.linhas[0];
    if (primeira) return Math.max(0, Math.min(REVELAR_EM, primeira.t + (l.offset || 0) - 1));
  } catch { /* sem letra: usa os 8 s */ }
  return REVELAR_EM;
}

function revelar(): void {
  const t = S.state.tocando;
  if (!t?.sp || t.sp.revelada) return;
  t.sp.revelada = true;
  mudou();
}

/** Com a música tocando, revela quando a posição chegar no ponto marcado (refeito a cada âncora) */
function agendarRevelacao(): void {
  if (S.timerRevelar) {
    clearTimeout(S.timerRevelar);
    S.timerRevelar = null;
  }
  const t = S.state.tocando;
  if (!t?.sp || t.sp.revelada || t.fase !== 'cantando' || !t.anchor.playing) return;
  const pos = t.anchor.pos + (Date.now() - t.anchor.at) / 1000;
  const falta = Math.max(0, ((t.sp.revelarEm ?? REVELAR_EM) - pos) * 1000);
  S.timerRevelar = setTimeout(() => {
    S.timerRevelar = null;
    revelar();
  }, falta);
}

const TITULO_SURPRESA = 'Música surpresa';

function verItem(i: FilaItem, aparelho: string | null): FilaItem {
  if (!i.sp) return i;
  const { sp, ...resto } = i;
  if (sp.dono === aparelho) return { ...resto, surpresa: 'minha' };
  return {
    ...resto,
    songId: resto.songId ? sp.alias : null,
    titulo: TITULO_SURPRESA,
    artista: undefined,
    capaUrl: null,
    erro: resto.erro ? 'Não deu para preparar a música surpresa' : undefined,
    surpresa: 'oculta',
  };
}

function verTocando(t: Tocando, aparelho: string | null): Tocando {
  if (!t.sp) return t;
  const { sp, ...resto } = t;
  // id e áudio sempre pelo id falso enquanto ela toca: na revelação a TV não recarrega nada
  const trocar = (u: string) => u.replace(`/api/media/${encodeURIComponent(t.songId)}/`, `/api/media/${sp.alias}/`);
  const base: Tocando = { ...resto, songId: sp.alias, instrumentalUrl: trocar(t.instrumentalUrl), vocalUrl: trocar(t.vocalUrl), revelarEm: sp.revelarEm };
  if (sp.revelada) return { ...base, surpresa: 'revelada' };
  if (sp.dono === aparelho) return { ...base, surpresa: 'minha' };
  return { ...base, titulo: TITULO_SURPRESA, artista: undefined, capaUrl: null, recordes: [], surpresa: 'oculta' };
}

/** Estado do jeito que um aparelho pode ver (surpresas dos outros escondidas) */
export function estadoPara(aparelho: string | null): LiveState {
  const st = getState();
  if (!st.tocando?.sp && !st.fila.some(i => i.sp)) return st;
  return { ...st, fila: st.fila.map(i => verItem(i, aparelho)), tocando: st.tocando ? verTocando(st.tocando, aparelho) : null };
}

/** Surpresa ainda escondida ligada a um processamento (download da música ou notas refeitas) */
function surpresaDoJob(j: JobInfo): SurpresaInterna | null {
  const st = getState();
  for (const i of st.fila) {
    if (i.sp && ((j.filaId && i.id === j.filaId) || (j.songId && i.songId === j.songId))) return i.sp;
  }
  const t = st.tocando;
  if (t?.sp && !t.sp.revelada && ((j.filaId && t.filaId === j.filaId) || j.songId === t.songId)) return t.sp;
  return null;
}

export function jobPara(j: JobInfo, aparelho: string | null): JobInfo {
  const sp = surpresaDoJob(j);
  if (!sp || sp.dono === aparelho) return j;
  return { ...j, titulo: TITULO_SURPRESA, songId: null, erro: j.erro ? 'Não deu para preparar a música surpresa' : undefined };
}

/** Músicas baixadas para uma surpresa: ficam fora da biblioteca dos outros até serem reveladas */
export function ocultasNaBiblioteca(aparelho: string | null): Set<string> {
  const st = getState();
  const ids = new Set<string>();
  for (const i of st.fila) if (i.sp?.nova && i.sp.dono !== aparelho && i.songId) ids.add(i.songId);
  const t = st.tocando;
  if (t?.sp?.nova && !t.sp.revelada && t.sp.dono !== aparelho) ids.add(t.songId);
  return ids;
}
