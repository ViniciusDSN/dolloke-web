"use client";
import React, { useState } from 'react';
import type { Modo, AppConfig } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';
import { TvMinimal, Mic, Smartphone, Settings, ChevronDown } from 'lucide-react';
import ConfigModal from './ConfigModal';

interface HeaderProps {
  modo: Modo;
  onModoChange: (modo: Modo) => void;
  config?: AppConfig;
  filaActions?: FilaActions;
  /** servidor conectado (canal ao vivo) */
  conectado?: boolean;
}

const MODOS = [
  { key: 'tv' as Modo, label: 'TV', icon: TvMinimal, ativo: 'bg-indigo-500/20 border-indigo-500 text-indigo-400' },
  { key: 'pc' as Modo, label: 'PC', icon: Mic, ativo: 'bg-emerald-500/20 border-emerald-500 text-emerald-400' },
  { key: 'celular' as Modo, label: 'Celular', icon: Smartphone, ativo: 'bg-amber-500/20 border-amber-500 text-amber-400' },
] as const;

export default function Header({ modo, onModoChange, config, filaActions, conectado = true }: HeaderProps) {
  const [abrirConfig, setAbrirConfig] = useState(false);
  const [trocarModo, setTrocarModo] = useState(false);
  const scoringEnabled = config?.scoringEnabled !== false;

  return (
    <div className="bg-zinc-900/70 backdrop-blur-sm p-3 md:p-4 rounded-2xl md:rounded-3xl border border-zinc-800 shadow-lg flex flex-col lg:flex-row justify-between items-center gap-4">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl md:text-3xl font-extrabold text-emerald-500 tracking-tight">DOLLOKE</h1>
        {!conectado && (
          <span className="text-[11px] font-bold uppercase tracking-widest text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-1 rounded-md animate-pulse">
            Reconectando...
          </span>
        )}
      </div>
      <div className="flex flex-row flex-wrap justify-center items-center gap-2 md:gap-4">
        {filaActions && config && (
          <button
            onClick={() => setAbrirConfig(true)}
            className={`flex items-center gap-2 px-3 py-2.5 md:py-3 rounded-xl border h-11 md:h-12 text-xs md:text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
              scoringEnabled ? 'bg-emerald-950/20 border-emerald-900/40 text-emerald-400' : 'bg-zinc-950 border-zinc-800 text-zinc-500'
            }`}
            title="Configurações"
          >
            <Settings className="w-4 h-4" />
            {scoringEnabled ? `Pontuação: ${config.dificuldade === 'facil' ? 'fácil' : config.dificuldade === 'dificil' ? 'difícil' : 'normal'}` : 'Pontuação desligada'}
          </button>
        )}

        {/* no celular a troca de modo fica escondida: um toque sem querer viraria a tela de TV */}
        {modo === 'celular' && !trocarModo ? (
          <button
            onClick={() => setTrocarModo(true)}
            className="flex items-center gap-1.5 px-3 h-11 rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-500 text-xs font-bold cursor-pointer"
            title="Trocar o modo deste aparelho"
          >
            <Smartphone className="w-3.5 h-3.5" /> Celular <ChevronDown className="w-3.5 h-3.5" />
          </button>
        ) : (
        <div className="flex gap-1.5 md:gap-2 bg-zinc-950 p-1.5 md:p-2 rounded-xl md:rounded-2xl border border-zinc-800">
          {MODOS.map(({ key, label, icon: Icon, ativo }) => (
            <button
              key={key}
              onClick={() => {
                onModoChange(key);
                setTrocarModo(false);
              }}
              className={`px-3 md:px-4 py-2.5 md:py-3 rounded-lg md:rounded-xl font-bold text-xs md:text-sm transition-all flex items-center gap-1.5 md:gap-2 cursor-pointer border ${
                modo === key ? ativo : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" />
              {label}
            </button>
          ))}
        </div>
        )}
      </div>

      {abrirConfig && config && filaActions && <ConfigModal config={config} filaActions={filaActions} onClose={() => setAbrirConfig(false)} />}
    </div>
  );
}
