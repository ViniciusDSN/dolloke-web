// ==========================================
// MÓDULO COMPARTILHADO DE UTILIDADES DE ÁUDIO
// Usado por KaraokePlayer.tsx e MicrofoneCelular.tsx
// ==========================================

import type { NotaGabarito, VoiceConfig, LrcLine } from '../types';

/**
 * Converte frequência em Hz para nota MIDI (0-127).
 * Ex: 440Hz → 69 (A4)
 */
export function noteFromPitch(frequency: number): number {
  return Math.round(12 * (Math.log(frequency / 440) / Math.log(2))) + 69;
}

/**
 * Algoritmo de autocorrelação para detectar pitch (frequência fundamental)
 * de um buffer de áudio em tempo real.
 * Retorna a frequência em Hz ou -1 se não detectar som suficiente.
 *
 * Otimizado: usa Float64Array pré-dimensionado para correlação
 * em vez de Array.fill(0) a cada frame.
 */
export function autoCorrelate(buf: Float32Array, sampleRate: number): number {
  let SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);

  // Limiar de silêncio — abaixo disso, não há som vocal suficiente
  if (rms < 0.02) return -1;

  let r1 = 0;
  let r2 = SIZE - 1;
  const thres = 0.2;

  for (let i = 0; i < SIZE / 2; i++) {
    if (Math.abs(buf[i]) < thres) { r1 = i; break; }
  }
  for (let i = 1; i < SIZE / 2; i++) {
    if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }
  }

  buf = buf.subarray(r1, r2);
  SIZE = buf.length;

  // Usar Float64Array evita alocação de Array genérico + fill(0)
  const c = new Float64Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    for (let j = 0; j < SIZE - i; j++) {
      c[i] += buf[j] * buf[j + i];
    }
  }

  let d = 0;
  while (c[d] > c[d + 1]) d++;

  let maxval = -1;
  let maxpos = -1;
  for (let i = d; i < SIZE; i++) {
    if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  }

  let T0 = maxpos;
  const x1 = c[T0 - 1];
  const x2 = c[T0];
  const x3 = c[T0 + 1];
  const a = (x1 + x3 - 2 * x2) / 2;
  const b = (x3 - x1) / 2;
  if (a) T0 = T0 - b / (2 * a);

  return sampleRate / T0;
}

/**
 * Compara a nota do jogador com o gabarito e retorna se acertou.
 * Usa módulo 12 para ignorar oitavas (Dó3 = Dó4).
 */
export function checkPitchMatch(
  userFreq: number,
  expectedFreq: number,
  tolerancia: number,
): boolean {
  const expectedMidi = noteFromPitch(expectedFreq);
  const userMidi = noteFromPitch(userFreq);

  let diffMidi = (userMidi - expectedMidi) % 12;
  if (diffMidi > 6) diffMidi -= 12;
  if (diffMidi < -6) diffMidi += 12;

  return Math.abs(diffMidi) <= tolerancia;
}

/**
 * Parse de texto LRC (letra sincronizada) para array de linhas com tempo.
 * Suporta tanto letras sincronizadas [mm:ss.xx] quanto texto plano.
 */
export function parseLRC(lrcString: string): LrcLine[] {
  const isSynced = lrcString.includes('[');
  if (!isSynced) return [{ time: 0, text: lrcString, isPlain: true }];

  const lines = lrcString.split('\n');
  const parsed: LrcLine[] = [];

  for (const line of lines) {
    const match = line.match(/\[(\d{2,}):(\d{2}\.\d{1,3})\](.*)/);
    if (match) {
      const text = match[3].trim();
      if (text !== '') {
        parsed.push({
          time: parseInt(match[1]) * 60 + parseFloat(match[2]),
          text,
          isPlain: false,
        });
      }
    }
  }

  return parsed;
}

/**
 * Formata segundos em string mm:ss
 */
export function formatTime(sec: number): string {
  if (isNaN(sec) || !isFinite(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ==========================================
// FUNÇÕES MOVIDAS DE KaraokePlayer.tsx
// ==========================================

/**
 * Cria uma resposta ao impulso algorítmica para o Reverb (ConvolverNode).
 * Gera ruído branco com envelope de decaimento exponencial.
 */
export function createReverbImpulseResponse(
  audioContext: AudioContext,
  duration: number,
  decay: number,
): AudioBuffer {
  const sampleRate = audioContext.sampleRate;
  const length = sampleRate * duration;
  const impulse = audioContext.createBuffer(2, length, sampleRate);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);

  for (let i = 0; i < length; i++) {
    const decayEnvelope = Math.pow(1 - i / length, decay);
    left[i] = (Math.random() * 2 - 1) * decayEnvelope;
    right[i] = (Math.random() * 2 - 1) * decayEnvelope;
  }

  return impulse;
}

/**
 * Analisa o gabarito de notas e sugere as melhores configurações de áudio
 * para a cadeia de efeitos do microfone (EQ, delay, reverb).
 */
export function analisarEstiloVoz(notas: NotaGabarito[]): VoiceConfig {
  const defaultCfg: VoiceConfig = {
    eqHighCut: 8000,
    eqBassBoost: 2.0,
    delayTime: 0.18,
    delayFeedback: 0.15,
    reverbDecay: 1.8,
    reverbWet: 0.20,
  };

  if (!notas || notas.length === 0) return defaultCfg;

  const freqMedia = notas.reduce((sum, n) => sum + n.f, 0) / notas.length;
  const duracao = notas[notas.length - 1].t - notas[0].t;
  const densidade = duracao > 0 ? notas.length / duracao : 1;

  const isVozAguda = freqMedia > 260;
  const isRapida = densidade > 4.5;

  const config = { ...defaultCfg };

  if (isVozAguda) {
    config.eqHighCut = 6500;
    config.eqBassBoost = 5.0;
  } else {
    config.eqHighCut = 8500;
    config.eqBassBoost = 2.5;
  }

  if (isRapida) {
    config.delayTime = 0.12;
    config.delayFeedback = 0.15;
    config.reverbDecay = 1.2;
    config.reverbWet = 0.25;
  } else {
    config.delayTime = 0.22;
    config.delayFeedback = 0.28;
    config.reverbDecay = 2.2;
    config.reverbWet = 0.45;
  }

  return config;
}

// ==========================================
// FUNÇÕES MOVIDAS DE MicrofoneCelular.tsx
// ==========================================

/**
 * Verifica se o tempo atual está numa pausa instrumental de verdade.
 * Usado para exibir feedback diferente no celular.
 */
export function isInstrumentalBreak(
  time: number,
  gabarito: NotaGabarito[] | null,
): boolean {
  if (!gabarito || gabarito.length === 0) return false;

  const nextNote = gabarito.find(n => n.t >= time);
  if (!nextNote) {
    const lastNote = gabarito[gabarito.length - 1];
    return time > lastNote.t + 2.0;
  }

  // Achar nota anterior
  let prevNote: NotaGabarito | null = null;
  for (let i = gabarito.length - 1; i >= 0; i--) {
    if (gabarito[i].t < time) {
      prevNote = gabarito[i];
      break;
    }
  }

  if (!prevNote) {
    return nextNote.t - time > 2.0;
  }

  const gap = nextNote.t - prevNote.t;
  return gap >= 4.0 && time >= prevNote.t + 1.5 && time <= nextNote.t - 1.0;
}
