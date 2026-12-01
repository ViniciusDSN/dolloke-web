"use client";
import React from 'react';
import type { FilaItem } from '../types';
import { api } from '../utils/api';
import type { FilaActions } from '../hooks/useFilaActions';

interface FilaMusicas_Props {
  fila: FilaItem[];
  filaActions: FilaActions;
}

export default function FilaMusicas({ fila, filaActions }: FilaMusicas_Props) {
  const handleRetry = async (item: FilaItem) => {
    try {
      await api.limparErro.clear(item.titulo);
    } catch { /* silêncio */ }
    filaActions.updateData(item.id, { status: 'Na Fila de Download' });
  };

  return (
    <div className="bg-[#121214] rounded-4xl md:rounded-[2.5rem] p-5 md:p-8 border border-zinc-800 shadow-xl">
      <h2 className="text-xl md:text-2xl font-black border-b border-zinc-800 pb-4 md:pb-6 mb-4 md:mb-6 text-white flex items-center gap-3">
        Fila de Músicas
        {fila.length > 0 && (
          <span className="text-xs font-bold bg-zinc-800 text-zinc-400 px-2.5 py-1 rounded-full">{fila.length}</span>
        )}
        {fila.length >= 2 && (
          <button
            onClick={() => filaActions.shuffleQueue()}
            className="ml-auto text-[10px] font-black uppercase tracking-wider text-zinc-400 bg-zinc-800 hover:bg-zinc-700 hover:text-white px-3 py-1.5 rounded-xl transition-all cursor-pointer active:scale-95 flex items-center gap-1.5"
            title="Embaralhar fila"
          >
            🔀 Embaralhar
          </button>
        )}
      </h2>

      {fila.length === 0 && (
        <p className="text-zinc-600 text-center py-8 md:py-10 font-bold">Fila vazia.</p>
      )}

      <div className="flex flex-col gap-3 md:gap-4">
        {fila.map((item, index) => {
          const isError = item.status?.startsWith('Erro');
          const isProcessing = item.status === 'Baixando...' || item.status === 'Processando Áudio...';

          return (
            <div
              key={item.id}
              className={`p-3 md:p-4 rounded-xl md:rounded-2xl border transition-all ${
                isError
                  ? 'bg-red-950/20 border-red-900/50'
                  : isProcessing
                    ? 'bg-amber-950/10 border-amber-900/30'
                    : 'bg-zinc-900 border-zinc-800'
              }`}
            >
              <div className="flex gap-3 md:gap-4 items-center">
                <span className="text-zinc-600 font-black text-lg md:text-xl w-5 md:w-6 text-center">{index + 1}</span>
                {item.thumbnailUrl && (
                  <img src={item.thumbnailUrl} className="w-12 h-12 md:w-14 md:h-14 object-cover rounded-lg md:rounded-xl shadow-sm" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm truncate text-zinc-200">{item.titulo}</p>
                  <div className="flex items-center gap-2 mt-1.5 md:mt-2">
                    <StatusIndicator status={item.status} isError={isError} isProcessing={isProcessing} />
                    <p
                      className={`text-[9px] md:text-[10px] font-black uppercase tracking-widest ${
                        isError ? 'text-red-400' : item.status === 'pronto' ? 'text-emerald-500' : 'text-amber-500'
                      }`}
                    >
                      {isError ? 'ERRO NO PROCESSAMENTO' : item.status}
                    </p>
                  </div>
                </div>
              </div>

              {isError && (
                <div className="mt-3 mx-1">
                  <p className="text-[10px] md:text-xs text-red-300/80 bg-red-950/40 p-3 rounded-lg border border-red-900/30 leading-relaxed wrap-break-word">
                    {item.status.replace('Erro: ', '')}
                  </p>
                </div>
              )}

              <div className="flex justify-between items-center mt-3 md:mt-4 pt-3 md:pt-4 border-t border-zinc-800/50">
                <div className="flex gap-1.5 md:gap-2">
                  {isError ? (
                    <button
                      onClick={() => handleRetry(item)}
                      className="text-amber-400 bg-amber-500/10 hover:bg-amber-500 hover:text-black px-4 md:px-5 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer font-bold text-xs flex items-center gap-1.5"
                    >
                      ↻ Tentar Novamente
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => filaActions.moveInQueue(index, -1)}
                        className="text-zinc-400 hover:text-white bg-zinc-800 px-3 md:px-4 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer text-sm"
                      >
                        ↑
                      </button>
                      <button
                        onClick={() => filaActions.moveInQueue(index, 1)}
                        className="text-zinc-400 hover:text-white bg-zinc-800 px-3 md:px-4 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer text-sm"
                      >
                        ↓
                      </button>
                    </>
                  )}
                </div>
                <button
                  onClick={() => filaActions.removeFromQueue(item.id)}
                  className="text-red-400 bg-red-500/10 hover:bg-red-500 hover:text-white px-4 md:px-5 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer font-bold text-xs"
                >
                  Remover
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Indicador visual de status (bolinha colorida) */
function StatusIndicator({ status, isError, isProcessing }: { status: string; isError: boolean; isProcessing: boolean }) {
  if (isError) return <div className="w-2 h-2 rounded-full bg-red-500" />;
  if (isProcessing) return <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />;
  if (status === 'pronto') return null;
  if (status !== 'Na Fila de Download') return <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />;
  return null;
}
