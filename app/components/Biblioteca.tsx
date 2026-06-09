"use client";
import React from 'react';
import type { BibliotecaItem, OrdemTipo, OrdemDirecao } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';

interface BibliotecaProps {
  items: BibliotecaItem[];
  query: string;
  ordemTipo: OrdemTipo;
  ordemDirecao: OrdemDirecao;
  onOrdemTipoChange: (tipo: OrdemTipo) => void;
  onToggleDirecao: () => void;
  filaActions: FilaActions;
}

export default function Biblioteca({
  items,
  query,
  ordemTipo,
  ordemDirecao,
  onOrdemTipoChange,
  onToggleDirecao,
  filaActions,
}: BibliotecaProps) {
  const handleAddToQueue = (item: BibliotecaItem) => {
    const nova = { ...item, id: Date.now().toString(), status: 'pronto' };
    filaActions.addToQueue(nova);
  };

  return (
    <section>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 md:mb-6 px-2 gap-3 md:gap-4 mt-1 md:mt-0">
        <h2 className="text-lg md:text-xl font-bold text-zinc-400">
          {query ? 'Resultados no PC' : 'Sua Biblioteca Local'}
        </h2>

        {!query && (
          <div className="flex items-center gap-1.5 md:gap-2 bg-zinc-950 p-1 md:p-1.5 rounded-lg md:rounded-xl border border-zinc-800">
            <span className="text-[9px] md:text-[10px] font-black text-zinc-600 uppercase tracking-widest px-1.5 md:px-2 hidden sm:block">
              Ordenar
            </span>
            <button
              onClick={() => onOrdemTipoChange('adicao')}
              className={`flex items-center gap-1.5 md:gap-2 px-2.5 md:px-3 py-1.5 md:py-2 rounded-lg text-[10px] md:text-xs font-bold transition-all cursor-pointer ${
                ordemTipo === 'adicao' ? 'bg-emerald-500/20 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
              }`}
            >
              Recentes
            </button>
            <button
              onClick={() => onOrdemTipoChange('alfabetica')}
              className={`flex items-center gap-1.5 md:gap-2 px-2.5 md:px-3 py-1.5 md:py-2 rounded-lg text-[10px] md:text-xs font-bold transition-all cursor-pointer ${
                ordemTipo === 'alfabetica' ? 'bg-emerald-500/20 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
              }`}
            >
              A-Z
            </button>
            <button
              onClick={onToggleDirecao}
              title={ordemDirecao === 'desc' ? 'Invertendo: mais antigos / Z-A primeiro' : 'Invertendo: mais recentes / A-Z primeiro'}
              className="p-1.5 md:p-2 rounded-lg text-zinc-500 hover:text-emerald-400 hover:bg-zinc-900 transition-all cursor-pointer"
            >
              <svg
                className={`w-3.5 h-3.5 md:w-4 md:h-4 transition-transform duration-300 ${ordemDirecao === 'asc' ? 'rotate-180' : ''}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2.5 md:gap-3">
        {items.map(item => (
          <div
            key={item.id}
            className="group flex items-center justify-between p-3 md:p-4 bg-[#121214] hover:bg-[#18181b] rounded-xl md:rounded-2xl transition-colors border border-zinc-800/50 hover:border-zinc-700 cursor-default"
          >
            <div className="flex items-center gap-3 md:gap-4 min-w-0 flex-1">
              {item.thumbnailUrl ? (
                <img src={item.thumbnailUrl} className="w-12 h-12 md:w-14 md:h-14 rounded-lg md:rounded-xl object-cover shadow-sm shrink-0" />
              ) : (
                <div className="w-12 h-12 md:w-14 md:h-14 bg-zinc-800 rounded-lg md:rounded-xl flex items-center justify-center shrink-0">🎵</div>
              )}
              <p className="font-bold text-sm md:text-base text-zinc-200 truncate">{item.titulo}</p>
            </div>
            <button
              onClick={() => handleAddToQueue(item)}
              className="opacity-100 md:opacity-0 group-hover:opacity-100 bg-zinc-800 text-white hover:bg-emerald-500 hover:text-black px-4 md:px-6 py-2.5 md:py-3 rounded-lg md:rounded-xl font-bold text-xs md:text-sm transition-all cursor-pointer shrink-0 ml-3"
            >
              + Fila
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
