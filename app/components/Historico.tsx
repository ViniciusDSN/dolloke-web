"use client";
import React, { useCallback, useEffect, useState } from 'react';
import type { HistoricoItem } from '../types';
import { api } from '@/lib/client/api';
import { canal } from '@/lib/client/live';
import { Trophy } from 'lucide-react';

const pts = (n: number) => Math.round(n).toLocaleString('pt-BR');

function quando(ms: number): string {
  const d = new Date(ms);
  const hoje = new Date();
  const mesmoDia = d.toDateString() === hoje.toDateString();
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return mesmoDia ? hora : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hora}`;
}

/** Músicas já cantadas (vem do servidor; atualiza quando uma música termina) */
export default function Historico() {
  const [itens, setItens] = useState<HistoricoItem[]>([]);
  const [showConfirm, setShowConfirm] = useState(false);

  const carregar = useCallback(() => {
    api.historico
      .listar(15)
      .then(l => Array.isArray(l) && setItens(l))
      .catch(() => {});
  }, []);

  useEffect(() => {
    carregar();
    return canal.on('history', carregar);
  }, [carregar]);

  if (itens.length === 0) return null;

  return (
    <div className="bg-zinc-900/70 backdrop-blur-sm rounded-4xl md:rounded-[2.5rem] p-5 md:p-8 border border-zinc-800 shadow-xl relative">
      <div className="flex justify-between items-center border-b border-zinc-800 pb-3 md:pb-4 mb-4 md:mb-6">
        <h2 className="text-lg md:text-xl font-extrabold text-white">Já Tocaram</h2>
        <button
          onClick={() => setShowConfirm(true)}
          className="text-xs font-bold text-zinc-500 hover:text-red-400 bg-zinc-950 hover:bg-red-500/10 border border-zinc-800 hover:border-red-500/20 px-3 py-1.5 rounded-lg transition-all cursor-pointer"
          title="Limpar histórico"
        >
          Limpar
        </button>
      </div>

      <div className="flex flex-col gap-2.5 md:gap-3">
        {itens.map(item => {
          const melhor = [...item.jogadores].sort((a, b) => b.score - a.score)[0];
          return (
            <div key={item.id} className="flex gap-3 md:gap-4 items-center bg-zinc-900/50 p-2.5 md:p-3 rounded-xl md:rounded-2xl border border-zinc-800/50">
              {item.capaUrl ? (
                <img src={item.capaUrl} className="w-10 h-10 md:w-12 md:h-12 object-cover rounded-lg grayscale opacity-60" alt="" loading="lazy" />
              ) : (
                <div className="w-10 h-10 md:w-12 md:h-12 rounded-lg bg-zinc-800" />
              )}
              <div className="flex-1 min-w-0">
                <p className="font-bold text-xs md:text-sm text-zinc-400 truncate">{item.titulo}</p>
                {melhor && melhor.score > 0 ? (
                  <p className="text-[11px] md:text-xs text-amber-500 font-bold mt-1 flex items-center gap-1 truncate">
                    <Trophy className="w-3 h-3 shrink-0" /> {melhor.nome} ·{' '}
                    {melhor.v === 2 ? `${pts(melhor.score)} pts${melhor.pct != null ? ` · ${melhor.pct}%` : ''}` : `${melhor.score} (antigo)`}
                  </p>
                ) : (
                  item.jogadores.length > 0 && (
                    <p className="text-[11px] md:text-xs text-zinc-600 font-bold mt-1 truncate">{item.jogadores.map(j => j.nome).join(', ')}</p>
                  )
                )}
              </div>
              <span className="text-[11px] font-mono text-zinc-600 shrink-0">{quando(item.data)}</span>
            </div>
          );
        })}
      </div>

      {showConfirm && (
        <div className="fixed inset-0 z-999 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl w-full max-w-sm p-6 shadow-2xl text-center">
            <h4 className="text-white font-bold text-md mb-2">Limpar o histórico?</h4>
            <p className="text-xs text-zinc-400 mb-6 leading-relaxed">Some a lista de músicas já cantadas. Os recordes de cada música continuam.</p>
            <div className="flex gap-3 w-full">
              <button onClick={() => setShowConfirm(false)} className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 py-3 rounded-xl font-bold text-xs cursor-pointer">
                Voltar
              </button>
              <button
                onClick={async () => {
                  await api.historico.limpar().catch(() => {});
                  setShowConfirm(false);
                  carregar();
                }}
                className="flex-1 bg-red-600 hover:bg-red-500 text-white py-3 rounded-xl font-bold text-xs cursor-pointer"
              >
                Sim, limpar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
