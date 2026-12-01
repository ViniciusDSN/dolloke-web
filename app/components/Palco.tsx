"use client";
import React from 'react';
import { Music2, User } from 'lucide-react';
import type { FilaItem, Jogador } from '../types';
import { CORES_JOGADORES } from '@/lib/shared/constants';

// ==========================================
// PEÇAS DO PALCO (tema festa colorida)
// Tudo em CSS simples: nada anima a cada quadro, para a TV fraca aguentar.
// ==========================================

/** Fundo: capa da música desfocada, tingida e escurecida, com bolinhas de festa */
export function FundoCapa({ capaUrl }: { capaUrl: string | null }) {
  return (
    <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none" aria-hidden>
      {capaUrl && (
        <img src={capaUrl} alt="" className="absolute inset-0 w-full h-full object-cover scale-125 blur-[70px] saturate-150" />
      )}
      <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(70,20,160,0.62),rgba(150,20,90,0.5)_55%,rgba(150,80,0,0.45))]" />
      <div className="absolute inset-0 bg-[rgba(12,4,28,0.5)]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_7%_86%,#ffe600_0_1.1vw,transparent_calc(1.1vw+1px)),radial-gradient(circle_at_94%_70%,#00e5ff_0_0.8vw,transparent_calc(0.8vw+1px)),radial-gradient(circle_at_72%_10%,#ffffff_0_0.45vw,transparent_calc(0.45vw+1px)),radial-gradient(circle_at_31%_18%,#ff3d8b_0_0.6vw,transparent_calc(0.6vw+1px))] opacity-90" />
    </div>
  );
}

export function Capa({ url, className = '' }: { url: string | null; className?: string }) {
  return url ? (
    <img src={url} alt="" className={`object-cover bg-zinc-900 ${className}`} />
  ) : (
    <div className={`bg-zinc-800 flex items-center justify-center text-zinc-400 ${className}`}>
      <Music2 className="w-1/3 h-1/3" />
    </div>
  );
}

/** Capa grande (inclinada, borda branca) + título e artista */
export function CabecalhoMusica({ titulo, artista, capaUrl, rotulo }: { titulo: string; artista?: string; capaUrl: string | null; rotulo?: string }) {
  return (
    <div className="flex items-center gap-[2vw] min-w-0">
      <Capa
        url={capaUrl}
        className="shrink-0 w-[clamp(96px,12vw,240px)] aspect-square rounded-[clamp(16px,1.4vw,28px)] -rotate-[4deg] border-[clamp(4px,0.35vw,7px)] border-white shadow-[0_14px_0_rgba(0,0,0,0.22)]"
      />
      <div className="min-w-0">
        {rotulo && <p className="text-[clamp(0.7rem,0.9vw,1rem)] font-semibold uppercase tracking-[0.25em] text-white/70 mb-1">{rotulo}</p>}
        <h1 className="font-display font-extrabold text-white text-[clamp(1.5rem,2.9vw,3.4rem)] leading-[1.05] line-clamp-2 drop-shadow-[0_3px_0_rgba(40,8,80,0.45)]">
          {titulo}
        </h1>
        {artista && (
          <span className="inline-block mt-2 bg-emerald-500 text-zinc-950 font-semibold rounded-full px-3 py-0.5 text-[clamp(0.8rem,1.05vw,1.25rem)] max-w-full truncate">
            {artista}
          </span>
        )}
      </div>
    </div>
  );
}

/** "A seguir": próximas músicas prontas */
export function FilaCard({ fila, max = 3, className = '' }: { fila: FilaItem[]; max?: number; className?: string }) {
  const prontos = fila.filter(i => i.status === 'pronto').slice(0, max);
  return (
    <div className={`bg-white/15 backdrop-blur-sm rounded-[clamp(18px,1.4vw,28px)] p-[clamp(12px,1.1vw,22px)] w-[clamp(220px,20vw,400px)] ${className}`}>
      <h4 className="font-semibold uppercase tracking-[0.25em] text-white text-[clamp(0.65rem,0.8vw,0.95rem)] mb-3">A seguir</h4>
      {prontos.length === 0 ? (
        <p className="text-white/70 text-[clamp(0.8rem,0.95vw,1.1rem)]">Fila vazia. Escolham a próxima!</p>
      ) : (
        <div className="flex flex-col gap-[clamp(8px,0.6vw,12px)]">
          {prontos.map(item => (
            <div key={item.id} className="flex items-center gap-3 min-w-0">
              <Capa url={item.capaUrl} className="shrink-0 w-[clamp(36px,2.7vw,54px)] aspect-square rounded-[clamp(8px,0.7vw,14px)]" />
              <div className="min-w-0">
                <p className="font-semibold text-white truncate text-[clamp(0.85rem,1vw,1.25rem)] leading-tight">{item.titulo}</p>
                {item.artista && <p className="text-white/75 truncate text-[clamp(0.7rem,0.8vw,1rem)]">{item.artista}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Cantores da rodada (sem pontuação: o placar é surpresa no pódio) */
export function Cantores({ jogadores, status }: { jogadores: Jogador[]; status?: string }) {
  if (!jogadores.length) return null;
  return (
    <div className="flex flex-col gap-[clamp(8px,0.8vw,16px)]">
      {jogadores.map((j, i) => {
        const cor = j.cor || CORES_JOGADORES[i % CORES_JOGADORES.length];
        return (
          <div key={j.id} className="flex items-center gap-3 bg-white/15 backdrop-blur-sm rounded-full pl-[clamp(4px,0.4vw,8px)] pr-[clamp(14px,1.3vw,26px)] py-[clamp(4px,0.4vw,8px)] w-fit max-w-[22vw]">
            <div className="shrink-0 w-[clamp(34px,3vw,60px)] aspect-square rounded-full overflow-hidden flex items-center justify-center" style={{ backgroundColor: cor }}>
              {j.fotoUrl ? (
                <img src={j.fotoUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <User className="w-1/2 h-1/2 text-zinc-950" />
              )}
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-white truncate text-[clamp(0.85rem,1.1vw,1.35rem)] leading-tight">{j.nome}</p>
              {status && <p className="text-white/70 text-[clamp(0.65rem,0.75vw,0.9rem)]">{status}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
