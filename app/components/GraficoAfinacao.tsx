"use client";
import React, { useEffect, useRef } from 'react';
import { GraficoAfinacao } from '@/lib/client/grafico';
import { canal, type PacoteAfinacao } from '@/lib/client/live';
import type { NotaAlvo } from '@/lib/shared/types';

interface Props {
  notas: NotaAlvo[];
  jogadores: { id: string; cor: string }[];
  /** posição da música (s) */
  getPos: () => number;
  tocando: boolean;
  /** TV: 30 fps e resolução 1x */
  leve?: boolean;
  tolerancia?: number;
  /** recebe a afinação dos celulares pelo canal ao vivo */
  ouvirServidor?: boolean;
  /** devolve o gráfico para quem quiser colocar pontos locais (mics do PC, o próprio celular) */
  onGrafico?: (g: GraficoAfinacao | null) => void;
  className?: string;
}

export default function GraficoAfinacaoView({
  notas,
  jogadores,
  getPos,
  tocando,
  leve = false,
  tolerancia = 1,
  ouvirServidor = false,
  onGrafico,
  className = '',
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const grafRef = useRef<GraficoAfinacao | null>(null);
  const getPosRef = useRef(getPos);
  useEffect(() => {
    getPosRef.current = getPos;
  }, [getPos]);

  useEffect(() => {
    if (!canvasRef.current) return;
    const g = new GraficoAfinacao(canvasRef.current, leve);
    grafRef.current = g;
    onGrafico?.(g);
    const ro = new ResizeObserver(() => g.redimensionar());
    ro.observe(canvasRef.current);
    return () => {
      ro.disconnect();
      g.destruir();
      grafRef.current = null;
      onGrafico?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leve]);

  useEffect(() => {
    grafRef.current?.setNotas(notas);
  }, [notas]);

  useEffect(() => {
    grafRef.current?.setTolerancia(tolerancia);
  }, [tolerancia]);

  const chaveJogadores = jogadores.map(j => j.id + j.cor).join('|');
  useEffect(() => {
    grafRef.current?.setJogadores(jogadores);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveJogadores]);

  useEffect(() => {
    const g = grafRef.current;
    if (!g) return;
    if (tocando) g.iniciar(() => getPosRef.current());
    else g.parar();
  }, [tocando]);

  useEffect(() => {
    if (!ouvirServidor) return;
    return canal.on('pitch', d => {
      const p = d as PacoteAfinacao;
      const g = grafRef.current;
      if (!g || !Array.isArray(p.f)) return;
      for (const [t, m] of p.f) g.add(p.p, t, m);
    });
  }, [ouvirServidor]);

  return <canvas ref={canvasRef} className={`block w-full h-full ${className}`} />;
}
