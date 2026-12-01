"use client";
import React from 'react';
import type { Tocando, Jogador, Modo, AppConfig, MobilePlayer } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';
import { Trophy, User, Mic, X } from 'lucide-react';

interface LobbyScreenProps {
  tocando: Tocando;
  jogadores: Jogador[];
  modo: Modo;
  filaActions: FilaActions;
  onAbrirRegistro: () => void;
  config?: AppConfig;
  /** cantores salvos neste PC (entram com um clique) */
  cantoresLocais?: MobilePlayer[];
  onEditarLocal?: (p: MobilePlayer) => void;
}

const pts = (n: number) => Math.round(n).toLocaleString('pt-BR');

function iconeRank(idx: number) {
  if (idx === 0) return <Trophy className="w-3.5 h-3.5 text-yellow-500 shrink-0" />;
  if (idx === 1) return <Trophy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
  if (idx === 2) return <Trophy className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
  return <span className="text-[10px] font-mono text-zinc-500">#{idx + 1}</span>;
}

export default function LobbyScreen({
  tocando,
  jogadores,
  modo,
  filaActions,
  onAbrirRegistro,
  config,
  cantoresLocais = [],
  onEditarLocal,
}: LobbyScreenProps) {
  const isTV = modo === 'tv';
  const scoringEnabled = config?.scoringEnabled !== false;
  const host = modo === 'tv' || modo === 'pc' ? modo : undefined;
  const foraDaPartida = cantoresLocais.filter(c => !jogadores.some(j => j.id === c.id));

  return (
    <div className="text-center w-full max-w-4xl fade-scale">
      {tocando.capaUrl && (
        <div className={`mx-auto rounded-2xl md:rounded-3xl overflow-hidden shadow-2xl border-2 border-zinc-800 ${isTV ? 'w-24 h-24 mb-4 md:mb-5' : 'w-32 h-32 md:w-40 md:h-40 mb-6 md:mb-8'}`}>
          <img src={tocando.capaUrl} className="w-full h-full object-cover" alt="" />
        </div>
      )}

      <h1 className={`text-zinc-500 font-black uppercase tracking-[0.3em] md:tracking-[0.5em] text-base md:text-xl ${isTV ? 'mb-1.5' : 'mb-3 md:mb-4'}`}>
        Lobby de Entrada
      </h1>
      <h2 className={`font-black text-white drop-shadow-2xl ${isTV ? 'text-2xl md:text-4xl' : 'text-3xl md:text-5xl'} ${tocando.artista ? 'mb-1' : isTV ? 'mb-4' : 'mb-6'}`}>
        {tocando.titulo}
      </h2>
      {tocando.artista && <p className={`text-zinc-400 font-bold ${isTV ? 'text-base mb-4' : 'text-lg mb-6'}`}>{tocando.artista}</p>}

      {scoringEnabled && tocando.recordes.length > 0 && (
        <div className={`max-w-xs mx-auto bg-zinc-900/40 border border-zinc-800/80 p-3 rounded-2xl backdrop-blur-md ${isTV ? 'mb-4' : 'mb-8'}`}>
          <span className="text-[9px] font-black text-amber-500 uppercase tracking-widest flex items-center justify-center gap-1.5 mb-2">
            <Trophy className="w-3 h-3 shrink-0" /> RECORDES DA MÚSICA
          </span>
          <div className="flex flex-col gap-1.5">
            {tocando.recordes.slice(0, 3).map((entry, index) => (
              <div key={index} className="flex justify-between items-center px-2 py-1 bg-zinc-950/40 rounded-lg">
                <div className="flex items-center gap-1.5 min-w-0">
                  {iconeRank(index)}
                  <span className="font-bold text-xs text-zinc-200 truncate">{entry.nome}</span>
                </div>
                <span className="font-mono text-[11px] font-black text-amber-400 shrink-0">
                  {entry.v === 2 ? `${pts(entry.score)} pts` : <span className="text-zinc-500">{entry.score} (antigo)</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={`flex flex-wrap justify-center ${isTV ? 'gap-4 md:gap-6 mb-4 md:mb-6 min-h-[80px]' : 'gap-6 md:gap-8 mb-8 md:mb-12 min-h-[120px] md:min-h-[150px]'}`}>
        {jogadores.map(j => (
          <div key={j.id} className="flex flex-col items-center slide-up relative group">
            <div className={`rounded-full p-0.5 md:p-1 ${isTV ? 'w-12 h-12 md:w-16 md:h-16' : 'w-16 h-16 md:w-24 md:h-24'}`} style={{ background: j.cor }}>
              <div className="w-full h-full bg-zinc-900 rounded-full flex items-center justify-center overflow-hidden text-zinc-500">
                {j.fotoUrl ? <img src={j.fotoUrl} className="w-full h-full object-cover" alt={j.nome} /> : <User className="w-6 h-6 md:w-10 md:h-10" />}
              </div>
            </div>
            <p className={`font-black text-emerald-400 ${isTV ? 'mt-1.5 text-xs md:text-sm' : 'mt-2 md:mt-3 text-sm md:text-base'}`}>{j.nome}</p>
            {j.deviceId && (
              <span className="text-[8px] md:text-[9px] bg-zinc-800 px-2 py-0.5 mt-1 rounded text-zinc-400 uppercase tracking-widest">
                Mic do PC{j.canal ? ` · ${j.canal === 'L' ? 'esq.' : 'dir.'}` : ''}
              </span>
            )}
            {!isTV && (
              <button
                onClick={() => filaActions.removePlayer(j.id)}
                className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-white hover:bg-red-600 items-center justify-center hidden group-hover:flex cursor-pointer"
                title="Tirar da partida"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}
        {jogadores.length === 0 && <p className="text-zinc-600 text-base md:text-xl font-bold italic animate-pulse">Aguardando cantores...</p>}
      </div>

      {modo === 'pc' && foraDaPartida.length > 0 && (
        <div className="mb-6">
          <p className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2">Cantores deste PC</p>
          <div className="flex flex-wrap justify-center gap-2">
            {foraDaPartida.map(c => (
              <div key={c.id} className="flex items-center bg-zinc-900 border border-zinc-800 rounded-full overflow-hidden">
                <button
                  onClick={() => filaActions.joinLobby(c)}
                  className="flex items-center gap-2 pl-1 pr-3 py-1 hover:bg-zinc-800 cursor-pointer"
                  title="Entrar na partida"
                >
                  <span className="w-7 h-7 rounded-full overflow-hidden bg-zinc-800 flex items-center justify-center">
                    {c.foto ? <img src={c.foto} className="w-full h-full object-cover" alt="" /> : <User className="w-3.5 h-3.5 text-zinc-500" />}
                  </span>
                  <span className="text-xs font-bold text-zinc-200">+ {c.nome}</span>
                </button>
                {onEditarLocal && (
                  <button onClick={() => onEditarLocal(c)} className="px-2.5 py-1 text-[10px] text-zinc-500 hover:text-white border-l border-zinc-800 cursor-pointer" title="Editar">
                    ✎
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {modo === 'pc' && (
        <div className="flex flex-col sm:flex-row gap-3 md:gap-4 justify-center w-full mt-4 md:mt-6">
          <button
            onClick={() => filaActions.cancel()}
            className="bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500 hover:text-white px-6 md:px-10 py-4 md:py-5 rounded-full font-bold text-base md:text-xl transition-all cursor-pointer active:scale-95"
          >
            Cancelar Música
          </button>
          <button
            onClick={onAbrirRegistro}
            className="bg-zinc-800 text-white border border-zinc-700 px-6 md:px-10 py-4 md:py-5 rounded-full font-bold text-base md:text-xl hover:bg-zinc-700 transition-colors cursor-pointer"
          >
            + Adicionar Cantor
          </button>
          {jogadores.length > 0 && (
            <button
              onClick={() => filaActions.startSong(host)}
              className="bg-emerald-500 text-black px-10 md:px-16 py-4 md:py-5 rounded-full font-black text-base md:text-xl hover:scale-105 transition-all shadow-[0_10px_40px_rgba(16,185,129,0.3)] cursor-pointer flex items-center justify-center gap-2"
            >
              COMEÇAR O SHOW <Mic className="w-5 h-5" />
            </button>
          )}
        </div>
      )}

      {modo === 'tv' && (
        <div className="flex flex-col items-center gap-3 mt-4">
          {jogadores.length > 0 ? (
            <button
              autoFocus
              onClick={() => filaActions.startSong(host)}
              className="bg-emerald-500 text-black px-10 py-4 rounded-full font-black text-lg hover:scale-105 focus:scale-105 focus:ring-4 focus:ring-emerald-300 transition-all cursor-pointer flex items-center gap-2"
            >
              COMEÇAR O SHOW <Mic className="w-5 h-5" />
            </button>
          ) : null}
          <p className="text-zinc-500 font-bold text-sm md:text-base animate-pulse">Entre pelo celular e aperte &quot;Começar o Show&quot;</p>
        </div>
      )}
    </div>
  );
}
