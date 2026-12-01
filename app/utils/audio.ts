// ==========================================
// EFEITOS DO MICROFONE (retorno do cantor na caixa, modo PC)
// A detecção de afinação foi para lib/client/afinacao.ts (AudioWorklet).
// ==========================================

import type { NotaAlvo } from '@/lib/shared/types';
import type { VoiceConfig, MicEffectNodes } from '../types';

export { formatTime } from '@/lib/shared/lyrics';

/** Resposta ao impulso do reverb: ruído com decaimento exponencial */
export function createReverbImpulseResponse(audioContext: BaseAudioContext, duration: number, decay: number): AudioBuffer {
  const sampleRate = audioContext.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = audioContext.createBuffer(2, length, sampleRate);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);
  for (let i = 0; i < length; i++) {
    const env = Math.pow(1 - i / length, decay);
    left[i] = (Math.random() * 2 - 1) * env;
    right[i] = (Math.random() * 2 - 1) * env;
  }
  return impulse;
}

/** Sugere EQ/delay/reverb a partir do gabarito (voz aguda/grave, música rápida/lenta) */
export function analisarEstiloVoz(notas: NotaAlvo[]): VoiceConfig {
  const cfg: VoiceConfig = {
    eqHighCut: 8000,
    eqBassBoost: 2.0,
    delayTime: 0.18,
    delayFeedback: 0.15,
    reverbDecay: 1.8,
    reverbWet: 0.2,
  };
  if (!notas || notas.length === 0) return cfg;
  let soma = 0;
  for (const n of notas) soma += 440 * Math.pow(2, (n.m - 69) / 12);
  const freqMedia = soma / notas.length;
  const duracao = notas[notas.length - 1].e - notas[0].s;
  const densidade = duracao > 0 ? notas.length / duracao : 1;
  const aguda = freqMedia > 260;
  const rapida = densidade > 2.2;
  cfg.eqHighCut = aguda ? 6500 : 8500;
  cfg.eqBassBoost = aguda ? 5.0 : 2.5;
  if (rapida) {
    cfg.delayTime = 0.12;
    cfg.delayFeedback = 0.15;
    cfg.reverbDecay = 1.2;
    cfg.reverbWet = 0.25;
  } else {
    cfg.delayTime = 0.22;
    cfg.delayFeedback = 0.28;
    cfg.reverbDecay = 2.2;
    cfg.reverbWet = 0.45;
  }
  return cfg;
}

/** Cadeia de efeitos do microfone: seco + EQ -> delay e reverb */
export function createMicEffectsChain(ctx: AudioContext, micGain: GainNode): MicEffectNodes {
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

  return { dryGain, eqBass, eqTreble, delayNode, feedbackGain, delayWet, reverbNode, reverbWet };
}

/** Liga/desliga os efeitos com a configuração sugerida */
export function applyVoiceEffectsConfig(fx: MicEffectNodes, cfg: VoiceConfig, enabled: boolean, currentTime: number) {
  if (enabled) {
    fx.eqBass.gain.setTargetAtTime(cfg.eqBassBoost, currentTime, 0.05);
    fx.eqTreble.gain.setTargetAtTime(-6.0, currentTime, 0.05);
    fx.delayNode.delayTime.setTargetAtTime(cfg.delayTime, currentTime, 0.05);
    fx.feedbackGain.gain.setTargetAtTime(cfg.delayFeedback, currentTime, 0.05);
    fx.delayWet.gain.setTargetAtTime(0.22, currentTime, 0.05);
    fx.reverbWet.gain.setTargetAtTime(cfg.reverbWet, currentTime, 0.05);
    fx.dryGain.gain.setTargetAtTime(0.7, currentTime, 0.05);
  } else {
    fx.eqBass.gain.setTargetAtTime(0, currentTime, 0.05);
    fx.eqTreble.gain.setTargetAtTime(0, currentTime, 0.05);
    fx.delayWet.gain.setTargetAtTime(0, currentTime, 0.05);
    fx.reverbWet.gain.setTargetAtTime(0, currentTime, 0.05);
    fx.dryGain.gain.setTargetAtTime(1.0, currentTime, 0.05);
  }
}
