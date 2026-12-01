'use client';
// ==========================================
// MICROFONE + DETECTOR DE AFINAÇÃO
// O cálculo roda num AudioWorklet (thread de áudio). Reserva para aparelho
// sem AudioWorklet: Analyser + o mesmo algoritmo, 30x por segundo.
// ==========================================

import { hzParaMidi } from '../shared/scoring';

export type Canal = 'mix' | 'L' | 'R';

export interface Quadro {
  /** hora do contexto de áudio (s) em que o quadro foi analisado */
  ctxT: number;
  /** nota MIDI (float) ou 0 sem voz */
  m: number;
  conf: number;
  rms: number;
}

const modulosCarregados = new WeakSet<BaseAudioContext>();

export async function abrirMicrofone(deviceId?: string, estereo = false): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      ...(estereo ? { channelCount: { ideal: 2 } } : {}),
    },
  });
}

/** Atraso estimado de entrada do microfone (s) */
export function atrasoEntrada(stream: MediaStream): number {
  const s = stream.getAudioTracks()[0]?.getSettings() as MediaTrackSettings & { latency?: number };
  return typeof s?.latency === 'number' && s.latency > 0 && s.latency < 0.5 ? s.latency : 0.02;
}

// --- YIN para a reserva (mesmo algoritmo do worklet) ---
function yin(buf: Float32Array, sr: number, d: Float32Array): number {
  const N = buf.length;
  const tauMax = Math.min(N >> 1, Math.ceil(sr / 70));
  const tauMin = Math.max(2, Math.floor(sr / 1100));
  const W = N - tauMax;
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) {
      const x = buf[j] - buf[j + tau];
      s += x * x;
    }
    d[tau] = s;
  }
  d[0] = 1;
  let corr = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    corr += d[tau];
    d[tau] = corr > 0 ? (d[tau] * tau) / corr : 1;
  }
  for (let k = tauMin; k <= tauMax; k++) {
    if (d[k] < 0.15) {
      while (k + 1 <= tauMax && d[k + 1] < d[k]) k++;
      let t = k;
      if (k > 1 && k < tauMax) {
        const den = d[k - 1] + d[k + 1] - 2 * d[k];
        if (den) t = k + (d[k - 1] - d[k + 1]) / (2 * den);
      }
      return sr / t;
    }
  }
  return 0;
}

export interface Detector {
  parar(): void;
  setCanal(c: Canal): void;
}

/**
 * Liga o detector numa fonte de áudio já existente.
 * onQuadro recebe ~45 quadros/s (worklet) ou ~30/s (reserva).
 */
export async function criarDetector(
  ctx: AudioContext,
  fonte: AudioNode,
  canal: Canal,
  onQuadro: (q: Quadro) => void,
): Promise<Detector> {
  // ruído de fundo adaptativo: a voz precisa passar ~8 dB acima do piso
  let piso = 0.01;
  const filtrar = (ctxT: number, hz: number, conf: number, rms: number) => {
    if (rms < piso) piso = rms;
    else piso += (rms - piso) * 0.0008;
    const voz = hz > 65 && hz < 1200 && rms > Math.max(0.004, piso * 2.5);
    onQuadro({ ctxT, m: voz ? hzParaMidi(hz) : 0, conf, rms });
  };

  if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    try {
      if (!modulosCarregados.has(ctx)) {
        await ctx.audioWorklet.addModule('/worklets/afinacao.js');
        modulosCarregados.add(ctx);
      }
      const node = new AudioWorkletNode(ctx, 'dolloke-afinacao', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 2,
        channelCountMode: 'explicit',
        channelInterpretation: 'discrete',
        processorOptions: { canal },
      });
      // saída muda ligada ao destino só para o navegador processar o nó
      const mudo = ctx.createGain();
      mudo.gain.value = 0;
      node.connect(mudo);
      mudo.connect(ctx.destination);
      node.port.onmessage = (e: MessageEvent<{ t: number; f: number; c: number; r: number }>) => {
        const { t, f, c, r } = e.data;
        filtrar(t, f, c, r);
      };
      fonte.connect(node);
      return {
        parar() {
          node.port.onmessage = null;
          try {
            fonte.disconnect(node);
          } catch { /* já desligado */ }
          node.disconnect();
          mudo.disconnect();
        },
        setCanal(c: Canal) {
          node.port.postMessage({ canal: c });
        },
      };
    } catch (e) {
      console.warn('[Dolloke] AudioWorklet indisponível, usando reserva:', e);
    }
  }

  // reserva: Analyser + YIN no navegador
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  fonte.connect(analyser);
  const dados = new Float32Array(analyser.fftSize);
  const meio = new Float32Array(1024);
  const d = new Float32Array(600);
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(dados);
    // reduz para metade da taxa (custo)
    for (let i = 0; i < 1024; i++) meio[i] = (dados[2 * i] + dados[2 * i + 1]) * 0.5;
    let s = 0;
    for (let i = 0; i < 1024; i++) s += meio[i] * meio[i];
    const rms = Math.sqrt(s / 1024);
    const hz = rms > 0.002 ? yin(meio, ctx.sampleRate / 2, d) : 0;
    filtrar(ctx.currentTime, hz, hz ? 0.8 : 0, rms);
  }, 33);
  return {
    parar() {
      clearInterval(timer);
      try {
        fonte.disconnect(analyser);
      } catch { /* já desligado */ }
    },
    setCanal() { /* reserva usa a mistura */ },
  };
}

/** Duração da janela de análise (s): o quadro representa o meio dela */
export function meiaJanela(ctx: BaseAudioContext): number {
  const fator = ctx.sampleRate > 32000 ? 2 : 1;
  const N = ctx.sampleRate / fator > 20000 ? 1024 : 512;
  return (N * fator) / ctx.sampleRate / 2;
}
