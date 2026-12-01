"use client";
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
}

const PAUSA_MIN = 6; // s sem cantar para mostrar a barra de pausa

const TAMANHO = {
  atual: 'text-[clamp(1.9rem,4vw,4.4rem)] leading-[1.12]',
  proxima: 'text-[clamp(1.4rem,2.9vw,3.2rem)] leading-tight',
  pequena: 'text-[clamp(1.05rem,2vw,2.3rem)] leading-tight',
};

export default function LetraAoVivo({ letra, getPos, duracao, carregando }: Props) {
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
  const palavrasRef = useRef<(HTMLSpanElement | null)[]>([]);
  const barraRef = useRef<HTMLDivElement>(null);
  const planoRef = useRef<HTMLDivElement>(null);
  const getPosRef = useRef(getPos);

  useEffect(() => {
    getPosRef.current = getPos;
  }, [getPos]);

  // laço de animação
  useEffect(() => {
    let raf = 0;
    let ultimo = 0;
    let idxAtual = -2;
    let pausaAtual = false;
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
      }
      if (emPausa !== pausaAtual) {
        pausaAtual = emPausa;
        setPausa(emPausa);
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
      <div ref={planoRef} className="w-full h-full overflow-y-hidden p-4 max-w-3xl">
        <p className="text-zinc-100 leading-relaxed whitespace-pre-wrap font-medium text-center tv-lyric-text py-[40vh]">
          {letra.textoPlano}
        </p>
      </div>
    );
  }

  if (!linhas.length) {
    return <p className="text-zinc-300 text-xl md:text-2xl font-semibold">Sem letra cadastrada</p>;
  }

  const slots: { k: number; papel: 'anterior' | 'atual' | 'proxima' | 'seguinte' }[] = [
    { k: idx - 1, papel: 'anterior' },
    { k: idx, papel: 'atual' },
    { k: idx + 1, papel: 'proxima' },
    { k: idx + 2, papel: 'seguinte' },
  ];

  return (
    <div className="flex flex-col items-center w-full px-4 md:px-10 font-display">
      {slots.map(({ k, papel }) => {
        const l = k >= 0 ? linhas[k] : undefined;
        const mostrarPausa = pausa && papel === 'proxima';
        const base = 'w-full text-center whitespace-normal break-words tracking-tight font-extrabold';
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
              <p className={`${base} ${papel === 'atual' ? TAMANHO.atual : papel === 'proxima' ? TAMANHO.proxima : TAMANHO.pequena} invisible`}>.</p>
            ) : papel === 'atual' ? (
              <p className={`${base} ${TAMANHO.atual} py-1 drop-shadow-[0_5px_0_rgba(40,8,80,0.55)]`}>
                {l.words?.length ? (
                  l.words.map((w, wi) => (
                    <React.Fragment key={`${k}-${wi}`}>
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
                  ))
                ) : (
                  <span className="text-emerald-500">{l.text}</span>
                )}
              </p>
            ) : papel === 'proxima' ? (
              <p className={`${base} ${TAMANHO.proxima} text-white/85 py-1 drop-shadow-[0_3px_0_rgba(40,8,80,0.5)]`}>{l.text}</p>
            ) : (
              <p className={`${base} ${TAMANHO.pequena} text-white/45 py-0.5 ${papel === 'anterior' ? 'mb-2' : 'mt-1'}`}>{l.text}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
