"use client";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LetraData, LetraLinha } from '@/lib/shared/types';
import { linhaAtiva } from '@/lib/shared/lyrics';

// ==========================================
// LETRA AO VIVO (karaokê clássico, 4 linhas)
// anterior (pequena) · atual (grande, preenche palavra por palavra) · próxima · a seguinte (pequena)
// A linha atual muda pelo React (poucas vezes por minuto); o preenchimento da
// palavra é feito direto no elemento a cada quadro (30 fps), sem re-render.
// ==========================================

interface Props {
  letra: LetraData | null;
  getPos: () => number;
  tocando: boolean;
  isTV: boolean;
  duracao: number;
  carregando?: boolean;
  /** avisa o palco quando a introdução longa começa/termina (o título vai para o centro e volta) */
  onIntro?: (ativa: boolean) => void;
  /** música surpresa ainda escondida: nenhuma linha da letra aparece */
  esconderPrevia?: boolean;
}

const PAUSA_MIN = 6; // s sem cantar para mostrar a barra de pausa
/** A introdução termina este tanto antes da primeira linha: dá tempo do título voltar para o canto */
const SAIDA_INTRO = 2.5;

// Linha atual e próxima com o mesmo tamanho-base (a letra é o principal da tela: usa a
// largura toda e cresce também pela altura). Quem decide o tamanho final é encaixar().
const TAMANHO = {
  atual: 'text-[clamp(1.8rem,min(4.6vw,8.4vh),5.6rem)] leading-[1.15]',
  proxima: 'text-[clamp(1.8rem,min(4.6vw,8.4vh),5.6rem)] leading-[1.15]',
  pequena: 'text-[clamp(1.05rem,min(2.3vw,4.2vh),2.8rem)] leading-tight',
};

/** Encolher mais que isto deixa a frase miúda: a partir daqui ela quebra em duas linhas */
const MIN_ESCALA = 0.72;

/** Põe uma linha na largura: encolhe um pouco ou, se for muito longa, quebra em 2 (ou 3) linhas */
function ajustarLinha(el: HTMLElement, largura: number, base: number, podeQuebrar: boolean): number {
  el.style.whiteSpace = '';
  el.style.maxWidth = '';
  el.style.textWrap = '';
  el.style.fontSize = `${base}px`;
  const w = el.scrollWidth;
  if (w <= largura) return base;
  const r = largura / w;
  if (r >= MIN_ESCALA || !podeQuebrar) {
    const fs = Math.floor(base * r * 10) / 10;
    el.style.fontSize = `${fs}px`;
    return fs;
  }
  let n = 2;
  while (n < 3 && r * n * 0.9 < MIN_ESCALA) n++;
  const fs = Math.floor(base * Math.min(1, r * n * 0.9) * 10) / 10;
  el.style.whiteSpace = 'normal';
  el.style.maxWidth = `${largura}px`;
  el.style.textWrap = 'balance';
  el.style.fontSize = `${fs}px`;
  return fs;
}

/**
 * Tamanho de cada linha:
 * - a atual vem primeiro; longa demais quebra em duas em vez de virar letra miúda;
 * - a próxima nunca fica maior que a atual, e as pequenas ficam bem menores;
 * - no fim, se o bloco não cabe na altura, tudo encolhe junto.
 */
function encaixar(caixa: HTMLElement | null) {
  if (!caixa) return;
  // folga para a faixa da linha atual e para a borda que muitas TVs cortam (overscan)
  const largura = caixa.clientWidth * 0.86;
  const linhas = [...caixa.querySelectorAll<HTMLElement>('[data-linha]')];
  const baseDe = (el: HTMLElement) => {
    el.style.fontSize = '';
    return parseFloat(getComputedStyle(el).fontSize);
  };
  const atual = linhas.find(el => el.dataset.linha === 'atual');
  const fsAtual = atual ? ajustarLinha(atual, largura, baseDe(atual), true) : Infinity;
  for (const el of linhas) {
    if (el === atual) continue;
    if (el.dataset.linha === 'proxima') ajustarLinha(el, largura, Math.min(baseDe(el), fsAtual), true);
    else ajustarLinha(el, largura, Math.min(baseDe(el), fsAtual * 0.62), false);
  }
  // altura: o bloco da letra não pode passar da área dele
  const disponivel = caixa.parentElement?.clientHeight ?? 0;
  for (let i = 0; i < 2 && disponivel > 0 && caixa.scrollHeight > disponivel; i++) {
    const f = (disponivel / caixa.scrollHeight) * 0.97;
    for (const el of linhas) el.style.fontSize = `${Math.floor(parseFloat(el.style.fontSize) * f * 10) / 10}px`;
  }
}

export default function LetraAoVivo({ letra, getPos, duracao, carregando, onIntro, esconderPrevia }: Props) {
  const linhas = useMemo<LetraLinha[]>(() => {
    if (!letra) return [];
    const off = letra.offset || 0;
    return letra.linhas.map(l => ({
      t: l.t + off,
      e: l.e + off,
      text: l.text,
      words: l.words?.map(w => ({ t: w.t + off, e: w.e + off, w: w.w })),
    }));
  }, [letra]);

  const [idx, setIdx] = useState(-1);
  const [pausa, setPausa] = useState(false);
  const [intro, setIntro] = useState(false);
  const onIntroRef = useRef(onIntro);
  const palavrasRef = useRef<(HTMLSpanElement | null)[]>([]);
  const barraRef = useRef<HTMLDivElement>(null);
  const planoRef = useRef<HTMLDivElement>(null);
  const caixaRef = useRef<HTMLDivElement>(null);
  const contagemRef = useRef<HTMLSpanElement>(null);
  const getPosRef = useRef(getPos);

  // encaixa as linhas na largura a cada troca de linha e quando a tela muda de tamanho
  useLayoutEffect(() => {
    encaixar(caixaRef.current);
  }, [idx, linhas, pausa]);
  useEffect(() => {
    const el = caixaRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => encaixar(el));
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement); // a altura disponível também conta
    // a fonte da letra pode chegar depois da primeira medida (TV lenta): mede de novo
    document.fonts?.ready.then(() => encaixar(el)).catch(() => {});
    return () => ro.disconnect();
  }, [linhas.length]);

  useEffect(() => {
    getPosRef.current = getPos;
    onIntroRef.current = onIntro;
  }, [getPos, onIntro]);

  useEffect(() => {
    onIntroRef.current?.(intro);
  }, [intro]);
  useEffect(() => () => onIntroRef.current?.(false), []);

  // laço de animação
  useEffect(() => {
    let raf = 0;
    let ultimo = 0;
    let idxAtual = -2;
    let pausaAtual = false;
    let introAtual = false;
    let prog: number[] = [];
    const passo = (agora: number) => {
      raf = requestAnimationFrame(passo);
      if (agora - ultimo < 31) return; // ~30 fps bastam para o preenchimento
      ultimo = agora;
      const pos = getPosRef.current();

      if (letra?.textoPlano && planoRef.current && duracao > 0) {
        const el = planoRef.current;
        const alvo = Math.max(0, Math.min(1, pos / duracao)) * (el.scrollHeight - el.clientHeight);
        if (Math.abs(el.scrollTop - alvo) > 1) el.scrollTop = alvo;
        return;
      }
      if (!linhas.length) return;

      const i = linhaAtiva(linhas, pos);
      if (i !== idxAtual) {
        idxAtual = i;
        prog = [];
        setIdx(i);
      }

      // palavra por palavra
      const l = i >= 0 ? linhas[i] : null;
      if (l?.words) {
        const spans = palavrasRef.current;
        for (let k = 0; k < l.words.length; k++) {
          const w = l.words[k];
          const p = pos >= w.e ? 1 : pos <= w.t ? 0 : (pos - w.t) / Math.max(0.01, w.e - w.t);
          const r = Math.round(p * 50) / 50;
          if (prog[k] !== r && spans[k]) {
            prog[k] = r;
            spans[k]!.style.setProperty('--p', String(r));
          }
        }
      }

      // pausa instrumental (inclui a introdução)
      const fimAtual = l ? (l.words?.length ? l.words[l.words.length - 1].e : Math.min(l.e, l.t + 5)) : 0;
      const prox = linhas[i + 1];
      let emPausa = false;
      if (prox && prox.t - fimAtual > PAUSA_MIN && pos > fimAtual + 1 && pos < prox.t) {
        emPausa = true;
        const ini = fimAtual + 1;
        const f = Math.max(0, Math.min(1, (pos - ini) / Math.max(0.1, prox.t - ini)));
        if (barraRef.current) barraRef.current.style.transform = `scaleX(${f.toFixed(3)})`;
        if (contagemRef.current) {
          const txt = String(Math.max(1, Math.ceil(prox.t - pos)));
          if (contagemRef.current.textContent !== txt) contagemRef.current.textContent = txt;
        }
      }
      if (emPausa !== pausaAtual) {
        pausaAtual = emPausa;
        setPausa(emPausa);
      }
      const emIntro = i < 0 && emPausa && !!prox && prox.t - pos > SAIDA_INTRO;
      if (emIntro !== introAtual) {
        introAtual = emIntro;
        setIntro(emIntro);
      }
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [linhas, letra?.textoPlano, duracao]);

  if (carregando) {
    return <p className="text-zinc-300 text-xl md:text-2xl font-semibold animate-pulse">Carregando a letra...</p>;
  }

  if (letra?.textoPlano) {
    return (
      <div ref={planoRef} className="w-full h-full overflow-y-hidden p-4 max-w-3xl" style={esconderPrevia ? { visibility: 'hidden' } : undefined}>
        <p className="text-zinc-100 leading-relaxed whitespace-pre-wrap font-medium text-center tv-lyric-text py-[40vh]">
          {letra.textoPlano}
        </p>
      </div>
    );
  }

  if (!linhas.length) {
    return <p className="text-zinc-300 text-xl md:text-2xl font-semibold">Sem letra cadastrada</p>;
  }

  // introdução longa: o título (com o vinil) fica no centro, vindo do palco; aqui só a contagem
  if (intro) {
    return (
      <div ref={caixaRef} className="flex flex-col items-center w-full px-4 md:px-10 text-center fade-scale">
        <div className="mt-[22vh] flex flex-col items-center gap-3">
          <span className="text-white/75 font-semibold uppercase tracking-[0.3em] text-[clamp(0.7rem,1vw,1.1rem)]">A letra começa em</span>
          <span ref={contagemRef} className="font-display font-extrabold text-emerald-500 tabular-nums text-[clamp(2.5rem,5vw,5.5rem)] leading-none" />
          <div className="w-48 md:w-96 h-2.5 md:h-3 bg-white/15 rounded-full overflow-hidden">
            <div ref={barraRef} className="h-full w-full bg-emerald-500 rounded-full origin-left" style={{ transform: 'scaleX(0)' }} />
          </div>
        </div>
        {linhas[0] && !esconderPrevia && <p className="mt-[4vh] font-display font-extrabold text-white/55 whitespace-nowrap text-[clamp(1.1rem,2.2vw,2.4rem)]"><TextoComBacking texto={linhas[0].text} /></p>}
      </div>
    );
  }

  const slots: { k: number; papel: 'anterior' | 'atual' | 'proxima' | 'seguinte' }[] = [
    { k: idx - 1, papel: 'anterior' },
    { k: idx, papel: 'atual' },
    { k: idx + 1, papel: 'proxima' },
    { k: idx + 2, papel: 'seguinte' },
  ];

  return (
    // surpresa ainda escondida: as linhas ficam invisíveis (letra que começa cedo apareceria no 3, 2, 1)
    <div ref={caixaRef} className="flex flex-col items-center w-full px-4 md:px-10 font-display" style={esconderPrevia ? { visibility: 'hidden' } : undefined}>
      {slots.map(({ k, papel }) => {
        const l = k >= 0 ? linhas[k] : undefined;
        const mostrarPausa = pausa && papel === 'proxima';
        const base = 'inline-block max-w-none text-center whitespace-nowrap tracking-tight font-extrabold';
        const tam = papel === 'atual' ? TAMANHO.atual : papel === 'proxima' ? TAMANHO.proxima : TAMANHO.pequena;
        return (
          <div key={papel} className="w-full flex flex-col items-center">
            {mostrarPausa && (
              <div className="w-full flex flex-col items-center my-3">
                <span className="text-zinc-200 font-semibold tracking-[0.3em] uppercase mb-2 text-xs md:text-sm">Pausa instrumental</span>
                <div className="w-48 md:w-80 h-2.5 md:h-3 bg-white/15 rounded-full overflow-hidden">
                  <div ref={barraRef} className="h-full w-full bg-emerald-500 rounded-full origin-left" style={{ transform: 'scaleX(0)' }} />
                </div>
              </div>
            )}
            {!l ? (
              <p className={`${base} ${tam} invisible ${papel === 'atual' ? 'letra-faixa my-1' : ''}`}>.</p>
            ) : papel === 'atual' ? (
              <div className="letra-faixa my-1 max-w-full">
                <p data-linha="atual" className={`${base} ${tam} drop-shadow-[0_5px_0_rgba(40,8,80,0.55)]`}>
                  {l.words?.length ? (
                    marcarBacking(l.words.map(w => w.w)).map(({ texto, bv }, wi) => (
                      <React.Fragment key={`${k}-${wi}`}>
                        <span
                          ref={el => {
                            palavrasRef.current[wi] = el;
                          }}
                          className={bv ? 'palavra backing' : 'palavra'}
                        >
                          {texto}
                        </span>
                        {wi < l.words!.length - 1 ? ' ' : ''}
                      </React.Fragment>
                    ))
                  ) : (
                    <span className="text-emerald-500"><TextoComBacking texto={l.text} /></span>
                  )}
                </p>
              </div>
            ) : papel === 'proxima' ? (
              <p data-linha="proxima" className={`${base} ${tam} text-white/85 py-1 drop-shadow-[0_3px_0_rgba(40,8,80,0.5)]`}><TextoComBacking texto={l.text} /></p>
            ) : (
              <p data-linha="pequena" className={`${base} ${tam} text-white/45 py-0.5 ${papel === 'anterior' ? 'mb-2' : 'mt-1'}`}><TextoComBacking texto={l.text} /></p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Marca as palavras que estão entre parênteses (backing vocal) */
function marcarBacking(palavras: string[]): { texto: string; bv: boolean }[] {
  let dentro = false;
  return palavras.map(texto => {
    if (texto.includes('(')) dentro = true;
    const bv = dentro;
    if (texto.includes(')')) dentro = false;
    return { texto, bv };
  });
}

/** Texto com os trechos entre parênteses menores e em itálico */
function TextoComBacking({ texto }: { texto: string }) {
  const partes = texto.split(/(\([^)]*\)?)/).filter(Boolean);
  return (
    <>
      {partes.map((p, i) => (p.startsWith('(') ? <span key={i} className="backing">{p}</span> : <React.Fragment key={i}>{p}</React.Fragment>))}
    </>
  );
}
