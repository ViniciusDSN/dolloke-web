'use client';
// ==========================================
// GRÁFICO DE AFINAÇÃO AO VIVO (canvas)
// Feito para TV fraca: desenho direto no canvas, sem React a cada quadro,
// no máximo 30 quadros/s na TV, sem sombras/desfoques (caros), só retângulos
// e linhas do trecho visível (busca binária no gabarito).
// ==========================================

import type { NotaAlvo } from '../shared/types';
import { faixaDeNotas } from '../shared/notes';
import { distanciaSemitons, primeiraNotaAte } from '../shared/scoring';

const CAP = 1024; // pontos guardados por cantor (~20 s)

interface Trilha {
  cor: string;
  t: Float32Array;
  m: Float32Array;
  ini: number;
  n: number;
}

export class GraficoAfinacao {
  private c2d: CanvasRenderingContext2D;
  private notas: NotaAlvo[] = [];
  private faixa = { min: 48, max: 72 };
  private trilhas = new Map<string, Trilha>();
  private raf = 0;
  private ultimo = 0;
  private W = 0;
  private H = 0;
  private getPos: () => number = () => 0;
  private intervalo: number;
  private dpr: number;
  private tolerancia = 1;
  private parado = true;
  antes = 2.2;
  depois = 4.3;

  constructor(private canvas: HTMLCanvasElement, private leve: boolean) {
    this.intervalo = leve ? 33 : 16;
    this.dpr = leve ? 1 : Math.min(2, window.devicePixelRatio || 1);
    this.c2d = canvas.getContext('2d') as CanvasRenderingContext2D;
    this.redimensionar();
  }

  setNotas(notas: NotaAlvo[]) {
    this.notas = notas;
    this.faixa = faixaDeNotas(notas);
    this.desenharUmaVez();
  }

  setTolerancia(t: number) {
    this.tolerancia = t;
  }

  setJogadores(js: { id: string; cor: string }[]) {
    const ids = new Set(js.map(j => j.id));
    for (const id of [...this.trilhas.keys()]) if (!ids.has(id)) this.trilhas.delete(id);
    for (const j of js) {
      const t = this.trilhas.get(j.id);
      if (t) t.cor = j.cor;
      else this.trilhas.set(j.id, { cor: j.cor, t: new Float32Array(CAP), m: new Float32Array(CAP), ini: 0, n: 0 });
    }
  }

  limpar() {
    for (const t of this.trilhas.values()) {
      t.ini = 0;
      t.n = 0;
    }
  }

  add(id: string, t: number, m: number) {
    const tr = this.trilhas.get(id);
    if (!tr || !(m > 0)) return;
    // ponto fora de ordem (seek para trás): recomeça a trilha
    if (tr.n && t < tr.t[(tr.ini + tr.n - 1) % CAP] - 1) {
      tr.ini = 0;
      tr.n = 0;
    }
    const i = (tr.ini + tr.n) % CAP;
    tr.t[i] = t;
    tr.m[i] = m;
    if (tr.n < CAP) tr.n++;
    else tr.ini = (tr.ini + 1) % CAP;
  }

  redimensionar() {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(50, Math.round(r.width * this.dpr));
    const h = Math.max(30, Math.round(r.height * this.dpr));
    if (w !== this.canvas.width || h !== this.canvas.height) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.W = w;
    this.H = h;
    this.desenharUmaVez();
  }

  iniciar(getPos: () => number) {
    this.getPos = getPos;
    this.parado = false;
    if (!this.raf) this.raf = requestAnimationFrame(this.laco);
  }

  parar() {
    this.parado = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.desenharUmaVez();
  }

  destruir() {
    this.parar();
    this.trilhas.clear();
  }

  private laco = (agora: number) => {
    this.raf = 0;
    if (this.parado) return;
    if (agora - this.ultimo >= this.intervalo - 2 && !document.hidden) {
      this.ultimo = agora;
      this.desenhar(this.getPos());
    }
    this.raf = requestAnimationFrame(this.laco);
  };

  private desenharUmaVez() {
    if (this.W) this.desenhar(this.getPos());
  }

  private notaEm(t: number): NotaAlvo | null {
    const i = primeiraNotaAte(this.notas, t);
    const n = this.notas[i];
    return n && n.s - 0.08 <= t ? n : null;
  }

  private desenhar(pos: number) {
    const c = this.c2d;
    const { W, H } = this;
    const pad = Math.round(H * 0.08);
    const { min, max } = this.faixa;
    const faixa = Math.max(6, max - min);
    const linha = (H - 2 * pad) / faixa;
    const xPlay = Math.round(W * 0.3);
    const escala = (W - xPlay) / this.depois; // px por segundo
    const xDe = (t: number) => xPlay + (t - pos) * escala;
    const yDe = (m: number) => H - pad - (m - min) * linha;

    c.clearRect(0, 0, W, H); // fundo transparente: o gráfico flutua sobre a capa

    // linhas de oitava (Dó)
    c.fillStyle = 'rgba(255,255,255,0.05)';
    for (let m = Math.ceil(min / 12) * 12; m <= max; m += 12) c.fillRect(0, Math.round(yDe(m)), W, 1);

    // notas-alvo visíveis
    const tIni = pos - this.antes;
    const tFim = pos + this.depois;
    const altura = Math.max(4, Math.min(linha * 0.85, H * 0.09));
    const atual = this.notaEm(pos);
    for (let i = primeiraNotaAte(this.notas, tIni); i < this.notas.length; i++) {
      const n = this.notas[i];
      if (n.s > tFim) break;
      const x0 = Math.max(0, xDe(n.s));
      const x1 = Math.min(W, xDe(n.e));
      if (x1 <= x0) continue;
      c.fillStyle = n === atual ? 'rgba(255,230,0,0.8)' : n.e < pos ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.32)';
      c.fillRect(x0, yDe(n.m) - altura / 2, x1 - x0, altura);
    }

    // cabeça de leitura
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(xPlay - 1, 0, 2, H);

    // trilhas dos cantores
    const centro = (min + max) / 2;
    const passo = this.leve ? 2 : 1;
    c.lineWidth = Math.max(3, Math.round(linha * 0.35));
    c.lineCap = 'round';
    for (const tr of this.trilhas.values()) {
      if (!tr.n) continue;
      c.strokeStyle = tr.cor;
      c.beginPath();
      let antT = -1;
      let antY = 0;
      let ultimoM = 0;
      let ultimoT = -1;
      for (let k = 0; k < tr.n; k += passo) {
        const i = (tr.ini + k) % CAP;
        const t = tr.t[i];
        if (t < tIni) continue;
        if (t > pos + 0.05) break;
        // dobra a oitava para perto da nota-alvo (homem cantando música de mulher)
        const alvo = this.notaEm(t);
        const ref = alvo ? alvo.m : centro;
        const m = tr.m[i] + 12 * Math.round((ref - tr.m[i]) / 12);
        const x = xDe(t);
        const y = yDe(m);
        if (antT < 0 || t - antT > 0.15 || Math.abs(y - antY) > linha * 5) c.moveTo(x, y);
        else c.lineTo(x, y);
        antT = t;
        antY = y;
        ultimoM = m;
        ultimoT = t;
      }
      c.stroke();
      // acertando agora: bolinha na cabeça de leitura
      if (ultimoT > 0 && pos - ultimoT < 0.2 && atual && distanciaSemitons(ultimoM, atual.m) <= this.tolerancia) {
        c.globalAlpha = 0.45;
        c.fillStyle = tr.cor;
        c.beginPath();
        c.arc(xPlay, yDe(atual.m), altura * 1.1, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = 1;
      }
    }
  }
}
