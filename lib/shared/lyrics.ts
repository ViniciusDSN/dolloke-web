import type { LetraLinha, LetraPalavra } from './types';

const TS = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
const WORD_TS = /<(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)>/g;

function paraSegundos(min: string, sec: string): number {
  return parseInt(min, 10) * 60 + parseFloat(sec.replace(':', '.'));
}

/** A letra tem marcação de tempo? */
export function ehLrcSincronizado(texto: string): boolean {
  return /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(texto);
}

/**
 * Lê LRC (inclusive várias marcas por linha e o formato "enhanced" com
 * tempo por palavra: <mm:ss.xx>palavra). Devolve as linhas ordenadas,
 * com o fim de cada linha = início da próxima (máx. +6 s).
 */
export function parseLrc(texto: string): LetraLinha[] {
  const linhas: LetraLinha[] = [];
  for (const bruta of texto.split(/\r?\n/)) {
    TS.lastIndex = 0;
    const tempos: number[] = [];
    let m: RegExpExecArray | null;
    let fimMarcas = 0;
    while ((m = TS.exec(bruta))) {
      tempos.push(paraSegundos(m[1], m[2]));
      fimMarcas = m.index + m[0].length;
    }
    if (!tempos.length) continue;
    const resto = bruta.slice(fimMarcas);

    let words: LetraPalavra[] | undefined;
    if (WORD_TS.test(resto)) {
      WORD_TS.lastIndex = 0;
      words = [];
      const partes = resto.split(WORD_TS);
      // split com grupos: [texto, min, sec, texto, min, sec, texto...]
      for (let i = 1; i + 2 < partes.length + 1; i += 3) {
        const t = paraSegundos(partes[i], partes[i + 1]);
        const w = (partes[i + 2] ?? '').trim();
        if (w) words.push({ t, e: t, w });
      }
      for (let i = 0; i < words.length; i++) {
        words[i].e = i + 1 < words.length ? words[i + 1].t : words[i].t + 0.6;
      }
    }
    const text = resto.replace(WORD_TS, '').replace(/\s+/g, ' ').trim();
    if (!text) {
      // marca sem texto = fim da linha anterior / pausa
      for (const t of tempos) linhas.push({ t, e: t, text: '' });
      continue;
    }
    for (const t of tempos) linhas.push({ t, e: t, text, words: words && tempos.length === 1 ? words : undefined });
  }
  linhas.sort((a, b) => a.t - b.t);
  for (let i = 0; i < linhas.length; i++) {
    const prox = linhas[i + 1];
    linhas[i].e = prox ? Math.min(prox.t, linhas[i].t + 6) : linhas[i].t + 5;
  }
  return linhas.filter(l => l.text);
}

/** Gera LRC (por linha) a partir das linhas */
export function gerarLrc(linhas: { t: number; text: string }[]): string {
  return linhas
    .map(l => {
      const t = Math.max(0, l.t);
      const min = Math.floor(t / 60);
      const sec = (t - min * 60).toFixed(2).padStart(5, '0');
      return `[${String(min).padStart(2, '0')}:${sec}] ${l.text}`;
    })
    .join('\n');
}

/** Índice da linha ativa no tempo t (ou -1) */
export function linhaAtiva(linhas: LetraLinha[], t: number): number {
  let lo = 0;
  let hi = linhas.length - 1;
  let res = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (linhas[mid].t <= t) {
      res = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return res;
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
