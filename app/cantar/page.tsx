"use client";
import React, { useEffect, useState } from 'react';
import { useSSE } from '../hooks/useSSE';
import { useModo } from '../hooks/useModo';
import MicrofoneCelular from '../components/MicrofoneCelular';
import { useRouter } from 'next/navigation';
import type { MobilePlayer } from '../types';

export default function CantarPage() {
  const [globalState, hasLoaded] = useSSE();
  const [modo] = useModo();
  const router = useRouter();
  const [mobilePlayer, setMobilePlayer] = useState<MobilePlayer | null>(null);

  // Carrega o jogador registrado localmente
  useEffect(() => {
    const saved = localStorage.getItem('mobilePlayer');
    if (saved) {
      try {
        setMobilePlayer(JSON.parse(saved));
      } catch (e) {
        console.error("Erro ao carregar perfil do jogador local:", e);
      }
    }
  }, []);

  // Redireciona o usuário para a home caso a música não esteja tocando
  // ou se ele não estiver registrado como jogador na partida atual
  useEffect(() => {
    if (!hasLoaded) return; // Aguarda o primeiro carregamento do estado via SSE / Polling

    if (modo === 'celular') {
      const isSongActive = globalState.tocando && globalState.tocando.fase !== 'lobby';
      
      if (!isSongActive) {
        router.push('/');
        return;
      }

      if (mobilePlayer) {
        const isRegistered = globalState.jogadores?.some(j => j.id === mobilePlayer.id);
        if (!isRegistered) {
          router.push('/');
        }
      }
    }
  }, [hasLoaded, globalState.tocando, globalState.jogadores, mobilePlayer, modo, router]);

  // Enquanto carrega os dados ou verifica perfil, renderiza um esqueleto
  if (!hasLoaded || !globalState.tocando || !mobilePlayer) {
    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center p-6 text-center text-zinc-500 font-sans">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="font-bold text-sm">Carregando microfone...</p>
      </div>
    );
  }

  return (
    <MicrofoneCelular
      tocando={globalState.tocando}
      playerId={mobilePlayer.id}
      jogador={mobilePlayer}
      config={globalState.config}
    />
  );
}
