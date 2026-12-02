"use client";
import React from 'react';
import { ListMusic, Music, Trophy } from 'lucide-react';

// ==========================================
// ABAS DO CELULAR (barra fixa embaixo; some a partir de tablet, onde tudo cabe lado a lado)
// ==========================================

export type AbaCelular = 'musicas' | 'fila' | 'ranking';

const ABAS: { v: AbaCelular; nome: string; Icone: typeof Music }[] = [
  { v: 'musicas', nome: 'Músicas', Icone: Music },
  { v: 'fila', nome: 'Fila', Icone: ListMusic },
  { v: 'ranking', nome: 'Ranking', Icone: Trophy },
];

export default function AbasCelular({ aba, onAba, naFila }: { aba: AbaCelular; onAba: (a: AbaCelular) => void; naFila: number }) {
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-[101] h-16 bg-zinc-950/95 backdrop-blur-md border-t border-zinc-800 flex pb-[env(safe-area-inset-bottom)]">
      {ABAS.map(({ v, nome, Icone }) => {
        const ativa = aba === v;
        return (
          <button
            key={v}
            onClick={() => onAba(v)}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer transition-colors ${ativa ? 'text-emerald-400' : 'text-zinc-500'}`}
            aria-current={ativa ? 'page' : undefined}
          >
            <span className="relative">
              <Icone className="w-5 h-5" />
              {v === 'fila' && naFila > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-emerald-500 text-zinc-950 text-[10px] leading-4 text-center">{naFila}</span>
              )}
            </span>
            {nome}
          </button>
        );
      })}
    </nav>
  );
}
