// ==========================================
// CHAMADAS AO SERVIDOR (cliente)
// ==========================================

import type {
  BibliotecaItem,
  HistoricoItem,
  JobInfo,
  LeaderboardEntry,
  LetraData,
  LiveState,
  LrcResult,
  NotaAlvo,
  PitchFrame,
  YtResult,
} from '../shared/types';

import { idAparelho } from './aparelho';

/** ?d=<aparelho>: o servidor esconde as músicas surpresa dos outros */
const comAparelho = (url: string) => `${url}${url.includes('?') ? '&' : '?'}d=${idAparelho()}`;

const JSON_HEADERS = { 'Content-Type': 'application/json' } as const;

async function post<T = { ok: boolean; erro?: string }>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) });
  return res.json() as Promise<T>;
}

export type Etapa = 'separar' | 'notas' | 'letra' | 'volume';

export const api = {
  acao: (body: Record<string, unknown>) => post('/api/fila', body),
  estado: async (): Promise<LiveState> => (await fetch(comAparelho('/api/fila'))).json(),

  biblioteca: {
    listar: async (): Promise<BibliotecaItem[]> => (await fetch(comAparelho('/api/biblioteca'))).json(),
    editar: (id: string, titulo: string, artista?: string) =>
      post<{ success?: boolean; error?: string }>('/api/biblioteca', { action: 'EDIT', id, titulo, artista }),
    apagar: (id: string) => post<{ success?: boolean; error?: string }>('/api/biblioteca', { action: 'DELETE', id }),
    ranking: (id: string, leaderboard: LeaderboardEntry[]) =>
      post<{ success?: boolean; leaderboard?: LeaderboardEntry[] }>('/api/biblioteca', { action: 'UPDATE_LEADERBOARD', id, leaderboard }),
  },

  buscar: async (q: string): Promise<{ videos: YtResult[]; lyrics: LrcResult[] }> =>
    (await fetch(`/api/search?q=${encodeURIComponent(q)}`)).json(),

  processar: (d: { ytUrl: string; titulo: string; artista?: string; lrc?: string; capaUrl?: string | null; duracao?: number; surpresa?: boolean }) =>
    post<{ ok: boolean; erro?: string; songId?: string; existente?: boolean }>('/api/processar', d.surpresa ? { ...d, aparelho: idAparelho() } : d),

  reprocessar: (d: { songId?: string; todas?: boolean; etapas: Etapa[] }) =>
    post<{ ok: boolean; erro?: string; total?: number }>('/api/reprocessar', d),

  jobs: {
    listar: async (): Promise<JobInfo[]> => (await fetch(comAparelho('/api/jobs'))).json(),
    cancelar: (id: string) => post('/api/jobs', { action: 'CANCELAR', id }),
    repetir: (id: string) => post('/api/jobs', { action: 'REPETIR', id }),
  },

  historico: {
    listar: async (limite = 20): Promise<HistoricoItem[]> => (await fetch(`/api/historico?limite=${limite}`)).json(),
    limpar: async () => (await fetch('/api/historico', { method: 'DELETE' })).json(),
  },

  notas: async (songId: string): Promise<NotaAlvo[]> => {
    const r = await fetch(`/api/notas/${encodeURIComponent(songId)}`);
    if (!r.ok) return [];
    const d = (await r.json()) as { notas?: NotaAlvo[] };
    return Array.isArray(d.notas) ? d.notas : [];
  },

  letra: {
    obter: async (songId: string): Promise<LetraData | null> => {
      const r = await fetch(`/api/letra/${encodeURIComponent(songId)}`);
      return r.ok ? r.json() : null;
    },
    atraso: (songId: string, offset: number) =>
      post<{ ok: boolean; letra?: LetraData }>(`/api/letra/${encodeURIComponent(songId)}`, { action: 'OFFSET', offset }),
    salvar: (songId: string, lrc: string, alinhar = true) =>
      post<{ ok: boolean; erro?: string; letra?: LetraData }>(`/api/letra/${encodeURIComponent(songId)}`, { action: 'SALVAR', lrc, alinhar }),
    alinhar: (songId: string) => post<{ ok: boolean }>(`/api/letra/${encodeURIComponent(songId)}`, { action: 'ALINHAR' }),
    /** só letras no lrclib; as de duração mais perto de `dur` vêm primeiro */
    buscar: async (q: string, dur?: number): Promise<LrcResult[]> => {
      const r = await fetch(`/api/lrclib?q=${encodeURIComponent(q)}${dur ? `&dur=${Math.round(dur)}` : ''}`);
      if (!r.ok) throw new Error('Falha na busca');
      return ((await r.json()) as { letras?: LrcResult[] }).letras ?? [];
    },
  },

  /** pacotinho de afinação ao vivo (celular -> TV) */
  aoVivo: (p: string, f: PitchFrame[], s?: number) => {
    fetch('/api/live', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ p, f, s }), keepalive: true }).catch(() => {});
  },

  enviarTrilha: (playerId: string, frames: PitchFrame[]) => post('/api/fila', { action: 'SUBMIT_TRACK', playerId, frames }),
};
