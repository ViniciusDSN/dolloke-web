"use client";
import React from 'react';
import type { Modo } from '../types';
import { TvMinimal, Mic, Smartphone } from 'lucide-react';

interface HeaderProps {
  modo: Modo;
  onModoChange: (modo: Modo) => void;
}

const MODOS = [
  { key: 'tv' as Modo, label: 'TV', icon: TvMinimal, color: 'indigo', rgb: '99,102,241' },
  { key: 'pc' as Modo, label: 'PC', icon: Mic, color: 'emerald', rgb: '52,211,153' },
  { key: 'celular' as Modo, label: 'Celular', icon: Smartphone, color: 'amber', rgb: '245,158,11' },
] as const;

export default function Header({ modo, onModoChange }: HeaderProps) {
  return (
    <div className="bg-[#121214] p-3 md:p-4 rounded-2xl md:rounded-3xl border border-zinc-800 shadow-lg flex flex-col sm:flex-row justify-between items-center gap-3 md:gap-4">
      <h1 className="text-2xl md:text-3xl font-black text-white tracking-tighter">DOLLOKE</h1>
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
  );
}
