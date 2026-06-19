"use client";
import React from 'react';
import type { Modo, AppConfig } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';
import { TvMinimal, Mic, Smartphone } from 'lucide-react';

interface HeaderProps {
  modo: Modo;
  onModoChange: (modo: Modo) => void;
  config?: AppConfig;
  filaActions?: FilaActions;
}

const MODOS = [
  { key: 'tv' as Modo, label: 'TV', icon: TvMinimal, color: 'indigo', rgb: '99,102,241' },
  { key: 'pc' as Modo, label: 'PC', icon: Mic, color: 'emerald', rgb: '52,211,153' },
  { key: 'celular' as Modo, label: 'Celular', icon: Smartphone, color: 'amber', rgb: '245,158,11' },
] as const;

export default function Header({ modo, onModoChange, config, filaActions }: HeaderProps) {
  const scoringEnabled = config?.scoringEnabled !== false;
  return (
    <div className="bg-[#121214] p-3 md:p-4 rounded-2xl md:rounded-3xl border border-zinc-800 shadow-lg flex flex-col lg:flex-row justify-between items-center gap-4">
      <h1 className="text-2xl md:text-3xl font-black text-white tracking-tighter">DOLLOKE</h1>
      <div className="flex flex-col sm:flex-row items-center gap-3 md:gap-4">
        {/* Habilitar Pontuação (BETA) Toggle Checkbox */}
        {modo !== 'celular' && filaActions && (
          <div className={`flex items-center gap-2 px-3 py-2.5 md:py-3 rounded-xl border h-11 md:h-12 transition-all duration-300 hover:bg-zinc-900/60 ${scoringEnabled ? 'bg-emerald-950/20 border-emerald-900/40 shadow-[inset_0_0_8px_rgba(16,185,129,0.05)]' : 'bg-zinc-950 border-zinc-800'}`}>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <div className="relative flex items-center justify-center shrink-0">
                <input 
                  type="checkbox" 
                  checked={scoringEnabled} 
                  onChange={e => filaActions.setConfig({ scoringEnabled: e.target.checked })} 
                  className="sr-only" 
                />
                {/* Checkbox visual customizado */}
                <div className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all duration-300 ${scoringEnabled ? 'bg-emerald-500 border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.5)] scale-105' : 'bg-zinc-900 border-zinc-700 hover:border-zinc-500'}`}>
                  <svg className={`w-3 h-3 text-black transition-all duration-300 ${scoringEnabled ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              </div>
              <span className={`text-[10px] md:text-xs font-black uppercase tracking-wider transition-colors duration-300 ${scoringEnabled ? 'text-emerald-400' : 'text-zinc-500'}`}>Habilitar Pontuação (BETA)</span>
            </label>
          </div>
        )}

        <div className="flex gap-1.5 md:gap-2 bg-zinc-950 p-1.5 md:p-2 rounded-xl md:rounded-2xl border border-zinc-800">
          {MODOS.map(({ key, label, icon: Icon, color, rgb }) => (
            <button
              key={key}
              onClick={() => onModoChange(key)}
              className={`px-3 md:px-4 py-2.5 md:py-3 rounded-lg md:rounded-xl font-black text-xs md:text-sm transition-all flex items-center gap-1.5 md:gap-2 cursor-pointer ${
                modo === key
                  ? `bg-${color}-500/20 border border-${color}-500 text-${color}-400 shadow-[0_0_15px_rgba(${rgb},0.4)]`
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" />
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
