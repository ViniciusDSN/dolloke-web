// ==========================================
// PONTUAÇÃO (mesmo código no celular, na TV e no servidor)
// ==========================================
// Cada nota do gabarito vale proporcional à duração. A nota é considerada
// cantada na proporção do tempo em que a voz ficou dentro da tolerância
// (em semitons, ignorando a oitava e o tom: vale a melodia, ver TOM LIVRE).

import type { Dificuldade, NotaAlvo, PitchFrame } from './types';

export const TOLERANCIA_SEMITONS: Record<Dificuldade, number> = {
  facil: 1.5,
  normal: 1.0,
  dificil: 0.6,
};

/** Cobertura da nota que já conta como 100% (ninguém sustenta a nota inteira) */
const COBERTURA_CHEIA = 0.7;
/** Folga de tempo nas bordas da nota (s) */
const FOLGA_TEMPO = 0.08;
/** Pontuação máxima */
export const SCORE_MAX = 10000;

/** Distância em semitons ignorando oitava (0..6) */
export function distanciaSemitons(cantado: number, alvo: number): number {
  let d = (cantado - alvo) % 12;
  if (d > 6) d -= 12;
  if (d < -6) d += 12;
  return Math.abs(d);
}

function pesoNota(n: NotaAlvo): number {
  return Math.min(1, Math.max(0.1, n.e - n.s));
}

/** Índice da primeira nota cujo fim (+folga) é >= t (busca binária) */
export function primeiraNotaAte(notas: NotaAlvo[], t: number): number {
  let lo = 0;
  let hi = notas.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notas[mid].e + FOLGA_TEMPO < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Intervalo típico entre quadros (s) */
function intervaloQuadros(frames: PitchFrame[]): number {
  if (frames.length < 3) return 0.025;
  const diffs: number[] = [];
  const passo = Math.max(1, Math.floor(frames.length / 400));
  for (let i = passo; i < frames.length; i += passo) {
    const d = (frames[i][0] - frames[i - passo][0]) / passo;
    if (d > 0 && d < 0.2) diffs.push(d);
  }
  if (!diffs.length) return 0.025;
  diffs.sort((a, b) => a - b);
  return Math.min(0.1, Math.max(0.008, diffs[diffs.length >> 1]));
}

export interface ResultadoPontuacao {
  score: number;
  pct: number;
  notasCertas: number;
  totalNotas: number;
  /** atraso (s) que melhor encaixou a voz no gabarito */
  atraso: number;
}

// ==========================================
// TOM LIVRE
// Quem canta de ouvido raramente usa o tom do cantor original (homem cantando
// música de mulher costuma descer 5 a 9 semitons, não uma oitava exata) e o tom
// ainda escorrega ao longo da música. Então o que vale é a melodia: para cada
// trecho, descobre em quantos semitons o cantor está deslocado e compara já
// corrigido. Difícil usa um tom só para a música toda.
// ==========================================

/** Trecho (s) em que o tom do cantor é reavaliado */
const TRECHO_TOM = 8;
/** Meia-vida (s) da estimativa de tom ao vivo */
const MEIA_VIDA_TOM = 6;

/** Deslocamento (0..11 semitons) que soma ao cantado para chegar no gabarito */
function deslocamentoDe(m: number, alvo: number): number {
  return (((Math.round(alvo - m) % 12) + 12) % 12);
}

function somarTom(h: Float64Array, k: number, peso: number) {
  h[k] += peso;
  h[(k + 1) % 12] += peso * 0.5;
  h[(k + 11) % 12] += peso * 0.5;
}

function melhorTom(h: Float64Array): number {
  let melhor = 0;
  for (let k = 1; k < 12; k++) if (h[k] > h[melhor]) melhor = k;
  return melhor;
}

/** Tom de cada trecho (ou um só, se `unico`) para a trilha inteira */
function tonsPorTrecho(notas: NotaAlvo[], voz: PitchFrame[], desloc: number, unico: boolean): (t: number) => number {
  const geral = new Float64Array(12);
  const trechos = new Map<number, Float64Array>();
  for (const [t0, m] of voz) {
    const t = t0 - desloc;
    const i = primeiraNotaAte(notas, t);
    if (i >= notas.length || notas[i].s - FOLGA_TEMPO > t) continue;
    const k = deslocamentoDe(m, notas[i].m);
    somarTom(geral, k, 1);
    const j = Math.floor(t / TRECHO_TOM);
    let h = trechos.get(j);
    if (!h) trechos.set(j, (h = new Float64Array(12)));
    somarTom(h, k, 1);
  }
  const tomGeral = melhorTom(geral);
  if (unico) return () => tomGeral;
  const tons = new Map<number, number>();
  for (const [j, h] of trechos) tons.set(j, h.reduce((a, b) => a + b, 0) >= 6 ? melhorTom(h) : tomGeral);
  return t => tons.get(Math.floor(t / TRECHO_TOM)) ?? tomGeral;
}

function avaliar(notas: NotaAlvo[], voz: PitchFrame[], dt: number, tol: number, desloc: number, tom: (t: number) => number) {
  const total = notas.length;
  const acertos = new Float64Array(total);
  for (const [t0, m] of voz) {
    const t = t0 - desloc;
    const k = tom(t);
    let i = primeiraNotaAte(notas, t);
    // uma voz pode cair na folga de duas notas vizinhas: confere as que cobrem t
    for (; i < total && notas[i].s - FOLGA_TEMPO <= t; i++) {
      if (distanciaSemitons(m + k, notas[i].m) <= tol) acertos[i] += dt;
    }
  }
  let somaPeso = 0;
  let somaCredito = 0;
  let certas = 0;
  for (let i = 0; i < total; i++) {
    const n = notas[i];
    const dur = Math.max(0.05, n.e - n.s);
    const credito = Math.min(1, acertos[i] / dur / COBERTURA_CHEIA);
    const p = pesoNota(n);
    somaPeso += p;
    somaCredito += credito * p;
    if (credito >= 0.5) certas++;
  }
  return { credito: somaPeso ? somaCredito / somaPeso : 0, certas };
}

/**
 * Pontuação final a partir da trilha completa de um cantor.
 * Procura o atraso (±0,3 s) que melhor encaixa a voz: cada celular/caixa de som
 * tem um atraso diferente e isso não deve tirar ponto de ninguém.
 */
export function calcularPontuacao(
  notas: NotaAlvo[],
  frames: PitchFrame[],
  dificuldade: Dificuldade = 'normal',
  ajustarAtraso = true,
): ResultadoPontuacao {
  const total = notas.length;
  if (!total) return { score: 0, pct: 0, notasCertas: 0, totalNotas: 0, atraso: 0 };
  const tol = TOLERANCIA_SEMITONS[dificuldade] ?? 1;
  const unico = dificuldade === 'dificil';
  const voz = frames.filter(f => f[1] > 0).sort((a, b) => a[0] - b[0]);
  const dt = intervaloQuadros(voz);

  let melhor = avaliar(notas, voz, dt, tol, 0, tonsPorTrecho(notas, voz, 0, unico));
  let atraso = 0;
  if (ajustarAtraso && voz.length) {
    for (let k = -6; k <= 6; k++) {
      if (k === 0) continue;
      const d = k * 0.05;
      const r = avaliar(notas, voz, dt, tol, d, tonsPorTrecho(notas, voz, d, unico));
      if (r.credito > melhor.credito + 1e-9) {
        melhor = r;
        atraso = d;
      }
    }
  }
  return {
    score: Math.round(SCORE_MAX * melhor.credito),
    pct: Math.round((100 * melhor.certas) / total),
    notasCertas: melhor.certas,
    totalNotas: total,
    atraso: Math.round(atraso * 1000) / 1000,
  };
}

/**
 * Pontuação incremental (ao vivo). Recebe quadros conforme chegam e
 * devolve a pontuação considerando só as notas que já passaram.
 */
export class PontuacaoAoVivo {
  private acertos: Float64Array;
  private tol: number;
  private dt = 0.025;
  private ultimoT = -1;
  private pesoTotal = 0;
  /** histograma do tom do cantor (esquece aos poucos, menos no Difícil) */
  private tons = new Float64Array(12);
  private esquecer: boolean;
  constructor(private notas: NotaAlvo[], dificuldade: Dificuldade = 'normal') {
    this.acertos = new Float64Array(notas.length);
    this.tol = TOLERANCIA_SEMITONS[dificuldade] ?? 1;
    this.esquecer = dificuldade !== 'dificil';
    for (const n of notas) this.pesoTotal += pesoNota(n);
  }

  /** Tom estimado agora (semitons somados ao cantado) */
  tomAtual(): number {
    return melhorTom(this.tons);
  }

  /** Último resultado de cada nota tocada agora: true acertou, false errou, null sem voz */
  add(t: number, m: number): boolean | null {
    if (this.ultimoT >= 0) {
      const d = t - this.ultimoT;
      if (d > 0 && d < 0.2) this.dt = this.dt * 0.9 + d * 0.1;
    }
    this.ultimoT = t;
    if (m <= 0) return null;
    let resultado: boolean | null = null;
    let i = primeiraNotaAte(this.notas, t);
    if (i < this.notas.length && this.notas[i].s - FOLGA_TEMPO <= t) {
      if (this.esquecer) {
        const f = Math.pow(0.5, this.dt / MEIA_VIDA_TOM);
        for (let k = 0; k < 12; k++) this.tons[k] *= f;
      }
      somarTom(this.tons, deslocamentoDe(m, this.notas[i].m), 1);
    }
    const tom = melhorTom(this.tons);
    for (; i < this.notas.length && this.notas[i].s - FOLGA_TEMPO <= t; i++) {
      const ok = distanciaSemitons(m + tom, this.notas[i].m) <= this.tol;
      if (ok) this.acertos[i] += this.dt;
      resultado = resultado || ok;
    }
    return resultado;
  }

  /** Pontuação 0-10000 contando as notas até o tempo t, mais a fração da nota atual */
  scoreAte(t: number): number {
    let somaPeso = 0;
    let somaCredito = 0;
    for (let i = 0; i < this.notas.length; i++) {
      const n = this.notas[i];
      if (n.s > t) break;
      const dur = Math.max(0.05, n.e - n.s);
      const credito = Math.min(1, this.acertos[i] / dur / COBERTURA_CHEIA);
      const p = pesoNota(n);
      somaPeso += p;
      somaCredito += credito * p;
    }
    // escala pelo total da música para a pontuação só crescer
    void somaPeso;
    return this.pesoTotal ? Math.round((SCORE_MAX * somaCredito) / this.pesoTotal) : 0;
  }

  /** % de acerto das notas que já passaram */
  pctAte(t: number): number {
    let feitas = 0;
    let certas = 0;
    for (let i = 0; i < this.notas.length; i++) {
      const n = this.notas[i];
      if (n.e > t) break;
      feitas++;
      const dur = Math.max(0.05, n.e - n.s);
      if (this.acertos[i] / dur / COBERTURA_CHEIA >= 0.5) certas++;
    }
    return feitas ? Math.round((100 * certas) / feitas) : 0;
  }
}

/** Nota MIDI (float) a partir de Hz */
export function hzParaMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}
