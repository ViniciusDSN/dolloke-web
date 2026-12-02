"use client";
import React, { useEffect, useState } from 'react';
import { AlertCircle, Info, X } from 'lucide-react';
import { ouvirAvisos, type Aviso } from '@/lib/client/aviso';

const DURACAO_MS = 4500;

/** Pilha de avisos no topo da tela; cada um some sozinho (ou ao tocar no X). */
export default function Avisos() {
  const [avisos, setAvisos] = useState<Aviso[]>([]);

  useEffect(
    () =>
      ouvirAvisos(a => {
        // o mesmo texto repetido não empilha
        setAvisos(l => [...l.filter(x => x.texto !== a.texto), a].slice(-3));
        setTimeout(() => setAvisos(l => l.filter(x => x.id !== a.id)), DURACAO_MS);
      }),
    [],
  );

  if (!avisos.length) return null;
  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[1000] flex flex-col gap-2 w-[min(92vw,420px)] pointer-events-none">
      {avisos.map(a => (
        <div
          key={a.id}
          role="status"
          className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-md text-sm font-semibold animate-[entraDireita_0.25s_ease-out] ${
            a.tipo === 'erro' ? 'bg-red-950/90 border-red-500/40 text-red-100' : 'bg-zinc-900/95 border-zinc-700 text-zinc-100'
          }`}
        >
          {a.tipo === 'erro' ? <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" /> : <Info className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400" />}
          <span className="flex-1">{a.texto}</span>
          <button onClick={() => setAvisos(l => l.filter(x => x.id !== a.id))} className="shrink-0 text-white/60 hover:text-white cursor-pointer" aria-label="Fechar aviso">
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
