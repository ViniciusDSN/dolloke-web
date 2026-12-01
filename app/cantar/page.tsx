"use client";
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLive } from '@/lib/client/live';
import MicrofoneCelular from '../components/MicrofoneCelular';
import type { MobilePlayer } from '../types';

// ==========================================
// TELA DO CANTOR NO CELULAR (durante a música e no resultado)
// ==========================================
export default function CantarPage() {
  const { state } = useLive();
  const router = useRouter();
  // undefined = ainda lendo o perfil do aparelho
  const [jogador, setJogador] = useState<MobilePlayer | null | undefined>(undefined);

  useEffect(() => {
    try {
      const s = localStorage.getItem('mobilePlayer');
      // localStorage só existe no navegador: lido depois da hidratação
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setJogador(s ? (JSON.parse(s) as MobilePlayer) : null);
    } catch {
      setJogador(null);
    }
  }, []);

  const tocando = state?.tocando ?? null;
  const noServidor = jogador ? state?.jogadores.find(j => j.id === jogador.id) : undefined;
  const valido = !!(tocando && tocando.fase !== 'lobby' && jogador && noServidor);

  // sem música, ainda no lobby ou fora da partida: volta para a tela principal
  useEffect(() => {
    if (!state || jogador === undefined) return;
    if (!valido) router.replace('/');
  }, [state, jogador, valido, router]);

  if (!state || !valido || !tocando || !jogador) {
    return (
      <div className="min-h-screen bg-transparent flex flex-col items-center justify-center p-6 text-center text-zinc-500 font-sans">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="font-bold text-sm">Carregando...</p>
      </div>
    );
  }

  return <MicrofoneCelular key={tocando.filaId} tocando={tocando} jogador={jogador} noServidor={noServidor} config={state.config} />;
}
