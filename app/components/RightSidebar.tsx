"use client";
import React from 'react';
import type { FilaItem } from '../types';

interface RightSidebarProps {
  fila: FilaItem[];
  tocando?: { titulo: string; capaUrl: string | null } | null;
  isPlaying?: boolean;
  isTV?: boolean;
}

export default function RightSidebar({ fila = [], tocando, isPlaying = false, isTV = false }: RightSidebarProps) {
  const prontos = fila.filter(i => i.status === 'pronto');

  return (
    <div className={`bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col h-full shrink-0 p-4 select-none animate-fade-in ${isTV ? 'w-56 2xl:w-60' : 'w-64'}`}>
      {/* Cabeçalho Geral da Sidebar */}
      <div className="border-b border-zinc-800/80 pb-3 mb-4 shrink-0">
        <h2 className="text-xs font-black text-emerald-400 tracking-wider">
          MÚSICAS A SEGUIR
        </h2>
      </div>      {/* Widget do Disco de Vinil da Música Atual */}
      {tocando && (
        <div className="mb-4 bg-zinc-900/40 border border-zinc-800/60 rounded-xl p-3 flex flex-col items-center shrink-0">
          <div className="border-b border-zinc-800/60 pb-1.5 mb-2.5 w-full text-center shrink-0">
            <h3 className="text-emerald-500 text-[9px] font-black uppercase tracking-[0.2em] animate-pulse">
              ATUAL
            </h3>
          </div>
          
          <div className="relative w-40 h-24 flex items-center justify-start overflow-hidden">
            {/* Capa (Sleeve/Caixa) */}
            <div className="relative w-24 h-24 rounded-xl overflow-hidden border border-zinc-800 shadow-xl z-10 bg-zinc-900/90 shrink-0">
              {tocando.capaUrl ? (
                <img src={tocando.capaUrl} className="w-full h-full object-cover" alt="Capa" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-650 bg-zinc-950 font-bold text-[10px]">NO COVER</div>
              )}
            </div>

            {/* Disco de Vinil Girando */}
            <div 
              className={`absolute left-12 w-24 h-24 rounded-full bg-zinc-950 border border-zinc-800/80 shadow-md flex items-center justify-center z-0 transition-transform duration-500 animate-vinyl ${!isPlaying ? 'animate-vinyl-paused' : ''}`}
            >
              {/* Ranhuras/Grooves do vinil */}
              <div className="absolute inset-2.5 rounded-full border border-zinc-800/20 opacity-30"></div>
              <div className="absolute inset-5.5 rounded-full border border-zinc-800/20 opacity-30"></div>
              <div className="absolute inset-8 rounded-full border border-zinc-800/20 opacity-30"></div>
              {/* Selo Central */}
              <div className="w-8 h-8 rounded-full bg-zinc-800 border border-zinc-950 overflow-hidden shrink-0 flex items-center justify-center">
                {tocando.capaUrl ? (
                  <img src={tocando.capaUrl} className="w-full h-full object-cover rounded-full" alt="Label" />
                ) : (
                  <div className="w-full h-full bg-zinc-900 rounded-full"></div>
                )}
              </div>
              {/* Furo central */}
              <div className="absolute w-1.5 h-1.5 rounded-full bg-black border border-zinc-900"></div>
            </div>
          </div>

          <div className="mt-2 text-center w-full px-1">
            <p className="text-[10px] font-black text-white truncate max-w-full leading-tight uppercase tracking-wide">
              {tocando.titulo}
            </p>
          </div>
        </div>
      )}

      {/* Fila de reprodução (Próximas) */}
      <div className="flex items-center justify-between mb-3 px-1 shrink-0">
        <h3 className="text-zinc-500 text-[9px] font-black uppercase tracking-[0.2em]">
          A SEGUIR
        </h3>
        {prontos.length > 0 && (
          <span className="text-[8px] font-black text-zinc-500 bg-zinc-900 border border-zinc-800/60 px-1.5 py-0.5 rounded-md">
            {prontos.length} {prontos.length === 1 ? 'MÚSICA' : 'MÚSICAS'}
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar pr-0.5 flex flex-col gap-2.5">
        {prontos.length === 0 && (
          <p className="text-zinc-650 text-xs italic text-center py-4">Nenhuma pronta.</p>
        )}
        {prontos.map((item, idx) => (
          <div 
            key={item.id} 
            className="flex gap-2 items-center p-1.5 bg-zinc-900/30 border border-zinc-900/80 rounded-xl hover:border-zinc-800 transition-all min-w-0"
          >
            <span className="text-zinc-600 font-black text-[9px] w-4 text-center shrink-0">{idx + 1}</span>
            {item.capaUrl ? (
              <img src={item.capaUrl} className="w-6 h-6 rounded-md object-cover shrink-0" alt="Capa" />
            ) : (
              <div className="w-6 h-6 rounded bg-zinc-800 flex items-center justify-center text-[8px] text-zinc-500 shrink-0">🎵</div>
            )}
            <p className="text-[9px] font-black text-zinc-300 truncate flex-1 leading-tight uppercase tracking-wider">{item.titulo}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
