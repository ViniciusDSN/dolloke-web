// ==========================================
// AJUSTE AUTOMÁTICO DO ATRASO DO MICROFONE (celular e microfones do PC)
// No fim da música o servidor mede quanto a voz chegou fora de hora (±0,3 s, de 50 em 50 ms).
// A pontuação final já compensa; o ajuste só deixa o "Perfeito!" e o gráfico na hora certa.
// ==========================================

/**
 * Quanto corrigir (s), ou null para não mexer. Para não ficar mexendo à toa:
 * só confia com 25%+ das notas; 0,2 s+ corrige na hora; entre 0,1 e 0,2 s espera
 * a música seguinte confirmar o mesmo lado (e usa a média das duas).
 * `chave`: onde guardar a medida pendente (uma por aparelho/tipo de microfone).
 */
export function decidirAjusteAtraso(medido: number, pct: number, chave: string): number | null {
  if (pct < 25) return null;
  let pendente: number | null = null;
  try {
    const s = localStorage.getItem(chave);
    pendente = s !== null && Number.isFinite(Number(s)) ? Number(s) : null;
    localStorage.removeItem(chave);
  } catch { /* sem armazenamento */ }
  const a = Math.abs(medido);
  if (a >= 0.2) return medido;
  if (a < 0.1) return null;
  if (pendente !== null && Math.abs(pendente) >= 0.1 && Math.sign(pendente) === Math.sign(medido)) return (medido + pendente) / 2;
  try {
    localStorage.setItem(chave, String(medido));
  } catch { /* sem armazenamento */ }
  return null;
}

/** latência atual (ms) + correção (s) -> nova latência, de 10 em 10 ms, entre 0 e 600 */
export const aplicarAjuste = (latenciaMs: number, ajusteS: number) =>
  Math.max(0, Math.min(600, Math.round((latenciaMs + ajusteS * 1000) / 10) * 10));
