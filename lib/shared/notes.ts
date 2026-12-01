import type { NotaAlvo } from './types';

/**
 * Aceita os dois formatos de gabarito:
 *  - novo: { versao: 2, notas: [{ s, e, m }] }
 *  - antigo: [{ t, f }] (um ponto a cada ~0,1 s, frequência já afinada)
 * e devolve sempre notas com início, fim e altura MIDI.
 */
export function normalizarNotas(raw: unknown): NotaAlvo[] {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const notas = (raw as { notas?: unknown }).notas;
    if (Array.isArray(notas)) {
      return notas
        .filter((n): n is NotaAlvo => !!n && typeof n.s === 'number' && typeof n.e === 'number' && typeof n.m === 'number')
        .sort((a, b) => a.s - b.s);
    }
    return [];
  }
  if (!Array.isArray(raw)) return [];

  // Formato antigo: agrupa pontos vizinhos com a mesma nota
  const pontos = raw
    .filter((p): p is { t: number; f: number } => !!p && typeof p.t === 'number' && typeof p.f === 'number' && p.f > 0)
    .sort((a, b) => a.t - b.t);
  const notas: NotaAlvo[] = [];
  const r2 = (x: number) => Math.round(x * 100) / 100;
  for (const p of pontos) {
    const m = Math.round(69 + 12 * Math.log2(p.f / 440));
    const ultima = notas[notas.length - 1];
    if (ultima && ultima.m === m && p.t - ultima.e <= 0.15) {
      ultima.e = r2(p.t + 0.1);
    } else {
      notas.push({ s: r2(p.t), e: r2(p.t + 0.1), m });
    }
  }
  return notas;
}

/** Faixa de notas usada para desenhar o gráfico */
export function faixaDeNotas(notas: NotaAlvo[]): { min: number; max: number } {
  if (!notas.length) return { min: 48, max: 72 };
  const ms = notas.map(n => n.m).sort((a, b) => a - b);
  // ignora 3% das pontas (erros de detecção)
  const corte = Math.floor(ms.length * 0.03);
  const min = ms[corte];
  const max = ms[ms.length - 1 - corte];
  return { min: Math.min(min, max - 12) - 2, max: max + 2 };
}
