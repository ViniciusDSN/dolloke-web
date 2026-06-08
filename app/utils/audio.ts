// ==========================================
// MÓDULO COMPARTILHADO DE UTILIDADES DE ÁUDIO
// Usado por KaraokePlayer.tsx e MicrofoneCelular.tsx
// ==========================================

/**
 * Converte frequência em Hz para nota MIDI (0-127).
 * Ex: 440Hz → 69 (A4)
 */
export const noteFromPitch = (frequency: number): number => {
  const noteNum = 12 * (Math.log(frequency / 440) / Math.log(2));
  return Math.round(noteNum) + 69;
};

/**
 * Algoritmo de autocorrelação para detectar pitch (frequência fundamental)
 * de um buffer de áudio em tempo real.
 * Retorna a frequência em Hz ou -1 se não detectar som suficiente.
 */
export const autoCorrelate = (buf: Float32Array, sampleRate: number): number => {
  let SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);

  // Limiar de silêncio — abaixo disso, não há som vocal suficiente
  if (rms < 0.02) return -1;

  let r1 = 0, r2 = SIZE - 1;
  const thres = 0.2;
  for (let i = 0; i < SIZE / 2; i++) {
    if (Math.abs(buf[i]) < thres) { r1 = i; break; }
  }
  for (let i = 1; i < SIZE / 2; i++) {
    if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }
  }

  buf = buf.subarray(r1, r2);
  SIZE = buf.length;

  const c = new Array(SIZE).fill(0);
  for (let i = 0; i < SIZE; i++) {
    for (let j = 0; j < SIZE - i; j++) {
      c[i] += buf[j] * buf[j + i];
    }
  }

  let d = 0;
  while (c[d] > c[d + 1]) d++;

  let maxval = -1, maxpos = -1;
  for (let i = d; i < SIZE; i++) {
    if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  }

  let T0 = maxpos;
  const x1 = c[T0 - 1], x2 = c[T0], x3 = c[T0 + 1];
  const a = (x1 + x3 - 2 * x2) / 2;
  const b = (x3 - x1) / 2;
  if (a) T0 = T0 - b / (2 * a);

  return sampleRate / T0;
};

/**
 * Compara a nota do jogador com o gabarito e retorna se acertou.
 * Usa módulo 12 para ignorar oitavas (Dó3 = Dó4).
 */
export const checkPitchMatch = (
  userFreq: number,
  expectedFreq: number,
  tolerancia: number
): boolean => {
  const expectedMidi = noteFromPitch(expectedFreq);
  const userMidi = noteFromPitch(userFreq);

  let diffMidi = (userMidi - expectedMidi) % 12;
  if (diffMidi > 6) diffMidi -= 12;
  if (diffMidi < -6) diffMidi += 12;

  return Math.abs(diffMidi) <= tolerancia;
};

/**
 * Parse de texto LRC (letra sincronizada) para array de linhas com tempo.
 * Suporta tanto letras sincronizadas [mm:ss.xx] quanto texto plano.
 */
export const parseLRC = (lrcString: string): { time: number; text: string; isPlain?: boolean }[] => {
  const isSynced = lrcString.includes('[');
  if (!isSynced) return [{ time: 0, text: lrcString, isPlain: true }];

  const lines = lrcString.split('\n');
  const parsed = lines.map(line => {
    const match = line.match(/\[(\d{2,}):(\d{2}\.\d{1,3})\](.*)/);
    if (match) {
      const time = parseInt(match[1]) * 60 + parseFloat(match[2]);
      return { time, text: match[3].trim(), isPlain: false };
    }
    return null;
  });
  return parsed.filter(item => item !== null && item.text !== '') as { time: number; text: string; isPlain: boolean }[];
};

/**
 * Formata segundos em string mm:ss
 */
export const formatTime = (sec: number): string => {
  if (isNaN(sec) || !isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};
