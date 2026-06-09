"use client";
import React from 'react';
import type { FilaItem } from '../types';

interface HistoricoProps {
  historico: FilaItem[];
}

export default function Historico({ historico }: HistoricoProps) {
  if (historico.length === 0) return null;

  return (
    <div className="bg-[#121214] rounded-4xl md:rounded-[2.5rem] p-5 md:p-8 border border-zinc-800 shadow-xl">
      <h2 className="text-lg md:text-xl font-black border-b border-zinc-800 pb-3 md:pb-4 mb-4 md:mb-6 text-white">Já Tocaram</h2>
      <div className="flex flex-col gap-2.5 md:gap-3">
        {historico.slice(0, 10).map((item, i) => (
          <div key={i} className="flex gap-3 md:gap-4 items-center bg-zinc-900/50 p-2.5 md:p-3 rounded-xl md:rounded-2xl border border-zinc-800/50">
            {item.thumbnailUrl && (
              <img src={item.thumbnailUrl} className="w-10 h-10 md:w-12 md:h-12 object-cover rounded-lg grayscale opacity-60" />
            )}
            <div className="flex-1 min-w-0">
              <p className="font-bold text-xs md:text-sm text-zinc-400 truncate">{item.titulo}</p>
              {item.leaderboard && item.leaderboard.length > 0 && (
                <p className="text-[9px] md:text-[10px] text-amber-500 font-bold mt-1">
                  🏆 {item.leaderboard[0].nome} ({item.leaderboard[0].score} pts)
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
