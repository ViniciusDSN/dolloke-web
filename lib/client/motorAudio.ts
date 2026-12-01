'use client';
// ==========================================
// MOTOR DE ÁUDIO DO ANFITRIÃO (TV/PC)
// Antes: dois <audio> separados, corrigidos só quando passavam de 300 ms de
// diferença -> voz e instrumental levemente fora de sincronia.
// Agora: os dois arquivos são decodificados e tocam no MESMO relógio do
// Web Audio, começando na mesma amostra. Sincronia perfeita por construção.
// Reserva: se o aparelho não aguentar decodificar (memória), usa <audio>
// passando pelo mesmo contexto e corrige a diferença continuamente.
// ==========================================

export type EstadoMotor = 'vazio' | 'carregando' | 'pronto' | 'erro';

export interface Volumes {
  geral: number;
  inst: number;
  voc: number;
  vocAtivo: boolean;
  /** ganho da normalização de volume entre músicas (1 = sem ajuste) */
  normalizacao: number;
}

async function baixar(url: string, onProgresso: (f: number) => void, sinal: AbortSignal): Promise<ArrayBuffer> {
  const r = await fetch(url, { signal: sinal });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const total = Number(r.headers.get('content-length')) || 0;
  const leitor = r.body.getReader();
  const partes: Uint8Array[] = [];
  let recebido = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    recebido += value.length;
    if (total) onProgresso(recebido / total);
  }
  const buf = new Uint8Array(recebido);
  let o = 0;
  for (const p of partes) {
    buf.set(p, o);
    o += p.length;
  }
  return buf.buffer;
}

function comTempoLimite<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('tempo esgotado')), ms);
    p.then(v => {
      clearTimeout(t);
      res(v);
    }, e => {
      clearTimeout(t);
      rej(e);
    });
  });
}

export class MotorAudio {
  readonly ctx: AudioContext;
  private master: GainNode;
  private gInst: GainNode;
  private gVoc: GainNode;
  private limitador: DynamicsCompressorNode;

  private bufInst: AudioBuffer | null = null;
  private bufVoc: AudioBuffer | null = null;
  private srcInst: AudioBufferSourceNode | null = null;
  private srcVoc: AudioBufferSourceNode | null = null;

  private elInst: HTMLAudioElement | null = null;
  private elVoc: HTMLAudioElement | null = null;
  private vigiaDrift: ReturnType<typeof setInterval> | null = null;

  modo: 'buffer' | 'elemento' = 'buffer';
  estado: EstadoMotor = 'vazio';
  progresso = 0;
  duracao = 0;
  chave = '';
  onFim: (() => void) | null = null;
  onEstado: (() => void) | null = null;

  private inicioCtx = 0;
  private inicioPos = 0;
  private _tocando = false;
  private geracao = 0;
  private abortar: AbortController | null = null;

  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    // "playback" = buffers maiores: menos processamento, sem engasgos em TV fraca
    this.ctx = new AC({ latencyHint: 'playback' });
    this.master = this.ctx.createGain();
    this.gInst = this.ctx.createGain();
    this.gVoc = this.ctx.createGain();
    this.gVoc.gain.value = 0;
    this.limitador = this.ctx.createDynamicsCompressor();
    // limitador: só segura picos (a normalização pode aumentar o volume)
    this.limitador.threshold.value = -2;
    this.limitador.knee.value = 0;
    this.limitador.ratio.value = 20;
    this.limitador.attack.value = 0.003;
    this.limitador.release.value = 0.25;
    this.gInst.connect(this.master);
    this.gVoc.connect(this.master);
    this.master.connect(this.limitador);
    this.limitador.connect(this.ctx.destination);
  }

  get tocando() {
    return this._tocando;
  }

  private avisar() {
    this.onEstado?.();
  }

  /** Baixa e prepara a música. Pode ser chamado no lobby para já deixar pronta. */
  async carregar(instUrl: string, vocUrl: string): Promise<void> {
    const chave = `${instUrl}|${vocUrl}`;
    if (this.chave === chave && (this.estado === 'pronto' || this.estado === 'carregando')) return;
    this.descarregar();
    this.chave = chave;
    this.estado = 'carregando';
    this.progresso = 0;
    this.avisar();
    const minha = ++this.geracao;
    const ab = new AbortController();
    this.abortar = ab;
    let pInst = 0;
    let pVoc = 0;
    const prog = () => {
      this.progresso = pInst * 0.62 + pVoc * 0.28;
      this.avisar();
    };
    try {
      // um de cada vez: em TV com pouca memória decodificar os dois juntos pesa
      const aInst = await baixar(instUrl, f => { pInst = f; prog(); }, ab.signal);
      if (minha !== this.geracao) return;
      const bi = await comTempoLimite(this.ctx.decodeAudioData(aInst), 40000);
      if (minha !== this.geracao) return;
      const aVoc = await baixar(vocUrl, f => { pVoc = f; prog(); }, ab.signal);
      if (minha !== this.geracao) return;
      const bv = await comTempoLimite(this.ctx.decodeAudioData(aVoc), 40000);
      if (minha !== this.geracao) return;
      this.bufInst = bi;
      this.bufVoc = bv;
      this.duracao = bi.duration;
      this.modo = 'buffer';
      this.estado = 'pronto';
      this.progresso = 1;
      this.avisar();
    } catch (e) {
      if (minha !== this.geracao || ab.signal.aborted) return;
      console.warn('[Dolloke] decodificação falhou, usando <audio>:', e);
      this.prepararElementos(instUrl, vocUrl, minha);
    }
  }

  private prepararElementos(instUrl: string, vocUrl: string, minha: number) {
    this.modo = 'elemento';
    const criar = (src: string) => {
      const el = new Audio();
      el.preload = 'auto';
      el.src = src;
      return el;
    };
    this.elInst = criar(instUrl);
    this.elVoc = criar(vocUrl);
    this.ctx.createMediaElementSource(this.elInst).connect(this.gInst);
    this.ctx.createMediaElementSource(this.elVoc).connect(this.gVoc);
    this.elInst.addEventListener('ended', () => {
      if (this._tocando) {
        this._tocando = false;
        this.onFim?.();
      }
    });
    const pronto = () => {
      if (minha !== this.geracao) return;
      this.duracao = this.elInst?.duration || 0;
      this.estado = 'pronto';
      this.progresso = 1;
      this.avisar();
    };
    if (this.elInst.readyState >= 1) pronto();
    else this.elInst.addEventListener('loadedmetadata', pronto, { once: true });
    this.elInst.addEventListener('error', () => {
      if (minha !== this.geracao) return;
      this.estado = 'erro';
      this.avisar();
    }, { once: true });
  }

  /** Garante o áudio liberado (navegadores bloqueiam som sem um toque do usuário) */
  async liberar(): Promise<boolean> {
    if (this.ctx.state !== 'running') {
      // sem um toque do usuário o resume() pode ficar pendente para sempre: espera no máximo 0,8 s
      await Promise.race([this.ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 800))]);
    }
    return this.ctx.state === 'running';
  }

  get bloqueado(): boolean {
    return this.ctx.state !== 'running';
  }

  private pararFontes() {
    for (const s of [this.srcInst, this.srcVoc]) {
      if (!s) continue;
      s.onended = null;
      try {
        s.stop();
      } catch { /* já parado */ }
      s.disconnect();
    }
    this.srcInst = null;
    this.srcVoc = null;
  }

  tocar(pos = this.posicao()): void {
    if (this.estado !== 'pronto') return;
    this.liberar();
    pos = Math.max(0, Math.min(pos, Math.max(0, this.duracao - 0.05)));
    if (this.modo === 'buffer' && this.bufInst && this.bufVoc) {
      this.pararFontes();
      const inicio = this.ctx.currentTime + 0.06; // agenda um pouco à frente: os dois na mesma amostra
      const si = this.ctx.createBufferSource();
      si.buffer = this.bufInst;
      si.connect(this.gInst);
      const sv = this.ctx.createBufferSource();
      sv.buffer = this.bufVoc;
      sv.connect(this.gVoc);
      si.start(inicio, pos);
      sv.start(inicio, Math.min(pos, Math.max(0, this.bufVoc.duration - 0.01)));
      si.onended = () => {
        if (this.srcInst === si && this._tocando) {
          this._tocando = false;
          this.inicioPos = this.duracao;
          this.onFim?.();
        }
      };
      this.srcInst = si;
      this.srcVoc = sv;
      this.inicioCtx = inicio;
      this.inicioPos = pos;
      this._tocando = true;
    } else if (this.elInst && this.elVoc) {
      this.elInst.currentTime = pos;
      this.elVoc.currentTime = pos;
      this._tocando = true;
      Promise.all([this.elInst.play(), this.elVoc.play()]).catch(() => {});
      this.vigiarDrift();
    }
    this.avisar();
  }

  pausar(): void {
    if (!this._tocando) return;
    const p = this.posicao();
    if (this.modo === 'buffer') this.pararFontes();
    else {
      this.elInst?.pause();
      this.elVoc?.pause();
      if (this.vigiaDrift) clearInterval(this.vigiaDrift);
      this.vigiaDrift = null;
    }
    this.inicioPos = p;
    this._tocando = false;
    this.avisar();
  }

  irPara(pos: number): void {
    if (this._tocando) this.tocar(pos);
    else {
      this.inicioPos = Math.max(0, Math.min(pos, this.duracao));
      if (this.elInst) this.elInst.currentTime = this.inicioPos;
      if (this.elVoc) this.elVoc.currentTime = this.inicioPos;
      this.avisar();
    }
  }

  /** Corrige a diferença entre os dois <audio> (modo reserva) */
  private vigiarDrift() {
    if (this.vigiaDrift) clearInterval(this.vigiaDrift);
    this.vigiaDrift = setInterval(() => {
      const a = this.elInst;
      const b = this.elVoc;
      if (!a || !b || a.paused) return;
      const d = b.currentTime - a.currentTime;
      if (Math.abs(d) > 0.25) {
        b.currentTime = a.currentTime;
        b.playbackRate = 1;
      } else if (Math.abs(d) > 0.015) {
        b.playbackRate = 1 - Math.max(-0.03, Math.min(0.03, d * 0.6));
      } else b.playbackRate = 1;
    }, 300);
  }

  /** Posição programada (relógio do contexto) */
  posicao(): number {
    if (!this._tocando) return this.inicioPos;
    if (this.modo === 'elemento') return this.elInst?.currentTime ?? this.inicioPos;
    return this.inicioPos + Math.max(0, this.ctx.currentTime - this.inicioCtx);
  }

  /** Posição que está SAINDO na caixa de som agora (desconta o atraso de saída) */
  posicaoOuvida(): number {
    if (!this._tocando) return this.inicioPos;
    const atrasoSaida = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency || this.ctx.baseLatency || 0;
    if (this.modo === 'elemento') return Math.max(0, (this.elInst?.currentTime ?? 0) - atrasoSaida);
    let ctxAgora = this.ctx.currentTime - atrasoSaida;
    const ts = this.ctx.getOutputTimestamp?.();
    if (ts && ts.contextTime && ts.performanceTime) {
      ctxAgora = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
    }
    return this.inicioPos + Math.max(0, ctxAgora - this.inicioCtx);
  }

  aplicarVolumes(v: Volumes): void {
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(Math.max(0, v.geral) * Math.max(0, v.normalizacao), t, 0.04);
    this.gInst.gain.setTargetAtTime(Math.max(0, v.inst), t, 0.04);
    this.gVoc.gain.setTargetAtTime(v.vocAtivo ? Math.max(0, v.voc) : 0, t, 0.04);
  }

  descarregar(): void {
    this.geracao++;
    this.abortar?.abort();
    this.abortar = null;
    this.pararFontes();
    if (this.vigiaDrift) clearInterval(this.vigiaDrift);
    this.vigiaDrift = null;
    for (const el of [this.elInst, this.elVoc]) {
      if (!el) continue;
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    this.elInst = null;
    this.elVoc = null;
    this.bufInst = null;
    this.bufVoc = null;
    this._tocando = false;
    this.inicioPos = 0;
    this.duracao = 0;
    this.estado = 'vazio';
    this.chave = '';
    this.avisar();
  }
}

// Um motor por página: o lobby já começa a carregar a música
const g = globalThis as unknown as { __dollokeMotor?: MotorAudio };
export function obterMotor(): MotorAudio {
  if (!g.__dollokeMotor) g.__dollokeMotor = new MotorAudio();
  return g.__dollokeMotor;
}
