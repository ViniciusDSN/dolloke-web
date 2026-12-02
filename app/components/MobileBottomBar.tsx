"use client";
import React from 'react';
import type { FilaItem, JobInfo, LiveState, Modo, MobilePlayer } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';
import { Mic } from 'lucide-react';
import { useDoisToques } from '../hooks/useDoisToques';

interface MobileBottomBarProps {
  state: LiveState | null;
  modo: Modo;
  mobilePlayer: MobilePlayer | null;
  filaActions: FilaActions;
  onAbrirRegistro: () => void;
  onEditarPerfil: (player: MobilePlayer | null) => void;
  onAbrirLobby: () => void;
  canOpenLobby: boolean;
  /** processamentos (para dizer por que o lobby ainda não abre) */
  jobs?: JobInfo[];
}

/** por que não dá para abrir o lobby ainda (nenhuma música pronta na fila) */
function motivoSemLobby(fila: FilaItem[], jobs: JobInfo[]): string {
  if (!fila.length) return 'Fila vazia: escolha uma música';
  const prep = fila.find(i => i.status === 'processando');
  if (prep) {
    const job = jobs.find(j => j.id === prep.jobId);
    const p = job?.status === 'rodando' ? ` · ${Math.round(job.progresso)}%` : '';
    return `Preparando ${prep.titulo}${p}`;
  }
  const espera = fila.find(i => i.status === 'aguardando');
  if (espera) return `${espera.titulo} na fila para preparar`;
  return 'Erro ao preparar a música (veja a fila)';
}

export default function MobileBottomBar({
  state,
  modo,
  mobilePlayer,
  filaActions,
  onAbrirRegistro,
  onEditarPerfil,
  onAbrirLobby,
  canOpenLobby,
  jobs = [],
}: MobileBottomBarProps) {
  const cancelar = useDoisToques(() => filaActions.cancel());
  if (modo !== 'celular' || !state) return null;

  const tocando = state.tocando;
  const isLobby = tocando?.fase === 'lobby';
  const isInLobby = !!mobilePlayer && state.jogadores.some(j => j.id === mobilePlayer.id);

  return (
    <div className="fixed bottom-16 md:bottom-0 left-0 right-0 p-4 md:p-6 z-100 bg-linear-to-t from-zinc-950 via-zinc-950/90 to-transparent pt-10 md:pt-12 pointer-events-none">
      <div className="pointer-events-auto max-w-md mx-auto w-full">
        {!tocando ? (
          <button
            onClick={onAbrirLobby}
            disabled={!canOpenLobby}
            className={`w-full py-5 md:py-6 rounded-2xl md:rounded-3xl font-bold text-lg md:text-xl transition-all cursor-pointer flex items-center justify-center gap-2 ${
              canOpenLobby
                ? 'bg-emerald-500 text-black shadow-[0_10px_40px_rgba(255,230,0,0.35)] hover:scale-105'
                : 'bg-zinc-800 text-zinc-500 border border-zinc-700 cursor-not-allowed'
            }`}
          >
            {canOpenLobby ? (
              <>
                ABRIR LOBBY <Mic className="w-5 h-5" />
              </>
            ) : (
              <span className="text-sm md:text-base font-semibold truncate px-4">{motivoSemLobby(state.fila, jobs)}</span>
            )}
          </button>
        ) : isLobby ? (
          <div className="flex flex-col gap-2">
            {!mobilePlayer ? (
              <button
                onClick={onAbrirRegistro}
                className="w-full py-6 md:py-7 rounded-2xl md:rounded-3xl font-bold text-xl md:text-2xl bg-indigo-500 text-white shadow-[0_0_32px_rgba(99,102,241,0.75)] hover:scale-105 transition-all cursor-pointer flex items-center justify-center gap-2 animate-pulse"
              >
                CANTAR JUNTO <Mic className="w-6 h-6" />
              </button>
            ) : isInLobby ? (
              <button
                onClick={() => filaActions.startSong()}
                className="w-full py-5 md:py-6 rounded-2xl md:rounded-3xl font-bold text-lg md:text-xl bg-emerald-500 text-black shadow-[0_10px_40px_rgba(255,230,0,0.3)] hover:scale-105 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                COMEÇAR O SHOW <Mic className="w-5 h-5" />
              </button>
            ) : (
              <button
                onClick={() => filaActions.joinLobby(mobilePlayer)}
                className="w-full py-6 md:py-7 rounded-2xl md:rounded-3xl font-bold text-xl md:text-2xl bg-indigo-500 text-white hover:scale-105 shadow-[0_0_32px_rgba(99,102,241,0.75)] transition-all cursor-pointer animate-pulse"
              >
                CANTAR JUNTO
              </button>
            )}
            {mobilePlayer && (
              <button
                onClick={() => onEditarPerfil(mobilePlayer)}
                className="w-full py-3 rounded-2xl font-bold text-xs bg-zinc-800 text-zinc-200 border border-zinc-700 hover:bg-zinc-700 transition-all cursor-pointer active:scale-95 uppercase tracking-wider"
              >
                Alterar Perfil
              </button>
            )}
            <button
              onClick={cancelar.tocar}
              className={`w-full py-3.5 rounded-2xl font-bold text-xs border transition-all cursor-pointer active:scale-95 uppercase tracking-wider mt-1 ${
                cancelar.armado ? 'bg-red-500 text-white border-red-500' : 'bg-red-500/10 text-red-500 border-red-500/20'
              }`}
            >
              {cancelar.armado ? 'Toque de novo para cancelar' : 'Cancelar Música'}
            </button>
          </div>
        ) : isInLobby ? (
          <div className="bg-zinc-900 p-5 rounded-2xl text-center text-zinc-400 font-bold border border-zinc-800 flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Entrando na arena...
          </div>
        ) : (
          <div className="bg-zinc-900 p-5 md:p-6 rounded-2xl md:rounded-3xl text-center text-zinc-400 font-bold border border-zinc-800 shadow-xl">
            Partida em andamento... aguarde a próxima!
          </div>
        )}
      </div>
    </div>
  );
}
