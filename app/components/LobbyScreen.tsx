"use client";
import React from 'react';
import type { FilaItem, Jogador, Modo } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';

interface LobbyScreenProps {
  tocando: FilaItem;
  jogadores: Jogador[];
  modo: Modo;
  filaActions: FilaActions;
  onAbrirRegistro: () => void;
}

export default function LobbyScreen({ tocando, jogadores, modo, filaActions, onAbrirRegistro }: LobbyScreenProps) {
  return (
    <div className="text-center w-full max-w-4xl fade-scale">
      {tocando.thumbnailUrl && (
        <div className="w-32 h-32 md:w-40 md:h-40 mx-auto mb-6 md:mb-8 rounded-2xl md:rounded-3xl overflow-hidden shadow-2xl border-2 border-zinc-800">
          <img src={tocando.thumbnailUrl} className="w-full h-full object-cover" />
        </div>
      )}

      <h1 className="text-zinc-500 font-black uppercase tracking-[0.3em] md:tracking-[0.5em] mb-3 md:mb-4 text-base md:text-xl">
        Lobby de Entrada
      </h1>
      <h2 className="text-3xl md:text-5xl font-black text-white mb-8 md:mb-12 drop-shadow-2xl">
        {tocando.titulo}
      </h2>

      <div className="flex flex-wrap gap-6 md:gap-8 justify-center mb-8 md:mb-12 min-h-[120px] md:min-h-[150px]">
        {jogadores.map(j => (
          <div key={j.id} className="flex flex-col items-center slide-up">
            <div className="w-16 h-16 md:w-24 md:h-24 rounded-full bg-linear-to-tr from-emerald-400 to-indigo-500 p-0.5 md:p-1">
              <div className="w-full h-full bg-zinc-900 rounded-full flex items-center justify-center text-2xl md:text-3xl overflow-hidden">
                {j.foto ? <img src={j.foto} className="w-full h-full object-cover" /> : '👤'}
              </div>
            </div>
            <p className="mt-2 md:mt-3 font-black text-emerald-400 text-sm md:text-base">{j.nome}</p>
            {j.deviceId && (
              <span className="text-[8px] md:text-[9px] bg-zinc-800 px-2 py-0.5 mt-1 rounded text-zinc-400 uppercase tracking-widest">
                Mic Físico
              </span>
            )}
          </div>
        ))}
        {jogadores.length === 0 && (
          <p className="text-zinc-600 text-xl md:text-2xl font-bold italic animate-pulse">Aguardando cantores...</p>
        )}
      </div>

      {modo === 'pc' && (
        <div className="flex flex-col sm:flex-row gap-3 md:gap-4 justify-center mt-6 md:mt-8">
          <button
            onClick={onAbrirRegistro}
            className="bg-zinc-800 text-white border border-zinc-700 px-6 md:px-10 py-4 md:py-5 rounded-full font-bold text-base md:text-xl hover:bg-zinc-700 transition-colors shadow-lg cursor-pointer"
          >
            + Adicionar Cantor Local
          </button>
          {jogadores.length > 0 && (
            <button
              onClick={() => filaActions.startSong()}
              className="bg-emerald-500 text-black px-10 md:px-16 py-4 md:py-5 rounded-full font-black text-base md:text-xl hover:scale-105 transition-all shadow-[0_10px_40px_rgba(16,185,129,0.3)] cursor-pointer"
            >
              COMEÇAR O SHOW 🎤
            </button>
          )}
        </div>
      )}

      {modo === 'tv' && (
        <p className="text-zinc-500 font-bold text-base md:text-xl animate-pulse mt-6 md:mt-8">
          Pressione &quot;Começar o Show&quot; no seu celular...
        </p>
      )}
    </div>
  );
}
