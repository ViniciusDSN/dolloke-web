"use client";
import React from 'react';
import type { GlobalState, Modo, MobilePlayer } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';
import MicrofoneCelular from './MicrofoneCelular';

interface MobileBottomBarProps {
  globalState: GlobalState;
  modo: Modo;
  mobilePlayer: MobilePlayer | null;
  filaActions: FilaActions;
  onAbrirRegistro: () => void;
}

export default function MobileBottomBar({
  globalState,
  modo,
  mobilePlayer,
  filaActions,
  onAbrirRegistro,
}: MobileBottomBarProps) {
  if (!globalState.tocando || modo !== 'celular') return null;

  const isLobby = globalState.tocando.fase === 'lobby';
  const isInLobby = globalState.jogadores?.find(j => j.id === mobilePlayer?.id);

  return (
    <div className="fixed bottom-0 left-0 right-0 p-4 md:p-6 z-100 bg-linear-to-t from-black via-[#09090b] to-transparent pt-10 md:pt-12 pointer-events-none">
      <div className="pointer-events-auto max-w-md mx-auto w-full">
        {isLobby ? (
          !mobilePlayer ? (
            <button
              onClick={onAbrirRegistro}
              className="w-full bg-emerald-500 text-black py-5 md:py-6 rounded-2xl md:rounded-3xl font-black text-lg md:text-xl shadow-[0_10px_40px_rgba(16,185,129,0.3)] hover:scale-105 transition-all cursor-pointer"
            >
              ENTRAR NO LOBBY 🎤
            </button>
          ) : isInLobby ? (
            <button
              onClick={() => filaActions.startSong()}
              className="w-full py-5 md:py-6 rounded-2xl md:rounded-3xl font-black text-lg md:text-xl bg-emerald-500 text-black shadow-[0_10px_40px_rgba(16,185,129,0.3)] hover:scale-105 transition-all cursor-pointer"
            >
              COMEÇAR O SHOW 🎤
            </button>
          ) : (
            <button
              onClick={() => filaActions.joinLobby(mobilePlayer)}
              className="w-full py-5 md:py-6 rounded-2xl md:rounded-3xl font-black text-lg md:text-xl bg-indigo-600 text-white hover:scale-105 shadow-[0_10px_40px_rgba(79,70,229,0.3)] transition-all cursor-pointer"
            >
              CONFIRMAR PRESENÇA
            </button>
          )
        ) : isInLobby ? (
          <MicrofoneCelular
            tocando={globalState.tocando}
            playerId={mobilePlayer!.id}
            jogador={mobilePlayer}
            config={globalState.config}
          />
        ) : (
          <div className="bg-zinc-900 p-5 md:p-6 rounded-2xl md:rounded-3xl text-center text-zinc-400 font-bold border border-zinc-800 shadow-xl">
            Partida em andamento... aguarde a próxima!
          </div>
        )}
      </div>
    </div>
  );
}
