"use client";
import React from 'react';
import type { Jogador, FilaItem, AppConfig } from '../types';
import { Trophy, User } from 'lucide-react';

interface LeftSidebarProps {
  jogadores: Jogador[];
  modo: string;
  onEncerrar: () => void;
  tocando?: FilaItem | null;
  isPlaying?: boolean;
  visualScores?: Record<string, number>;
  comboCounters?: Record<string, { count: number; key: number }>;
  maxScore?: number;
  isTV?: boolean;
  config?: AppConfig;
}

export default function LeftSidebar({
  jogadores = [],
  modo,
  onEncerrar,
  tocando,
  isPlaying = false,
  visualScores = {},
  comboCounters = {},
  maxScore = 0,
  isTV = false,
  config,
}: LeftSidebarProps) {
  const scoringEnabled = config?.scoringEnabled !== false;
  // Paleta de cores vibrantes
  const PALETA_CORES = [
    '#ff6b00', // Laranja Elétrico
    '#ff007f', // Magenta Neon
    '#39ff14', // Verde Limão
    '#00f0ff', // Ciano Glacial
    '#ffb800', // Amarelo Ouro
    '#b026ff', // Roxo Neon
  ];

  const getPlayerColor = (playerId: string, index: number) => {
    const player = jogadores.find(p => p.id === playerId);
    if (player?.color) return player.color;
    return PALETA_CORES[index % PALETA_CORES.length];
  };

  return (
    <div className={`bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col h-full shrink-0 p-4 select-none ${isTV ? 'w-56 2xl:w-60' : 'w-64'}`}>
      {/* Cabeçalho */}
      <div className="border-b border-zinc-800/80 pb-4 mb-4 shrink-0">
        <h2 className="text-sm font-black text-emerald-400 tracking-wider mb-2">
          DOLLOKE {modo.toUpperCase()}
        </h2>
        <button
          onClick={onEncerrar}
          className="w-full bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500 hover:text-white py-3 rounded-xl font-black transition-all cursor-pointer flex items-center justify-center gap-2 text-xs uppercase tracking-wider active:scale-95"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
          </svg>
          Encerrar Atual
        </button>
      </div>

      {/* Lista de Jogadores */}
      <div className="flex-1 overflow-y-auto custom-scrollbar pr-0.5">
        <div className="flex items-center justify-between mb-3 px-1">
          <h3 className="text-zinc-500 text-[9px] font-black uppercase tracking-[0.2em]">Jogadores</h3>
          {modo === 'pc' && jogadores.some(j => j.deviceId) && (
            <div className="text-[8px] font-black text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded-md glow-pulse">MICS ATIVOS</div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {(() => {
            const sortedJogadores = [...jogadores].sort((a, b) => {
              const scoreA = visualScores[a.id] !== undefined ? visualScores[a.id] : a.score;
              const scoreB = visualScores[b.id] !== undefined ? visualScores[b.id] : b.score;
              return scoreB - scoreA;
            });

            const getRankBadge = (rankIdx: number) => {
              if (rankIdx === 0) return <Trophy className="w-3 h-3 text-yellow-500 shrink-0" />;
              if (rankIdx === 1) return <Trophy className="w-3 h-3 text-zinc-400 shrink-0" />;
              if (rankIdx === 2) return <Trophy className="w-3 h-3 text-amber-600 shrink-0" />;
              return `#${rankIdx + 1}`;
            };

            return sortedJogadores.map((j, idx) => {
              const originalIndex = jogadores.findIndex(p => p.id === j.id);
              const playerColor = getPlayerColor(j.id, originalIndex);
              const score = visualScores[j.id] !== undefined ? visualScores[j.id] : j.score;
              const scorePct = maxScore > 0 ? (score / maxScore) * 100 : 0;
              const combo = comboCounters[j.id];

              return (
                <div 
                  key={j.id} 
                  className="bg-zinc-900/60 border border-zinc-800/80 p-3 rounded-xl flex flex-col gap-2 relative overflow-hidden transition-all duration-300"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="relative shrink-0 select-none">
                      <div 
                        className="w-10 h-10 rounded-full overflow-hidden border-2 bg-zinc-800"
                        style={{ borderColor: playerColor }}
                      >
                        {j.foto ? (
                          <img src={j.foto} className="w-full h-full object-cover" alt={j.nome} />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-500 bg-zinc-900">
                            <User className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      {/* Rank Badge overlapping the bottom right of the avatar */}
                      {scoringEnabled && (
                        <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-zinc-950 border border-zinc-800 flex items-center justify-center shadow-md">
                          <span className={`font-mono leading-none ${idx <= 2 ? 'text-xs' : 'text-[7px] text-zinc-400 font-black'}`}>
                            {getRankBadge(idx)}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-black text-[11px] truncate text-white leading-tight">{j.nome}</p>
                      {scoringEnabled && (
                        <div className="flex items-baseline gap-1 mt-0.5">
                          <p className="font-mono text-sm font-black leading-none score-counter" style={{ color: playerColor }}>
                            {score}
                          </p>
                          {maxScore > 0 && (
                            <p className="text-zinc-500 font-bold text-[9px]">/ {maxScore}</p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Barra de progresso individual por cantor */}
                  {scoringEnabled && (
                    <div className="w-full bg-zinc-950 h-1.5 rounded-full overflow-hidden shrink-0">
                      <div 
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${scorePct}%`, backgroundColor: playerColor }}
                      />
                    </div>
                  )}

                  {/* Pop de combo */}
                  {scoringEnabled && combo && (
                    <span 
                      key={combo.key} 
                      className="absolute right-2 top-0.5 font-black text-xs score-pop" 
                      style={{ color: playerColor }}
                    >
                      +{combo.count}
                    </span>
                  )}
                </div>
              );
            });
          })()}

          {jogadores.length === 0 && (
            <p className="text-zinc-650 text-xs italic text-center py-4">Aguardando cantores...</p>
          )}
        </div>
      </div>
    </div>
  );
}
