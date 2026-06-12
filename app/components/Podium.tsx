"use client";
import React from 'react';
import type { Jogador } from '../types';
import { Trophy, User, Music } from 'lucide-react';

interface PodiumProps {
  jogadores: Jogador[];
  maxScore: number;
  isTV: boolean;
  leaderboard?: any[];
}

export default function Podium({ jogadores, maxScore, isTV, leaderboard = [] }: PodiumProps) {
  const sortedPlayers = [...jogadores].sort((a, b) => b.score - a.score);

  return (
    <div className={`w-full mx-auto flex flex-col items-center justify-center font-sans relative bg-zinc-950 rounded-[3rem] border border-zinc-800 shadow-2xl overflow-hidden ${isTV ? 'max-w-[98vw] h-[95vh] p-6' : 'max-w-[1600px] h-[85vh] p-8'}`}>
      <div className="absolute inset-0 opacity-20">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-amber-500 rounded-full blur-[120px]" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-emerald-500 rounded-full blur-[120px]" />
      </div>
      <h2 className="relative z-10 text-2xl md:text-3xl font-black text-zinc-500 uppercase tracking-[0.5em] mb-10 md:mb-12 fade-scale">Resultados da Música</h2>
      
      <div className="relative z-10 flex flex-col lg:flex-row items-center justify-center gap-10 lg:gap-20 w-full px-4">
        {/* Lado Esquerdo: Pódio da Partida Atual */}
        <div className="flex flex-col items-center">
          <div className="flex gap-6 md:gap-12 items-end mb-6">
            {sortedPlayers.slice(0, 3).map((j, idx) => {
              const percentage = maxScore > 0 ? Math.round((j.score / maxScore) * 100) : 0;
              const getRankIcon = (rankIdx: number) => {
                if (rankIdx === 0) return <Trophy className="w-10 h-10 md:w-12 md:h-12 text-yellow-500 shrink-0" />;
                if (rankIdx === 1) return <Trophy className="w-10 h-10 md:w-12 md:h-12 text-zinc-400 shrink-0" />;
                if (rankIdx === 2) return <Trophy className="w-10 h-10 md:w-12 md:h-12 text-amber-600 shrink-0" />;
                return null;
              };
              return (
                <div key={j.id} className={`flex flex-col items-center ${idx === 0 ? 'order-2 scale-110 md:scale-125 z-10' : idx === 1 ? 'order-1' : 'order-3'}`} style={{ animation: `slideInUp 0.7s ease-out ${idx === 0 ? '0.2s' : idx === 1 ? '0.5s' : '0.8s'} backwards` }}>
                  <div className="mb-3 flex justify-center">{getRankIcon(idx)}</div>
                  <div className={`rounded-full overflow-hidden border-[6px] bg-zinc-900 ${idx === 0 ? 'w-24 h-24 md:w-36 md:h-36 border-amber-400 shadow-[0_0_50px_rgba(251,191,36,0.25)]' : 'w-18 h-18 md:w-24 md:h-24'} ${idx === 1 ? 'border-zinc-300' : idx === 2 ? 'border-amber-700' : ''}`}>
                    {j.foto ? <img src={j.foto} className="w-full h-full object-cover" alt={j.nome} /> : <div className="w-full h-full flex items-center justify-center text-zinc-500 bg-zinc-950"><User className="w-8 h-8 md:w-12 md:h-12" /></div>}
                  </div>
                  <p className="mt-3 md:mt-5 font-bold text-white text-md md:text-xl truncate max-w-[150px] text-center leading-snug">{j.nome}</p>
                  <div className="flex items-baseline gap-1 mt-1">
                    <p className={`font-mono text-xl md:text-2xl font-black leading-none ${idx === 0 ? 'text-amber-400' : 'text-zinc-400'}`}>{j.score}</p>
                    <p className="text-zinc-650 font-bold text-[10px] md:text-xs">/ {maxScore}</p>
                  </div>
                  <p className="text-zinc-550 text-[10px] font-bold mt-0.5">{percentage}%</p>
                </div>
              );
            })}
            {sortedPlayers.length === 0 && (
              <p className="text-zinc-650 text-xl md:text-2xl font-bold italic py-8 flex items-center gap-2 justify-center">
                Ninguém cantou... silêncio total! <Music className="w-6 h-6 text-zinc-600 animate-pulse" />
              </p>
            )}
          </div>
        </div>

        {/* Lado Direito: Leaderboard Histórico */}
        {leaderboard && leaderboard.length > 0 && (
          <div className="w-full max-w-xs bg-zinc-900/40 border border-zinc-800/80 p-5 rounded-3xl backdrop-blur-md shrink-0 lg:self-stretch flex flex-col justify-center">
            <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest flex items-center justify-center gap-1.5 mb-4 text-center">
              <Trophy className="w-3.5 h-3.5" /> RECORDES HISTÓRICOS
            </span>
            <div className="flex flex-col gap-2.5">
              {leaderboard.slice(0, 5).map((entry, index) => {
                const getRankIcon = (idx: number) => {
                  if (idx === 0) return <Trophy className="w-3.5 h-3.5 text-yellow-500 shrink-0" />;
                  if (idx === 1) return <Trophy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
                  if (idx === 2) return <Trophy className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
                  return <span className="text-[10px] font-mono text-zinc-500">#{idx + 1}</span>;
                };
                return (
                  <div key={index} className="flex justify-between items-center px-3.5 py-2.5 bg-zinc-950/40 border border-zinc-850/30 rounded-2xl">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-5 flex justify-center shrink-0">
                        {getRankIcon(index)}
                      </div>
                      <span className="font-bold text-xs text-zinc-200 truncate">{entry.nome}</span>
                    </div>
                    <span className="font-mono text-[11px] font-black text-amber-400 shrink-0">{entry.score} pts</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
