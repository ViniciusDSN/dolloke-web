// ==========================================
// MÓDULO COMPARTILHADO DE UTILIDADES DE ÁUDIO
// Usado por KaraokePlayer.tsx e MicrofoneCelular.tsx
// ==========================================

import type { NotaGabarito, VoiceConfig, LrcLine, MicEffectNodes } from '../types';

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
// Buffer estático compartilhado para evitar GC overhead de alocação de array no loop de áudio
let correlationScratchBuffer = new Float64Array(2048);

export function autoCorrelate(buf: Float32Array, sampleRate: number): number {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);

  // Limiar de silêncio — abaixo disso, não há som vocal suficiente
  if (rms < 0.02) return -1;

  // Garante que o buffer de rascunho tem tamanho suficiente
  if (correlationScratchBuffer.length < SIZE) {
    correlationScratchBuffer = new Float64Array(SIZE * 2);
  }
  const c = correlationScratchBuffer.subarray(0, SIZE);
  c.fill(0);

  for (let i = 0; i < SIZE; i++) {
    for (let j = 0; j < SIZE - i; j++) {
      c[i] += buf[j] * buf[j + i];
    }
  }

  let d = 0;
  while (d < SIZE - 1 && c[d] > c[d + 1]) d++;

  // Se bateu no fim sem encontrar um vale, sinal não é periódico o suficiente
  if (d >= SIZE - 1) return -1;

  let maxval = -1;
  let maxpos = -1;
  // Limita a busca ao SIZE / 2 para garantir no mínimo 50% de sobreposição estável
  const searchLimit = Math.floor(SIZE / 2);
  for (let i = d; i < searchLimit; i++) {
    if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  }

  // Previne índices inválidos para a interpolação parabólica
  if (maxpos <= 0 || maxpos >= searchLimit - 1) {
    return -1;
  }

  let T0 = maxpos;
  const x1 = c[T0 - 1];
  const x2 = c[T0];
  const x3 = c[T0 + 1];
  const a = (x1 + x3 - 2 * x2) / 2;
  const b = (x3 - x1) / 2;
  if (a) T0 = T0 - b / (2 * a);

  const freq = sampleRate / T0;
  // Filtro de sanidade para voz humana (tipicamente entre 40Hz e 2000Hz)
  if (isNaN(freq) || !isFinite(freq) || freq < 40 || freq > 2000) {
    return -1;
  }

  return freq;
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

/**
 * Cria a cadeia de processamento e nós de efeitos do microfone de forma unificada.
 * Conecta micGain a dryGain e aos nós de efeitos (EQ, Delay, Reverb).
 */
export function createMicEffectsChain(
  ctx: AudioContext,
  micGain: GainNode,
): MicEffectNodes {
  const dryGain = ctx.createGain();
  dryGain.gain.value = 1.0;
  micGain.connect(dryGain);
  dryGain.connect(ctx.destination);

  const eqBass = ctx.createBiquadFilter();
  eqBass.type = 'lowshelf';
  eqBass.frequency.value = 200;
  eqBass.gain.value = 0;
  micGain.connect(eqBass);

  const eqTreble = ctx.createBiquadFilter();
  eqTreble.type = 'highshelf';
  eqTreble.frequency.value = 6000;
  eqTreble.gain.value = 0;
  eqBass.connect(eqTreble);

  const delayNode = ctx.createDelay();
  delayNode.delayTime.value = 0.18;
  const feedbackGain = ctx.createGain();
  feedbackGain.gain.value = 0.15;
  const delayWet = ctx.createGain();
  delayWet.gain.value = 0;

  eqTreble.connect(delayNode);
  delayNode.connect(feedbackGain);
  feedbackGain.connect(delayNode);
  delayNode.connect(delayWet);
  delayWet.connect(ctx.destination);

  const reverbNode = ctx.createConvolver();
  reverbNode.buffer = createReverbImpulseResponse(ctx, 1.8, 3.0);
  const reverbWet = ctx.createGain();
  reverbWet.gain.value = 0;

  eqTreble.connect(reverbNode);
  reverbNode.connect(reverbWet);
  reverbWet.connect(ctx.destination);

  return {
    dryGain,
    eqBass,
    eqTreble,
    delayNode,
    feedbackGain,
    delayWet,
    reverbNode,
    reverbWet,
  };
}

/**
 * Aplica as configurações de efeitos (EQ, Reverb e Delay) na cadeia de áudio do cantor.
 */
export function applyVoiceEffectsConfig(
  fx: MicEffectNodes,
  cfg: VoiceConfig,
  enabled: boolean,
  currentTime: number,
) {
  if (enabled) {
    fx.eqBass.gain.setTargetAtTime(cfg.eqBassBoost, currentTime, 0.05);
    fx.eqTreble.gain.setTargetAtTime(-6.0, currentTime, 0.05);
    fx.delayNode.delayTime.setTargetAtTime(cfg.delayTime, currentTime, 0.05);
    fx.feedbackGain.gain.setTargetAtTime(cfg.delayFeedback, currentTime, 0.05);
    fx.delayWet.gain.setTargetAtTime(0.22, currentTime, 0.05);
    fx.reverbWet.gain.setTargetAtTime(cfg.reverbWet, currentTime, 0.05);
    fx.dryGain.gain.setTargetAtTime(0.70, currentTime, 0.05);
  } else {
    fx.eqBass.gain.setTargetAtTime(0, currentTime, 0.05);
    fx.eqTreble.gain.setTargetAtTime(0, currentTime, 0.05);
    fx.delayWet.gain.setTargetAtTime(0, currentTime, 0.05);
    fx.reverbWet.gain.setTargetAtTime(0, currentTime, 0.05);
    fx.dryGain.gain.setTargetAtTime(1.0, currentTime, 0.05);
  }
}
