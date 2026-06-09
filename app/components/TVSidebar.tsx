"use client";
import React from 'react';
import type { FilaItem, Modo } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';

interface TVSidebarProps {
  fila: FilaItem[];
  modo: Modo;
  filaActions: FilaActions;
}

export default function TVSidebar({ fila, modo, filaActions }: TVSidebarProps) {
  return (
    <div className="tv-sidebar bg-zinc-950 border-r border-zinc-800 flex flex-col h-full shrink-0">
      <div className="p-4 md:p-6 border-b border-zinc-800">
        <h2 className="text-lg md:text-xl font-black text-emerald-400 tracking-tighter mb-3 md:mb-4">
          DOLLOKE {modo.toUpperCase()}
        </h2>
        <button
          onClick={() => filaActions.finish()}
          className="w-full bg-red-500/10 text-red-500 border border-red-500/30 hover:bg-red-500 hover:text-white py-2.5 md:py-3 rounded-xl font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 text-sm"
        >
          <svg className="w-4 h-4 md:w-5 md:h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
          </svg>
          Encerrar Atual
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-3 md:p-4 flex flex-col gap-4 md:gap-6">
        <div>
          <h3 className="text-[10px] md:text-xs font-black text-zinc-500 uppercase tracking-widest mb-2 md:mb-3">
            Próximas na Fila
          </h3>
          {fila.filter(i => i.status === 'pronto').length === 0 && (
            <p className="text-zinc-600 text-xs md:text-sm">Nenhuma pronta.</p>
          )}
          {fila.map((item, idx) => (
            <div key={item.id} className="flex gap-2 md:gap-3 items-center mb-2 md:mb-3 opacity-70">
              <span className="text-zinc-600 font-bold text-[10px] md:text-xs w-3">{idx + 1}</span>
              {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-7 h-7 md:w-8 md:h-8 rounded object-cover" />}
              <p className="text-[10px] md:text-xs font-bold text-white truncate flex-1">{item.titulo}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
