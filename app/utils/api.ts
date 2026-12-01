// ==========================================
// API CLIENT TIPADO — DOLLOKE
// Centraliza todas as chamadas fetch
// ==========================================

import type { GlobalState, BibliotecaItem, YtResult, LrcResult, ScoreMap } from '../types';

/** Headers padrão para POST JSON */
const JSON_HEADERS = { 'Content-Type': 'application/json' } as const;

/** POST genérico para a API de fila */
async function postFila(body: Record<string, unknown>): Promise<GlobalState> {
  const res = await fetch('/api/fila', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  return res.json();
}

export const api = {
  fila: {
    /** Envia uma ação para o gerenciador de fila */
    send: (body: Record<string, unknown>) => postFila(body),

    /** Obtém o estado atual */
    get: async (): Promise<GlobalState> => {
      const res = await fetch('/api/fila');
      return res.json();
    },

    /** Submete o mapa de pontuação ao final da música */
    submitScoreMap: (playerId: string, scoreMap: ScoreMap) =>
      postFila({ action: 'SUBMIT_SCORE_MAP', playerId, scoreMap }),
  },

  biblioteca: {
    /** Lista todas as músicas da biblioteca local */
    list: async (): Promise<BibliotecaItem[]> => {
      const res = await fetch('/api/biblioteca');
      return res.json();
    },

    /** Renomeia uma música no info.json local */
    edit: async (id: string, titulo: string): Promise<{ success: boolean; info?: any }> => {
      const res = await fetch('/api/biblioteca', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ action: 'EDIT', id, titulo }),
      });
      return res.json();
    },

    /** Exclui a pasta da música do disco local */
    delete: async (id: string): Promise<{ success: boolean; message?: string }> => {
      const res = await fetch('/api/biblioteca', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ action: 'DELETE', id }),
      });
      return res.json();
    },

    /** Atualiza o leaderboard de uma música */
    updateLeaderboard: async (id: string, leaderboard: any[]): Promise<{ success: boolean; leaderboard?: any[] }> => {
      const res = await fetch('/api/biblioteca', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ action: 'UPDATE_LEADERBOARD', id, leaderboard }),
      });
      return res.json();
    },
  },

  search: {
    /** Busca no YouTube e LRC simultaneamente */
    query: async (q: string): Promise<{ videos: YtResult[]; lyrics: LrcResult[] }> => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      return res.json();
    },
  },

  notas: {
    /** Carrega o gabarito de notas de uma música */
    get: async (folder: string): Promise<{ t: number; f: number }[]> => {
      const res = await fetch(`/api/notas?folder=${encodeURIComponent(folder)}`);
      return res.json();
    },
  },

  status: {
    /** Verifica o status de processamento de uma música */
    check: async (folder: string): Promise<{ pronto: boolean; erro?: string }> => {
      const res = await fetch(`/api/status?folder=${encodeURIComponent(folder)}`);
      return res.json();
    },
  },

  processar: {
    /** Inicia o processamento de uma música */
    start: async (data: { ytUrl: string; lyrics: string; titulo: string }): Promise<{ success: boolean; folder?: string }> => {
      const res = await fetch('/api/processar', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify(data),
      });
      return res.json();
    },
  },

  limparErro: {
    /** Limpa o arquivo de erro de uma música para permitir retry */
    clear: async (titulo: string): Promise<void> => {
      await fetch('/api/limpar-erro', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ titulo }),
      });
    },
  },
} as const;
