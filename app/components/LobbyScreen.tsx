"use client";
import React from 'react';
import type { Tocando, Jogador, Modo, AppConfig, MobilePlayer, FilaItem } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';
import { Mic, Pencil, Trophy, User, X } from 'lucide-react';
import { CabecalhoMusica, FilaCard, FundoCapa } from './Palco';

// ==========================================
// LOBBY (antes de começar a música): quem vai cantar
// ==========================================

interface LobbyScreenProps {
  tocando: Tocando;
  jogadores: Jogador[];
  fila: FilaItem[];
  modo: Modo;
  filaActions: FilaActions;
  onAbrirRegistro: () => void;
  config?: AppConfig;
  /** cantores salvos neste PC (entram com um clique) */
  cantoresLocais?: MobilePlayer[];
  onEditarLocal?: (p: MobilePlayer) => void;
}

const pts = (n: number) => Math.round(n).toLocaleString('pt-BR');
const COR_LUGAR = ['#ffe600', '#00e5ff', '#ff3d8b'];

export default function LobbyScreen({
  tocando,
  jogadores,
  fila,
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
  const outras = fila.filter(f => f.id !== tocando.filaId);

  return (
    <div className="h-screen w-full relative overflow-hidden text-white">
      <FundoCapa capaUrl={tocando.capaUrl} />

      <div className="relative z-10 h-full w-full flex flex-col px-[4vw] pt-[3vh] pb-[4vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-start justify-between gap-6 shrink-0">
          <CabecalhoMusica titulo={tocando.titulo} artista={tocando.artista} capaUrl={tocando.capaUrl} rotulo="Vem aí" surpresa={tocando.surpresa} />
          <FilaCard fila={outras} className="hidden md:block shrink-0" />
        </div>

        <div className="flex-1 flex flex-col items-center justify-center gap-[3vh] py-[3vh] fade-scale">
          <h2 className="font-display font-extrabold text-[clamp(2rem,4.4vw,5rem)] leading-none text-center drop-shadow-[0_5px_0_rgba(40,8,80,0.5)]">
            {jogadores.length ? 'Vão cantar' : 'Quem vai cantar?'}
          </h2>

          <div className="flex flex-wrap justify-center gap-[clamp(16px,2.4vw,48px)] min-h-[clamp(110px,15vh,200px)] items-start">
            {jogadores.map(j => (
              <div key={j.id} className="flex flex-col items-center slide-up relative group">
                <div className="rounded-full p-[clamp(4px,0.35vw,7px)] bg-white shadow-[0_10px_0_rgba(0,0,0,0.2)]">
                  <div className="w-[clamp(72px,7vw,136px)] aspect-square rounded-full overflow-hidden flex items-center justify-center" style={{ backgroundColor: j.cor }}>
                    {j.fotoUrl ? <img src={j.fotoUrl} className="w-full h-full object-cover" alt={j.nome} /> : <User className="w-1/2 h-1/2 text-zinc-950" />}
                  </div>
                </div>
                <p className="mt-3 font-semibold text-[clamp(1rem,1.6vw,1.9rem)] max-w-[14vw] truncate">{j.nome}</p>
                {j.deviceId && (
                  <span className="mt-1 bg-white/15 rounded-full px-2.5 py-0.5 text-[clamp(0.65rem,0.75vw,0.9rem)] font-semibold">
                    Mic do PC{j.canal ? ` · ${j.canal === 'L' ? 'esq.' : 'dir.'}` : ''}
                  </span>
                )}
                {!isTV && (
                  <button
                    onClick={() => filaActions.removePlayer(j.id)}
                    className="absolute top-0 right-0 w-8 h-8 rounded-full bg-zinc-950 text-white hover:bg-red-500 items-center justify-center hidden group-hover:flex cursor-pointer"
                    title="Tirar da partida"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            {jogadores.length === 0 && (
              <p className="bg-white/15 rounded-full px-6 py-3 text-[clamp(1rem,1.5vw,1.8rem)] font-semibold animate-pulse">
                Entre pelo celular para cantar
              </p>
            )}
          </div>

          {modo === 'pc' && foraDaPartida.length > 0 && (
            <div className="flex flex-col items-center gap-2">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-white/70">Cantores deste PC</p>
              <div className="flex flex-wrap justify-center gap-2">
                {foraDaPartida.map(c => (
                  <div key={c.id} className="flex items-center bg-white/15 rounded-full overflow-hidden">
                    <button onClick={() => filaActions.joinLobby(c)} className="flex items-center gap-2 pl-1 pr-4 py-1 hover:bg-white/10 cursor-pointer" title="Entrar na partida">
                      <span className="w-8 h-8 rounded-full overflow-hidden bg-zinc-800 flex items-center justify-center">
                        {c.foto ? <img src={c.foto} className="w-full h-full object-cover" alt="" /> : <User className="w-4 h-4 text-white/60" />}
                      </span>
                      <span className="text-sm font-semibold">+ {c.nome}</span>
                    </button>
                    {onEditarLocal && (
                      <button onClick={() => onEditarLocal(c)} className="px-3 py-2 text-white/60 hover:text-white cursor-pointer" title="Editar">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {modo === 'pc' ? (
            <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
              <button
                onClick={() => filaActions.cancel()}
                className="bg-white/10 hover:bg-red-500 text-white px-7 py-4 rounded-full font-semibold text-lg transition-colors cursor-pointer active:scale-95"
              >
                Cancelar música
              </button>
              <button
                onClick={onAbrirRegistro}
                className="bg-white/20 hover:bg-white/30 text-white px-7 py-4 rounded-full font-semibold text-lg transition-colors cursor-pointer"
              >
                + Adicionar cantor
              </button>
              {jogadores.length > 0 && (
                <BotaoComecar onClick={() => filaActions.startSong(host)} />
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              {jogadores.length > 0 && <BotaoComecar autoFocus onClick={() => filaActions.startSong(host)} />}
              <p className="text-white/75 font-semibold text-[clamp(0.9rem,1.2vw,1.5rem)]">
                {jogadores.length ? 'Ou aperte "Começar o show" no celular' : 'Abra o Dolloke no celular, entre na partida e aperte "Começar o show"'}
              </p>
            </div>
          )}
        </div>

        {scoringEnabled && tocando.recordes.length > 0 && (
          <div className="shrink-0 self-start bg-white/15 backdrop-blur-sm rounded-[clamp(18px,1.4vw,28px)] p-[clamp(12px,1.1vw,22px)] w-[clamp(220px,20vw,400px)]">
            <h4 className="font-semibold uppercase tracking-[0.25em] text-white text-[clamp(0.65rem,0.8vw,0.95rem)] mb-2 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-emerald-500" /> Recordes
            </h4>
            {tocando.recordes.slice(0, 3).map((e, i) => (
              <div key={i} className="flex justify-between gap-3 text-[clamp(0.85rem,1vw,1.2rem)]">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="font-display font-extrabold w-5" style={{ color: COR_LUGAR[i] }}>{i + 1}</span>
                  <span className="font-semibold truncate">{e.nome}</span>
                </span>
                <span className="font-display font-extrabold tabular-nums">{e.v === 2 ? `${pts(e.score)}${e.pct != null ? ` · ${e.pct}%` : ''}` : <span className="text-white/50 font-semibold">{e.score} (antigo)</span>}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function BotaoComecar({ onClick, autoFocus }: { onClick: () => void; autoFocus?: boolean }) {
  return (
    <button
      autoFocus={autoFocus}
      onClick={onClick}
      className="bg-emerald-500 text-zinc-950 px-10 py-4 rounded-full font-display font-extrabold text-[clamp(1.2rem,1.8vw,2.2rem)] shadow-[0_8px_0_rgba(0,0,0,0.25)] hover:scale-105 focus:scale-105 focus:outline-none focus:ring-4 focus:ring-white active:translate-y-1 transition-transform cursor-pointer flex items-center gap-3"
    >
      Começar o show <Mic className="w-[1em] h-[1em]" />
    </button>
  );
}
