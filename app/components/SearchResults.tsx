"use client";
import React from 'react';
import type { YtResult, LrcResult } from '../types';
import { formatTime } from '../utils/audio';
import { Download, Gift, Loader2, PenLine, VolumeX } from 'lucide-react';

interface SearchResultsProps {
  isSearching: boolean;
  searchDone: boolean;
  ytResults: YtResult[];
  lrcResults: LrcResult[];
  selectedYt: YtResult | null;
  selectedLrc: LrcResult | null;
  onSelectYt: (yt: YtResult) => void;
  onSelectLrc: (lrc: LrcResult) => void;
  onShowManualModal: () => void;
  onProcessNoLyrics: () => void;
  onProcess: () => void;
  /** baixa e coloca na fila como música surpresa (só este aparelho vê o nome) */
  onProcessSurpresa: () => void;
}

export default function SearchResults({
  isSearching,
  searchDone,
  ytResults,
  lrcResults,
  selectedYt,
  selectedLrc,
  onSelectYt,
  onSelectLrc,
  onShowManualModal,
  onProcessNoLyrics,
  onProcess,
  onProcessSurpresa,
}: SearchResultsProps) {
  if (!isSearching && (!searchDone || ytResults.length === 0)) return null;

  return (
    <section className="bg-zinc-900/70 backdrop-blur-sm p-5 md:p-8 rounded-4xl md:rounded-[2.5rem] border border-zinc-800 mt-4 fade-scale shadow-2xl">
      <div className="flex items-center gap-3 mb-6 md:mb-8">
        <h2 className="text-xl md:text-2xl font-extrabold text-white">Resultados Online</h2>
        {isSearching && <Loader2 className="w-5 h-5 text-emerald-500 animate-spin" />}
      </div>

      {!isSearching && selectedYt && selectedLrc && (
        <div className="mb-6 flex flex-col sm:flex-row gap-2.5 md:gap-3">
          <button
            onClick={onProcess}
            className="flex-1 bg-white text-black py-4 md:py-5 rounded-xl md:rounded-2xl font-bold text-base md:text-xl hover:scale-[1.02] active:scale-95 transition-all shadow-xl cursor-pointer flex items-center justify-center gap-2"
          >
            <Download className="w-5 h-5" /> Baixar e Adicionar à Fila
          </button>
          <button
            onClick={onProcessSurpresa}
            title="Ninguém mais vê qual é até ela começar a tocar"
            className="sm:w-auto sm:px-6 bg-fuchsia-500/15 border border-fuchsia-400/60 text-fuchsia-200 py-3.5 md:py-5 rounded-xl md:rounded-2xl font-bold text-sm md:text-lg hover:bg-fuchsia-500/25 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <Gift className="w-5 h-5" /> Música surpresa
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
        {/* Coluna: Áudio */}
        <div>
          <h3 className="text-xs md:text-xs font-bold text-zinc-500 mb-3 md:mb-4 uppercase tracking-widest">
            1. Selecione o Áudio
          </h3>
          <div className="flex flex-col gap-2.5 md:gap-3 max-h-[350px] md:max-h-[400px] overflow-y-auto custom-scrollbar pr-2">
            {isSearching ? (
              <>
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="flex gap-3 md:gap-4 p-2.5 md:p-3 rounded-xl md:rounded-2xl border border-transparent bg-zinc-900/40 animate-pulse">
                    <div className="w-16 h-11 md:w-20 md:h-14 bg-zinc-800 rounded-lg md:rounded-xl shrink-0" />
                    <div className="flex-1 min-w-0 flex flex-col justify-center gap-2">
                      <div className="h-3 md:h-3.5 bg-zinc-850 rounded w-3/4" />
                      <div className="h-2.5 bg-zinc-850 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </>
            ) : (
              ytResults.map(yt => (
                <div
                  key={yt.id}
                  onClick={() => onSelectYt(yt)}
                  className={`flex gap-3 md:gap-4 p-2.5 md:p-3 rounded-xl md:rounded-2xl cursor-pointer transition-all border ${
                    selectedYt?.id === yt.id
                      ? 'bg-emerald-500/10 border-emerald-500'
                      : 'bg-zinc-900 border-transparent hover:border-zinc-700'
                  }`}
                >
                  <img src={yt.thumbnail} alt="" loading="lazy" className="w-16 h-11 md:w-20 md:h-14 object-cover rounded-lg md:rounded-xl shrink-0" />
                  <div className="flex-1 min-w-0 flex flex-col justify-center">
                    <p className="text-xs md:text-sm font-bold line-clamp-1 text-zinc-200">
                      {yt.audio && (
                        <span className="mr-1.5 align-middle text-[9px] md:text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                          Só áudio
                        </span>
                      )}
                      {yt.title}
                    </p>
                    <p className="text-[11px] md:text-xs text-zinc-500 mt-1 flex gap-1 min-w-0">
                      <span className="truncate">{yt.author}</span>
                      <span className="shrink-0">• <span className="font-mono text-zinc-400">{yt.durationText}</span></span>
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Coluna: Letra */}
        <div>
          <h3 className="text-xs md:text-xs font-bold text-zinc-500 mb-3 md:mb-4 uppercase tracking-widest">
            2. Selecione a Letra
          </h3>
          <div className="flex flex-col gap-2.5 md:gap-3 max-h-[350px] md:max-h-[400px] overflow-y-auto custom-scrollbar pr-2">
            {isSearching ? (
              <>
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="p-4 md:p-5 rounded-xl md:rounded-2xl border border-transparent bg-zinc-900/40 animate-pulse flex flex-col gap-2">
                    <div className="h-3 md:h-3.5 bg-zinc-850 rounded w-2/3" />
                    <div className="h-2.5 bg-zinc-850 rounded w-1/3" />
                  </div>
                ))}
              </>
            ) : (
              <>
                {lrcResults.map(lrc => (
                  <div
                    key={lrc.id}
                    onClick={() => onSelectLrc(lrc)}
                    className={`p-4 md:p-5 rounded-xl md:rounded-2xl cursor-pointer transition-all border ${
                      selectedLrc?.id === lrc.id
                        ? 'bg-emerald-500/10 border-emerald-500'
                        : 'bg-zinc-900 border-transparent hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <p className="text-xs md:text-sm font-bold truncate flex-1 text-zinc-200">{lrc.trackName}</p>
                      {lrc.syncedLyrics && (
                        <span className="text-[11px] md:text-[11px] font-bold bg-emerald-500 text-black px-2 py-0.5 md:py-1 rounded-md ml-2">
                          SYNC
                        </span>
                      )}
                    </div>
                    <p className="text-xs md:text-xs text-zinc-500 mt-1.5 md:mt-2 flex gap-1 min-w-0">
                      <span className="truncate">{lrc.artistName}</span>
                      <span className="shrink-0">• {formatTime(lrc.duration)}</span>
                    </p>
                  </div>
                ))}

                {selectedYt && (
                  <div className="mt-3 md:mt-4 flex flex-col gap-2.5 md:gap-3 pt-3 md:pt-4 border-t border-zinc-800">
                    <button
                      onClick={onShowManualModal}
                      className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 py-3 md:py-4 rounded-xl text-xs md:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
                    >
                      <PenLine className="w-4 h-4" /> Adicionar letra manualmente
                    </button>
                    <button
                      onClick={onProcessNoLyrics}
                      className="bg-zinc-900 hover:bg-zinc-800 text-zinc-500 py-3 md:py-4 rounded-xl text-xs md:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
                    >
                      <VolumeX className="w-4 h-4" /> Continuar sem letra
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
