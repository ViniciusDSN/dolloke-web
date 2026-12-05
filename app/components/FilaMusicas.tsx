"use client";
import React from 'react';
import { ArrowDown, ArrowUp, Gift, Music, RotateCcw, Shuffle } from 'lucide-react';
import type { FilaItem, JobInfo } from '../types';
import { api } from '@/lib/client/api';
import type { FilaActions } from '../hooks/useFilaActions';

interface FilaMusicasProps {
  fila: FilaItem[];
  jobs: JobInfo[];
  filaActions: FilaActions;
}

const ROTULO: Record<string, string> = {
  aguardando: 'Na fila para processar',
  processando: 'Processando',
  pronto: 'Pronta',
  erro: 'Erro no processamento',
};

export default function FilaMusicas({ fila, jobs, filaActions }: FilaMusicasProps) {
  const jobPorId = new Map(jobs.map(j => [j.id, j]));

  return (
    <div className="bg-zinc-900/70 backdrop-blur-sm rounded-4xl md:rounded-[2.5rem] p-5 md:p-8 border border-zinc-800 shadow-xl">
      <h2 className="text-xl md:text-2xl font-extrabold border-b border-zinc-800 pb-4 md:pb-6 mb-4 md:mb-6 text-white flex items-center gap-3">
        Fila de Músicas
        {fila.length > 0 && <span className="text-xs font-bold bg-zinc-800 text-zinc-400 px-2.5 py-1 rounded-full">{fila.length}</span>}
        {fila.length >= 2 && (
          <button
            onClick={() => filaActions.shuffleQueue()}
            className="ml-auto text-xs font-bold uppercase tracking-wider text-zinc-400 bg-zinc-800 hover:bg-zinc-700 hover:text-white px-3 py-1.5 rounded-xl transition-all cursor-pointer active:scale-95 flex items-center gap-1.5"
            title="Embaralhar fila"
          >
            <Shuffle className="w-3.5 h-3.5" /> Embaralhar
          </button>
        )}
      </h2>

      {fila.length === 0 && <p className="text-zinc-600 text-center py-8 md:py-10 font-bold">Fila vazia.</p>}

      <div className="flex flex-col gap-3 md:gap-4">
        {fila.map((item, index) => {
          const job = item.jobId ? jobPorId.get(item.jobId) : undefined;
          const isError = item.status === 'erro';
          const emAndamento = item.status === 'aguardando' || item.status === 'processando';
          // progresso do processamento vem de 0 a 100
          const progresso = job && job.status === 'rodando' ? Math.max(0, Math.min(100, Math.round(job.progresso))) : null;
          const rotulo =
            emAndamento && job
              ? job.status === 'fila'
                ? 'Esperando a vez'
                : job.etapa || ROTULO.processando
              : ROTULO[item.status] ?? item.status;

          return (
            <div
              key={item.id}
              className={`p-3 md:p-4 rounded-xl md:rounded-2xl border transition-all ${
                isError ? 'bg-red-950/20 border-red-900/50' : emAndamento ? 'bg-amber-950/10 border-amber-900/30' : 'bg-zinc-900 border-zinc-800'
              }`}
            >
              <div className="flex gap-3 md:gap-4 items-center">
                <span className="text-zinc-600 font-bold text-lg md:text-xl w-5 md:w-6 text-center">{index + 1}</span>
                {item.surpresa === 'oculta' ? (
                  <div className="w-12 h-12 md:w-14 md:h-14 rounded-lg md:rounded-xl bg-gradient-to-br from-fuchsia-500 to-indigo-700 flex items-center justify-center text-white font-display font-extrabold text-2xl">?</div>
                ) : item.capaUrl ? (
                  <img src={item.capaUrl} className="w-12 h-12 md:w-14 md:h-14 object-cover rounded-lg md:rounded-xl shadow-sm" alt="" />
                ) : (
                  <div className="w-12 h-12 md:w-14 md:h-14 rounded-lg md:rounded-xl bg-zinc-800 flex items-center justify-center text-zinc-500"><Music className="w-5 h-5" /></div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm truncate text-zinc-200">{item.titulo}</p>
                  {item.artista && <p className="text-xs text-zinc-500 font-bold truncate">{item.artista}</p>}
                  {item.surpresa === 'minha' && (
                    <p className="text-[11px] text-fuchsia-300 font-bold flex items-center gap-1 mt-0.5">
                      <Gift className="w-3 h-3" /> Surpresa · só você vê
                    </p>
                  )}
                  <div className="flex items-center gap-2 mt-1.5">
                    {isError ? (
                      <div className="w-2 h-2 rounded-full bg-red-500" />
                    ) : emAndamento ? (
                      <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                    ) : null}
                    <p
                      className={`text-[11px] md:text-xs font-bold uppercase tracking-widest truncate ${
                        isError ? 'text-red-400' : item.status === 'pronto' ? 'text-emerald-500' : 'text-amber-500'
                      }`}
                    >
                      {rotulo}
                      {progresso !== null && ` · ${progresso}%`}
                    </p>
                  </div>
                  {progresso !== null && (
                    <div className="mt-1.5 h-1 w-full bg-zinc-800 rounded-full overflow-hidden">
                      <div className="h-full bg-amber-500 rounded-full transition-[width] duration-500" style={{ width: `${progresso}%` }} />
                    </div>
                  )}
                </div>
              </div>

              {isError && (item.erro || job?.erro) && (
                <p className="mt-3 mx-1 text-xs md:text-xs text-red-300/80 bg-red-950/40 p-3 rounded-lg border border-red-900/30 leading-relaxed break-words">
                  {item.erro || job?.erro}
                </p>
              )}

              <div className="flex justify-between items-center mt-3 md:mt-4 pt-3 md:pt-4 border-t border-zinc-800/50">
                <div className="flex gap-1.5 md:gap-2">
                  {isError && item.jobId ? (
                    <button
                      onClick={() => api.jobs.repetir(item.jobId!)}
                      className="text-amber-400 bg-amber-500/10 hover:bg-amber-500 hover:text-black px-4 md:px-5 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer font-bold text-xs flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Tentar de novo
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => filaActions.moveInQueue(index, -1)}
                        className="text-zinc-400 hover:text-white bg-zinc-800 px-3 md:px-4 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer text-sm"
                        title="Subir"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => filaActions.moveInQueue(index, 1)}
                        className="text-zinc-400 hover:text-white bg-zinc-800 px-3 md:px-4 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer text-sm"
                        title="Descer"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
                <button
                  onClick={() => {
                    if (emAndamento && item.jobId) api.jobs.cancelar(item.jobId);
                    filaActions.removeFromQueue(item.id);
                  }}
                  className="text-red-400 bg-red-500/10 hover:bg-red-500 hover:text-white px-4 md:px-5 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer font-bold text-xs"
                >
                  {emAndamento ? 'Cancelar' : 'Remover'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
