// Detector de afinação (algoritmo YIN) rodando na thread de áudio.
// Não pesa a tela: o celular/PC só recebe ~45 resultados por segundo.
// Opções: canal 'mix' | 'L' | 'R' (interface com dois microfones num aparelho só).

class DollokeAfinacao extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.canal = o.canal || 'mix';
    this.fator = sampleRate > 32000 ? 2 : 1;          // reduz para ~24 kHz (metade do custo)
    this.sr = sampleRate / this.fator;
    this.N = this.sr > 20000 ? 1024 : 512;            // janela ~43 ms
    this.hop = this.N >> 1;                           // ~21 ms entre resultados
    this.tauMin = Math.max(2, Math.floor(this.sr / 1100));
    this.tauMax = Math.min(this.N >> 1, Math.ceil(this.sr / 70));
    this.W = this.N - this.tauMax;
    this.buf = new Float32Array(this.N);
    this.d = new Float32Array(this.tauMax + 2);
    this.n = 0;
    this.acum = 0;
    this.cont = 0;
    this.port.onmessage = e => {
      if (e.data && e.data.canal) this.canal = e.data.canal;
    };
  }

  process(inputs, outputs) {
    const inp = inputs[0];
    if (!inp || !inp.length || !inp[0]) return true;
    const L = inp[0];
    const R = inp[1] || inp[0];
    const canal = this.canal;
    for (let i = 0; i < L.length; i++) {
      const x = canal === 'L' ? L[i] : canal === 'R' ? R[i] : (L[i] + R[i]) * 0.5;
      this.acum += x;
      if (++this.cont === this.fator) {
        this.buf[this.n++] = this.acum / this.fator;
        this.acum = 0;
        this.cont = 0;
        if (this.n === this.N) {
          this.analisar();
          this.buf.copyWithin(0, this.hop);
          this.n = this.N - this.hop;
        }
      }
    }
    return true;
  }

  analisar() {
    const b = this.buf;
    const N = this.N;
    let s = 0;
    for (let i = 0; i < N; i++) s += b[i] * b[i];
    const rms = Math.sqrt(s / N);
    const t = currentTime;
    if (rms < 0.002) {
      this.port.postMessage({ t, f: 0, c: 0, r: rms });
      return;
    }
    const d = this.d;
    const W = this.W;
    const tauMax = this.tauMax;
    // função diferença
    for (let tau = 1; tau <= tauMax; tau++) {
      let soma = 0;
      for (let j = 0; j < W; j++) {
        const dif = b[j] - b[j + tau];
        soma += dif * dif;
      }
      d[tau] = soma;
    }
    // diferença normalizada acumulada
    d[0] = 1;
    let corrida = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      corrida += d[tau];
      d[tau] = corrida > 0 ? (d[tau] * tau) / corrida : 1;
    }
    // primeiro vale abaixo do limiar
    let tau = -1;
    for (let k = this.tauMin; k <= tauMax; k++) {
      if (d[k] < 0.15) {
        while (k + 1 <= tauMax && d[k + 1] < d[k]) k++;
        tau = k;
        break;
      }
    }
    if (tau < 0) {
      // sem vale claro: aceita o mínimo global se for razoável
      let melhor = this.tauMin;
      for (let k = this.tauMin + 1; k <= tauMax; k++) if (d[k] < d[melhor]) melhor = k;
      if (d[melhor] < 0.3) tau = melhor;
    }
    if (tau < 0) {
      this.port.postMessage({ t, f: 0, c: 0, r: rms });
      return;
    }
    // interpolação parabólica
    let tauFino = tau;
    if (tau > 1 && tau < tauMax) {
      const a = d[tau - 1];
      const c = d[tau + 1];
      const den = a + c - 2 * d[tau];
      if (den !== 0) tauFino = tau + (a - c) / (2 * den);
    }
    this.port.postMessage({ t, f: this.sr / tauFino, c: 1 - d[tau], r: rms });
  }
}

registerProcessor('dolloke-afinacao', DollokeAfinacao);
