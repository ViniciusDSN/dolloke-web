"use client";
import React from 'react';
import type { FilaItem, Jogador, Modo, AppConfig } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';
import { Trophy, User, Mic } from 'lucide-react';

interface LobbyScreenProps {
  tocando: FilaItem;
  jogadores: Jogador[];
  modo: Modo;
  filaActions: FilaActions;
  onAbrirRegistro: () => void;
  config?: AppConfig;
}

export default function LobbyScreen({ tocando, jogadores, modo, filaActions, onAbrirRegistro, config }: LobbyScreenProps) {
  const isTV = modo === 'tv';
  const scoringEnabled = config?.scoringEnabled !== false;

  return (
    <div className="text-center w-full max-w-4xl fade-scale">
      {tocando.thumbnailUrl && (
        <div className={`mx-auto rounded-2xl md:rounded-3xl overflow-hidden shadow-2xl border-2 border-zinc-800 ${isTV ? 'w-24 h-24 mb-4 md:mb-5' : 'w-32 h-32 md:w-40 md:h-40 mb-6 md:mb-8'}`}>
          <img src={tocando.thumbnailUrl} className="w-full h-full object-cover" />
        </div>
      )}

      <h1 className={`text-zinc-500 font-black uppercase tracking-[0.3em] md:tracking-[0.5em] text-base md:text-xl ${isTV ? 'mb-1.5' : 'mb-3 md:mb-4'}`}>
        Lobby de Entrada
      </h1>
      <h2 className={`font-black text-white drop-shadow-2xl ${isTV ? 'text-2xl md:text-4xl mb-4' : 'text-3xl md:text-5xl mb-6'}`}>
        {tocando.titulo}
      </h2>

      {scoringEnabled && tocando.leaderboard && tocando.leaderboard.length > 0 && (
        <div className={`max-w-xs mx-auto bg-zinc-900/40 border border-zinc-800/80 p-3 rounded-2xl backdrop-blur-md ${isTV ? 'mb-4' : 'mb-8'}`}>
          <span className="text-[9px] font-black text-amber-500 uppercase tracking-widest flex items-center justify-center gap-1.5 mb-2 text-center">
            <Trophy className="w-3 h-3 shrink-0" /> RECORDES DA MÚSICA
          </span>
          <div className="flex flex-col gap-1.5">
            {tocando.leaderboard.slice(0, 3).map((entry, index) => {
              const getRankIcon = (idx: number) => {
                if (idx === 0) return <Trophy className="w-3.5 h-3.5 text-yellow-500 shrink-0" />;
                if (idx === 1) return <Trophy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
                if (idx === 2) return <Trophy className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
                return <span className="text-[10px] font-mono text-zinc-500">#{idx + 1}</span>;
              };
              return (
                <div key={index} className="flex justify-between items-center px-2 py-1 bg-zinc-950/40 rounded-lg border border-zinc-850/30">
                  <div className="flex items-center gap-1.5">
                    {getRankIcon(index)}
                    <span className="font-bold text-xs text-zinc-200">{entry.nome}</span>
                  </div>
                  <span className="font-mono text-[11px] font-black text-amber-400">{entry.score} pts</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className={`flex flex-wrap justify-center ${isTV ? 'gap-4 md:gap-6 mb-4 md:mb-6 min-h-[80px]' : 'gap-6 md:gap-8 mb-8 md:mb-12 min-h-[120px] md:min-h-[150px]'}`}>
        {jogadores.map(j => (
          <div key={j.id} className="flex flex-col items-center slide-up">
            <div className={`rounded-full bg-linear-to-tr from-emerald-400 to-indigo-500 p-0.5 md:p-1 ${isTV ? 'w-12 h-12 md:w-16 md:h-16' : 'w-16 h-16 md:w-24 md:h-24'}`}>
              <div className="w-full h-full bg-zinc-900 rounded-full flex items-center justify-center overflow-hidden text-zinc-500">
                {j.foto ? <img src={j.foto} className="w-full h-full object-cover" /> : <User className="w-6 h-6 md:w-10 md:h-10" />}
              </div>
            </div>
            <p className={`font-black text-emerald-400 ${isTV ? 'mt-1.5 text-xs md:text-sm' : 'mt-2 md:mt-3 text-sm md:text-base'}`}>{j.nome}</p>
            {j.deviceId && (
              <span className="text-[8px] md:text-[9px] bg-zinc-800 px-2 py-0.5 mt-1 rounded text-zinc-400 uppercase tracking-widest">
                Mic Físico
              </span>
            )}
          </div>
        ))}
        {jogadores.length === 0 && (
          <p className="text-zinc-650 text-base md:text-xl font-bold italic animate-pulse">Aguardando cantores...</p>
        )}
      </div>

      {modo === 'pc' && (
        <div className="flex flex-col items-center gap-4 mt-6 md:mt-8">
          <div className="flex flex-col sm:flex-row gap-3 md:gap-4 justify-center w-full">
            <button
              onClick={() => filaActions.cancel()}
              className="bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500 hover:text-white px-6 md:px-10 py-4 md:py-5 rounded-full font-bold text-base md:text-xl transition-all cursor-pointer shadow-lg active:scale-95 flex items-center justify-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
              Cancelar Música
            </button>
            <button
              onClick={onAbrirRegistro}
              className="bg-zinc-800 text-white border border-zinc-700 px-6 md:px-10 py-4 md:py-5 rounded-full font-bold text-base md:text-xl hover:bg-zinc-700 transition-colors shadow-lg cursor-pointer"
            >
              + Adicionar Cantor Local
            </button>
            {jogadores.length > 0 && (
              <button
                onClick={() => filaActions.startSong()}
                className="bg-emerald-500 text-black px-10 md:px-16 py-4 md:py-5 rounded-full font-black text-base md:text-xl hover:scale-105 transition-all shadow-[0_10px_40px_rgba(16,185,129,0.3)] cursor-pointer flex items-center justify-center gap-2"
              >
                COMEÇAR O SHOW <Mic className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}

      {modo === 'tv' && (
        <div className="flex flex-col items-center gap-3 mt-4">
          <p className="text-zinc-500 font-bold text-sm md:text-base animate-pulse">
            Pressione &quot;Começar o Show&quot; no seu celular...
          </p>
          <button
            onClick={() => filaActions.cancel()}
            className="bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500 hover:text-white px-5 md:px-8 py-3 md:py-3.5 rounded-full font-bold text-sm md:text-base transition-all cursor-pointer shadow-lg active:scale-95 flex items-center justify-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Cancelar Música
          </button>
        </div>
      )}
    </div>
  );
}
