"use client";
import React, { useState } from 'react';
import type { FilaItem } from '../types';
import { Trophy } from 'lucide-react';

interface HistoricoProps {
  historico: FilaItem[];
  onClear: () => void;
}

export default function Historico({ historico, onClear }: HistoricoProps) {
  const [showConfirm, setShowConfirm] = useState(false);

  if (historico.length === 0) return null;

  return (
    <div className="bg-[#121214] rounded-4xl md:rounded-[2.5rem] p-5 md:p-8 border border-zinc-800 shadow-xl relative">
      <div className="flex justify-between items-center border-b border-zinc-800 pb-3 md:pb-4 mb-4 md:mb-6">
        <h2 className="text-lg md:text-xl font-black text-white">Já Tocaram</h2>
        
        {/* Botão de Limpar Recentes */}
        <button
          onClick={() => setShowConfirm(true)}
          className="text-[10px] font-bold text-zinc-500 hover:text-red-400 bg-zinc-950 hover:bg-red-500/10 border border-zinc-800 hover:border-red-500/20 px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5"
          title="Limpar histórico de músicas reproduzidas"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
          Limpar
        </button>
      </div>

      <div className="flex flex-col gap-2.5 md:gap-3">
        {historico.slice(0, 10).map((item, i) => (
          <div key={i} className="flex gap-3 md:gap-4 items-center bg-zinc-900/50 p-2.5 md:p-3 rounded-xl md:rounded-2xl border border-zinc-800/50">
            {item.thumbnailUrl && (
              <img src={item.thumbnailUrl} className="w-10 h-10 md:w-12 md:h-12 object-cover rounded-lg grayscale opacity-60" />
            )}
            <div className="flex-1 min-w-0">
              <p className="font-bold text-xs md:text-sm text-zinc-400 truncate">{item.titulo}</p>
              {item.leaderboard && item.leaderboard.length > 0 && (
                <p className="text-[9px] md:text-[10px] text-amber-500 font-bold mt-1 flex items-center gap-1">
                  <Trophy className="w-3 h-3 shrink-0" /> {item.leaderboard[0].nome} ({item.leaderboard[0].score} pts{item.maxScore ? ` | ${Math.round((item.leaderboard[0].score / item.maxScore) * 100)}% de acerto` : ''})
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Modal de Confirmação de Limpeza do Histórico */}
      {showConfirm && (
        <div className="fixed inset-0 z-999 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm transition-opacity">
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl w-full max-w-sm p-6 shadow-2xl text-center">
            <svg className="w-12 h-12 text-amber-500 mb-3 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <h4 className="text-white font-black text-md mb-2">Limpar músicas recentes?</h4>
            <p className="text-xs text-zinc-400 mb-6 leading-relaxed">Isso removerá todas as estatísticas e pontuações das músicas já cantadas nesta sessão do histórico visual.</p>
            <div className="flex gap-3 w-full">
              <button
                onClick={() => setShowConfirm(false)}
                className="flex-1 bg-zinc-850 hover:bg-zinc-800 text-zinc-300 py-3 rounded-xl font-bold text-xs cursor-pointer transition-all"
              >
                Voltar
              </button>
              <button
                onClick={() => {
                  onClear();
                  setShowConfirm(false);
                }}
                className="flex-1 bg-red-600 hover:bg-red-500 text-white py-3 rounded-xl font-bold text-xs cursor-pointer transition-all"
              >
                Sim, Limpar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
