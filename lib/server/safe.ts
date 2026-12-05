import path from 'node:path';
import { PATHS } from './paths';

// ==========================================
// VALIDAÇÃO DE ENTRADA
// Nada que vem do navegador vira caminho de arquivo ou comando sem passar aqui.
// ==========================================

const SONG_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;
const PLAYER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function songIdValido(id: unknown): id is string {
  return typeof id === 'string' && SONG_ID_RE.test(id);
}

export function playerIdValido(id: unknown): id is string {
  return typeof id === 'string' && PLAYER_ID_RE.test(id);
}

/** Aparelho (id aleatório guardado no navegador): diz quem pediu uma música surpresa */
export function aparelhoValido(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z0-9]{8,32}$/.test(id);
}

// id falso de música surpresa -> id real (o real tem o nome da música; os outros aparelhos só veem o falso)
const gAlias = globalThis as unknown as { __dollokeAlias?: Map<string, string> };
const ALIAS: Map<string, string> = gAlias.__dollokeAlias ?? (gAlias.__dollokeAlias = new Map());

export function registrarAlias(alias: string, real: string | null): void {
  if (real) ALIAS.set(alias, real);
  else ALIAS.delete(alias);
}

/** Caminho da pasta da música, garantidamente dentro da biblioteca (ou null) */
export function songDir(id: unknown): string | null {
  if (!songIdValido(id)) return null;
  const base = path.resolve(PATHS.BIBLIOTECA);
  const dir = path.resolve(base, ALIAS.get(id) ?? id);
  if (path.dirname(dir) !== base) return null;
  return dir;
}

/** Aceita só links do YouTube e devolve a URL limpa + id do vídeo */
export function urlYoutube(raw: unknown): { url: string; id: string } | null {
  if (typeof raw !== 'string' || raw.length > 300) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\.|^m\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.slice(1);
  else if (host === 'youtube.com' || host === 'music.youtube.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/);
      if (m) id = m[1];
    }
  }
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  return { url: `https://www.youtube.com/watch?v=${id}`, id };
}

/** Nome de pasta legível: sem acento, só letras/números/_ */
export function slug(texto: string, max = 60): string {
  const s = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, max)
    .replace(/_+$/, '');
  return s || 'musica';
}

export function textoCurto(v: unknown, max = 200): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

export function numeroEntre(v: unknown, min: number, max: number): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}
