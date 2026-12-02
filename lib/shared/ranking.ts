// ==========================================
// RANKING DA NOITE
// "Noite" = as músicas desde a última parada longa (3 h sem ninguém cantar).
// Soma os pontos de cada cantor (pontuação nova) nas músicas que ele cantou.
// ==========================================

import type { HistoricoItem } from './types';

const PARADA = 3 * 60 * 60 * 1000;

export interface LinhaRanking {
  nome: string;
  fotoUrl: string | null;
  total: number;
  musicas: number;
  /** média do % de notas certas */
  pct: number | null;
}

/** Histórico em ordem do mais novo para o mais antigo (como vem da API) */
export function musicasDaNoite(historico: HistoricoItem[], agora = Date.now()): HistoricoItem[] {
  const out: HistoricoItem[] = [];
  let ultimo = agora;
  for (const h of historico) {
    if (ultimo - h.data > PARADA) break;
    out.push(h);
    ultimo = h.data;
  }
  return out;
}

export function rankingDaNoite(historico: HistoricoItem[], agora = Date.now()): LinhaRanking[] {
  const porNome = new Map<string, LinhaRanking & { somaPct: number; nPct: number }>();
  for (const h of musicasDaNoite(historico, agora)) {
    for (const j of h.jogadores) {
      if (j.v !== 2 || !(j.score > 0)) continue;
      const chave = j.nome.trim().toLowerCase();
      const l = porNome.get(chave) ?? { nome: j.nome.trim(), fotoUrl: j.fotoUrl, total: 0, musicas: 0, pct: null, somaPct: 0, nPct: 0 };
      l.total += j.score;
      l.musicas += 1;
      if (!l.fotoUrl && j.fotoUrl) l.fotoUrl = j.fotoUrl;
      if (typeof j.pct === 'number') {
        l.somaPct += j.pct;
        l.nPct += 1;
      }
      porNome.set(chave, l);
    }
  }
  return [...porNome.values()]
    .map(({ somaPct, nPct, ...l }) => ({ ...l, pct: nPct ? Math.round(somaPct / nPct) : null }))
    .sort((a, b) => b.total - a.total);
}
