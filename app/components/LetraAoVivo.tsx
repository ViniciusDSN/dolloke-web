"use client";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LetraData, LetraLinha } from '@/lib/shared/types';
import { linhaAtiva } from '@/lib/shared/lyrics';

// ==========================================
// LETRA AO VIVO
// Linha atual muda pelo React (poucas vezes por minuto); o preenchimento da
// palavra é feito direto no elemento a cada quadro (30 fps), sem re-render.
// ==========================================

interface Props {
  letra: LetraData | null;
  getPos: () => number;
  tocando: boolean;
  isTV: boolean;
  duracao: number;
  carregando?: boolean;
}

const PAUSA_MIN = 6; // s sem cantar para mostrar a barra de pausa

export default function LetraAoVivo({ letra, getPos, tocando, isTV, duracao, carregando }: Props) {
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
  const idxRef = useRef(-1);
  const pausaRef = useRef(false);
  const palavrasRef = useRef<(HTMLSpanElement | null)[]>([]);
  const progRef = useRef<number[]>([]);
  const barraRef = useRef<HTMLDivElement>(null);
  const planoRef = useRef<HTMLDivElement>(null);
  const getPosRef = useRef(getPos);
  getPosRef.current = getPos;

  useEffect(() => {
    idxRef.current = -1;
    setIdx(-1);
  }, [linhas]);

  // laço de animação
  useEffect(() => {
    let raf = 0;
    let ultimo = 0;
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
      if (i !== idxRef.current) {
        idxRef.current = i;
        progRef.current = [];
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
          if (progRef.current[k] !== r && spans[k]) {
            progRef.current[k] = r;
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
      }
      if (emPausa !== pausaRef.current) {
        pausaRef.current = emPausa;
        setPausa(emPausa);
      }
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [linhas, letra?.textoPlano, duracao, tocando]);

  if (carregando) {
    return <p className="text-zinc-500 text-lg md:text-xl font-bold animate-pulse">Carregando a letra...</p>;
  }

  if (letra?.textoPlano) {
    return (
      <div ref={planoRef} className="w-full h-full overflow-y-hidden p-4 max-w-3xl">
        <p className="text-zinc-300 leading-relaxed whitespace-pre-wrap font-medium text-center tv-lyric-text py-[40vh]">
          {letra.textoPlano}
        </p>
      </div>
    );
  }

  if (!linhas.length) {
    return <p className="text-zinc-500 text-lg md:text-xl font-bold">Sem letra cadastrada</p>;
  }

  const base = `text-center py-1.5 w-full whitespace-normal break-words tracking-tight leading-tight font-black ${
    isTV ? 'tv-lyric-text' : 'text-xl md:text-2xl lg:text-3xl xl:text-4xl'
  }`;
  const visiveis: number[] = [];
  for (let k = Math.max(0, idx - 2); k <= Math.min(linhas.length - 1, idx + 3); k++) visiveis.push(k);
  if (idx < 0) for (let k = 0; k < Math.min(linhas.length, 4); k++) if (!visiveis.includes(k)) visiveis.push(k);

  return (
    <div className={`flex flex-col items-center w-full ${isTV ? 'px-8 xl:px-16 gap-3' : 'px-2 md:px-8 gap-4'}`}>
      {visiveis.map(k => {
        const l = linhas[k];
        const diff = k - idx;
        const ativa = diff === 0;
        const mostrarPausa = pausa && diff === 1;
        let cls = '';
        if (ativa) cls = 'opacity-100';
        else if (diff < 0) cls = `text-zinc-500 ${diff === -2 ? 'opacity-20' : 'opacity-50'}`;
        else cls = `text-zinc-400 ${diff >= 3 ? 'opacity-20' : diff === 2 ? 'opacity-40' : 'opacity-70'}`;
        return (
          <div key={k} className="w-full flex flex-col items-center">
            {mostrarPausa && (
              <div className="w-full flex flex-col items-center my-4 opacity-80">
                <span className={`text-zinc-500 font-black tracking-[0.3em] uppercase mb-2 ${isTV ? 'text-xs md:text-sm' : 'text-[10px]'}`}>
                  Pausa instrumental
                </span>
                <div className={`${isTV ? 'w-48 md:w-80 h-2 md:h-3' : 'w-40 md:w-60 h-2'} bg-zinc-800/80 rounded-full overflow-hidden`}>
                  <div ref={barraRef} className="h-full w-full bg-emerald-400 rounded-full origin-left" style={{ transform: 'scaleX(0)' }} />
                </div>
              </div>
            )}
            {ativa && l.words?.length ? (
              <p className={`${base} ${cls}`}>
                {l.words.map((w, wi) => (
                  <React.Fragment key={wi}>
                    <span
                      ref={el => {
                        palavrasRef.current[wi] = el;
                      }}
                      className="palavra"
                    >
                      {w.w}
                    </span>
                    {wi < l.words!.length - 1 ? ' ' : ''}
                  </React.Fragment>
                ))}
              </p>
            ) : (
              <p className={`${base} ${cls} ${ativa ? 'lyric-active drop-shadow-[0_0_14px_rgba(16,185,129,0.45)]' : ''}`}>{l.text}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
