import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from './paths';
import { songDir, songIdValido } from './safe';
import { hub } from './events';
import type { BibliotecaItem, LeaderboardEntry, LetraData, LetraLinha, LetraTipo } from '../shared/types';
import { ehLrcSincronizado, parseLrc } from '../shared/lyrics';

// ==========================================
// BIBLIOTECA (pastas em biblioteca/<id>)
// Índice em memória; nada de imagem em base64: capas e áudios saem por URL.
// ==========================================

export interface InfoMusica {
  id?: string;
  titulo?: string;
  artista?: string;
  ytId?: string;
  ytUrl?: string;
  duracao?: number;
  criadoEm?: number;
  versaoPipeline?: number;
  modelo?: string;
  lufs?: number | null;
  lyricsOffset?: number;
  thumbnailUrl?: string;
  thumbnail?: string;
  thumbnails?: { url: string }[];
  letra?: {
    fonte?: 'lrclib' | 'manual' | 'whisper';
    porPalavra?: boolean;
    verificacao?: { status: 'ok' | 'suspeita' | 'transcrita' | 'sem_verificacao'; similaridade?: number };
  };
}

const EXT_AUDIO = ['.mp3', '.m4a', '.ogg', '.opus', '.wav', '.flac'];
const EXT_IMG = ['.jpg', '.jpeg', '.png', '.webp'];

export type TipoMidia = 'instrumental' | 'vocal' | 'capa';

interface Cache {
  itens: BibliotecaItem[];
  quando: number;
  sujo: boolean;
}
const g = globalThis as unknown as { __dollokeLib?: Cache };
const cache: Cache = g.__dollokeLib ?? { itens: [], quando: 0, sujo: true };
g.__dollokeLib = cache;

export function invalidarBiblioteca(avisar = true): void {
  cache.sujo = true;
  if (avisar) hub.emit('library');
}

/** Acha o arquivo de mídia de uma música (ex.: instrumental.mp3) */
export function arquivoMidia(id: string, tipo: TipoMidia): { file: string; mtime: number; size: number } | null {
  const dir = songDir(id);
  if (!dir || !fs.existsSync(dir)) return null;
  const exts = tipo === 'capa' ? EXT_IMG : EXT_AUDIO;
  for (const ext of exts) {
    const file = path.join(dir, tipo + ext);
    try {
      const st = fs.statSync(file);
      if (st.isFile()) return { file, mtime: Math.floor(st.mtimeMs), size: st.size };
    } catch { /* tenta a próxima extensão */ }
  }
  return null;
}

export function urlMidia(id: string, tipo: TipoMidia): string | null {
  const a = arquivoMidia(id, tipo);
  return a ? `/api/media/${encodeURIComponent(id)}/${tipo}?v=${a.mtime.toString(36)}` : null;
}

export function lerInfo(id: string): InfoMusica {
  const dir = songDir(id);
  if (!dir) return {};
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'info.json'), 'utf-8')) as InfoMusica;
  } catch {
    return {};
  }
}

export function salvarInfo(id: string, patch: Partial<InfoMusica>): InfoMusica {
  const dir = songDir(id);
  if (!dir || !fs.existsSync(dir)) throw new Error('Música não encontrada');
  const info = { ...lerInfo(id), ...patch, id };
  const tmp = path.join(dir, 'info.json.tmp');
  fs.writeFileSync(tmp, JSON.stringify(info, null, 2), 'utf-8');
  fs.renameSync(tmp, path.join(dir, 'info.json'));
  invalidarBiblioteca();
  return info;
}

export function capaUrl(id: string, info?: InfoMusica): string | null {
  // miniatura de 320 px (a capa original do YouTube tem 1280 px)
  const local = urlMidia(id, 'capa');
  if (local) return `${local}&p=1`;
  const i = info ?? lerInfo(id);
  return i.thumbnailUrl || i.thumbnail || i.thumbnails?.[0]?.url || null;
}

export function lerLeaderboard(id: string): LeaderboardEntry[] {
  const dir = songDir(id);
  if (!dir) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'leaderboard.json'), 'utf-8'));
    return Array.isArray(raw) ? ordenarLeaderboard(raw) : [];
  } catch {
    return [];
  }
}

/** Novos (v2) primeiro, por pontuação; depois os do sistema antigo */
export function ordenarLeaderboard(lb: LeaderboardEntry[]): LeaderboardEntry[] {
  return lb
    .filter(e => e && typeof e.nome === 'string' && typeof e.score === 'number')
    .sort((a, b) => (b.v === 2 ? 1 : 0) - (a.v === 2 ? 1 : 0) || b.score - a.score);
}

export function salvarLeaderboard(id: string, lb: LeaderboardEntry[]): void {
  const dir = songDir(id);
  if (!dir || !fs.existsSync(dir)) throw new Error('Música não encontrada');
  const limpo = ordenarLeaderboard(
    lb.map(e => ({
      nome: String(e.nome).slice(0, 40),
      score: Math.round(Number(e.score) || 0),
      pct: typeof e.pct === 'number' && e.pct >= 0 && e.pct <= 100 ? Math.round(e.pct) : undefined,
      date: e.date,
      v: e.v === 2 ? 2 : undefined,
    })),
  );
  fs.writeFileSync(path.join(dir, 'leaderboard.json'), JSON.stringify(limpo, null, 2), 'utf-8');
  invalidarBiblioteca();
}

/** Guarda o melhor resultado de cada cantor na música */
export function registrarRecordes(id: string, resultados: { nome: string; score: number; pct?: number }[]): LeaderboardEntry[] {
  const lb = lerLeaderboard(id);
  for (const r of resultados) {
    const nome = r.nome.trim();
    if (!nome || r.score <= 0) continue;
    const atual = lb.find(e => e.v === 2 && e.nome.trim().toLowerCase() === nome.toLowerCase());
    if (atual) {
      if (r.score > atual.score) {
        atual.score = r.score;
        atual.pct = r.pct;
        atual.date = Date.now();
      }
    } else lb.push({ nome, score: r.score, pct: r.pct, date: Date.now(), v: 2 });
  }
  salvarLeaderboard(id, lb);
  return lerLeaderboard(id);
}

function tipoLetra(dir: string, info: InfoMusica): LetraTipo {
  if (fs.existsSync(path.join(dir, 'letra.json'))) return 'palavra';
  for (const nome of ['letra.lrc', 'letra.txt']) {
    const f = path.join(dir, nome);
    if (!fs.existsSync(f)) continue;
    try {
      const fd = fs.openSync(f, 'r');
      const buf = Buffer.alloc(4096);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      const txt = buf.subarray(0, n).toString('utf-8');
      if (!txt.trim()) continue;
      return ehLrcSincronizado(txt) ? 'linha' : 'texto';
    } catch { /* ignora */ }
  }
  return info.letra?.porPalavra ? 'palavra' : 'nenhuma';
}

function montarItem(id: string): BibliotecaItem | null {
  const dir = songDir(id);
  if (!dir) return null;
  let st: fs.Stats;
  try {
    st = fs.statSync(dir);
  } catch {
    return null;
  }
  if (!st.isDirectory()) return null;
  const info = lerInfo(id);
  const lb = lerLeaderboard(id);
  const inst = arquivoMidia(id, 'instrumental');
  const voc = arquivoMidia(id, 'vocal');
  return {
    id,
    titulo: info.titulo || id.replace(/_/g, ' ').replace(/\s+/g, ' ').trim(),
    artista: info.artista,
    capaUrl: capaUrl(id, info),
    duracao: info.duracao,
    criadoEm: info.criadoEm || Math.floor(st.birthtimeMs || st.mtimeMs || 0),
    pronto: !!(inst && voc),
    letra: tipoLetra(dir, info),
    letraStatus: info.letra?.verificacao?.status,
    recorde: lb[0] ?? null,
    leaderboard: lb.slice(0, 10),
    versaoPipeline: info.versaoPipeline,
    modelo: info.modelo,
  };
}

export function listarBiblioteca(): BibliotecaItem[] {
  if (!cache.sujo && Date.now() - cache.quando < 15000) return cache.itens;
  let nomes: string[] = [];
  try {
    nomes = fs.readdirSync(PATHS.BIBLIOTECA);
  } catch {
    nomes = [];
  }
  const itens: BibliotecaItem[] = [];
  for (const nome of nomes) {
    if (!songIdValido(nome)) continue;
    const item = montarItem(nome);
    if (item) itens.push(item);
  }
  itens.sort((a, b) => b.criadoEm - a.criadoEm);
  cache.itens = itens;
  cache.quando = Date.now();
  cache.sujo = false;
  return itens;
}

export function obterMusica(id: string): BibliotecaItem | null {
  return listarBiblioteca().find(i => i.id === id) ?? montarItem(id);
}

/** Procura uma música já baixada a partir do id do vídeo */
export function acharPorYoutube(ytId: string): BibliotecaItem | null {
  for (const item of listarBiblioteca()) {
    if (item.id.endsWith('_' + ytId)) return item;
    const info = lerInfo(item.id);
    if (info.ytId === ytId || (info.ytUrl && info.ytUrl.includes(ytId))) return item;
  }
  return null;
}

/** "Apagar" = mover para a lixeira do Dolloke (dá para recuperar) */
export function moverParaLixeira(id: string): void {
  const dir = songDir(id);
  if (!dir || !fs.existsSync(dir)) throw new Error('Música não encontrada');
  fs.mkdirSync(PATHS.LIXEIRA, { recursive: true });
  const destino = path.join(PATHS.LIXEIRA, `${id}__${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.renameSync(dir, destino);
  invalidarBiblioteca();
}

// ------------------------------------------
// Letra para exibir (palavra por palavra > LRC > texto)
// ------------------------------------------

function lerTexto(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf-8');
  } catch {
    return null;
  }
}

export function montarLetra(id: string, dir: string): LetraData {
  const info = lerInfo(id);
  const offset = typeof info.lyricsOffset === 'number' ? info.lyricsOffset : 0;
  const verificacao = info.letra?.verificacao;

  const json = lerTexto(path.join(dir, 'letra.json'));
  if (json) {
    try {
      const d = JSON.parse(json) as { linhas?: LetraLinha[]; fonte?: LetraData['fonte']; verificacao?: LetraData['verificacao'] };
      if (Array.isArray(d.linhas) && d.linhas.length) {
        return {
          linhas: d.linhas,
          fonte: d.fonte ?? info.letra?.fonte ?? 'desconhecida',
          porPalavra: d.linhas.some(l => Array.isArray(l.words) && l.words.length > 0),
          offset,
          verificacao: d.verificacao ?? verificacao,
        };
      }
    } catch { /* cai para o LRC */ }
  }

  for (const nome of ['letra.lrc', 'letra.txt']) {
    const txt = lerTexto(path.join(dir, nome));
    if (!txt || !txt.trim()) continue;
    if (ehLrcSincronizado(txt)) {
      const linhas = parseLrc(txt);
      return {
        linhas,
        fonte: info.letra?.fonte ?? 'lrclib',
        porPalavra: linhas.some(l => l.words?.length),
        offset,
        verificacao,
      };
    }
    return { linhas: [], textoPlano: txt.trim(), fonte: info.letra?.fonte ?? 'lrclib', porPalavra: false, offset, verificacao };
  }
  return { linhas: [], fonte: 'desconhecida', porPalavra: false, offset };
}
