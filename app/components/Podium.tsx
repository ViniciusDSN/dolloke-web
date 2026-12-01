"use client";
import React, { useState, useEffect } from 'react';

const CONFETE = Array.from({ length: 30 }, (_, i) => ({
  left: `${Math.random() * 100}%`,
  cor: ['#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#a78bfa', '#fb923c'][i % 6],
  dur: `${2 + Math.random() * 3}s`,
  atraso: `${Math.random() * 0.5}s`,
  giro: `rotate(${Math.random() * 360}deg)`,
}));
import type { Jogador, FilaItem, LeaderboardEntry } from '../types';
import { Trophy, User, Music, Crown, Star } from 'lucide-react';

interface PodiumProps {
  jogadores: Jogador[];
  isTV: boolean;
  leaderboard?: LeaderboardEntry[];
  fila?: FilaItem[];
}

// Delays de revelação (ms)
const REVEAL_DELAY_INITIAL = 1500; // Espera antes de revelar o 3º
const REVEAL_DELAY_STEP = 2500;    // Intervalo entre cada revelação

/** 8520 -> "8.520" */
const pts = (n: number) => Math.round(n).toLocaleString('pt-BR');

export default function Podium({ jogadores, isTV, leaderboard = [], fila = [] }: PodiumProps) {
  // melhor pontuação já registrada (só o sistema novo, 0-10000)
  const recordeAnterior = leaderboard.filter(e => e.v === 2).reduce((m, e) => Math.max(m, e.score), 0);
  const sortedPlayers = [...jogadores].sort((a, b) => b.score - a.score);
  const totalPlayers = sortedPlayers.length;

  // Quantos jogadores já foram revelados (começa em 0 = tela de suspense)
  const [revealedCount, setRevealedCount] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);

  // Próximas músicas prontas na fila
  const proximas = fila.filter(i => i.status === 'pronto');

  useEffect(() => {
    if (totalPlayers === 0) {
      setRevealedCount(0);
      return;
    }

    // Revelar de trás pra frente: último lugar → ... → 3º → 2º → 1º
    const timers: NodeJS.Timeout[] = [];

    for (let i = 0; i < totalPlayers; i++) {
      const delay = REVEAL_DELAY_INITIAL + i * REVEAL_DELAY_STEP;
      timers.push(
        setTimeout(() => {
          setRevealedCount(i + 1);
          // Confetti quando o 1º lugar é revelado
          if (i === totalPlayers - 1) {
            setShowConfetti(true);
          }
        }, delay)
      );
    }

    return () => timers.forEach(t => clearTimeout(t));
  }, [totalPlayers]);

  // Jogadores na ordem de revelação (do último ao primeiro)
  const revealOrder = [...sortedPlayers].reverse();

  // Sem jogadores
  if (totalPlayers === 0) {
    return (
      <div className="h-full w-full bg-black flex flex-col items-center justify-center font-sans text-center fade-scale p-8">
        <Music className="w-16 h-16 text-zinc-600 mb-6 animate-pulse" />
        <h1 className="text-3xl md:text-5xl font-black text-white mb-4">Show Concluído!</h1>
        <p className="text-zinc-400 text-sm md:text-base font-bold uppercase tracking-widest animate-pulse">
          Ninguém cantou... silêncio total!
        </p>
        {/* A Seguir — sem jogadores */}
        {proximas.length > 0 && (
          <UpNextSection proximas={proximas} isTV={isTV} />
        )}
      </div>
    );
  }

  // Tela de suspense antes de revelar
  if (revealedCount === 0) {
    return (
      <div className="h-full w-full bg-black flex flex-col items-center justify-center font-sans text-center relative overflow-hidden">
        {/* Background pulse */}
        <div className="absolute inset-0">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-amber-500/5 rounded-full animate-ping" style={{ animationDuration: '2s' }} />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-emerald-500/5 rounded-full animate-ping" style={{ animationDuration: '2.5s' }} />
        </div>
        <div className="relative z-10 flex flex-col items-center gap-6">
          <Star className="w-12 h-12 text-amber-500 animate-pulse" />
          <h1 className={`font-black text-white uppercase tracking-[0.3em] animate-pulse ${isTV ? 'text-3xl md:text-5xl' : 'text-2xl md:text-4xl'}`}>
            Quem será que ganhou?
          </h1>
          <div className="flex gap-2 mt-4">
            <div className="w-3 h-3 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: '0ms' }} />
            <div className="w-3 h-3 rounded-full bg-amber-400 animate-bounce" style={{ animationDelay: '150ms' }} />
            <div className="w-3 h-3 rounded-full bg-amber-300 animate-bounce" style={{ animationDelay: '300ms' }} />
          </div>
        </div>
      </div>
    );
  }

  // Tela de revelação progressiva
  const allRevealed = revealedCount >= totalPlayers;

  return (
    <div className={`w-full mx-auto flex flex-col items-center justify-center font-sans relative bg-zinc-950 rounded-[3rem] border border-zinc-800 shadow-2xl overflow-hidden ${isTV ? 'max-w-[98vw] h-[95vh] p-6' : 'max-w-[1600px] h-[85vh] p-8'}`}>
      {/* Background glow */}
      <div className="absolute inset-0 opacity-20 pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-amber-500 rounded-full blur-[120px]" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-emerald-500 rounded-full blur-[120px]" />
      </div>

      {/* Confetti effect (CSS only) */}
      {showConfetti && (
        <div className="absolute inset-0 pointer-events-none z-50 overflow-hidden">
          {CONFETE.map((c, i) => (
            <div
              key={i}
              className="absolute w-2 h-2 rounded-sm"
              style={{
                left: c.left,
                top: '-10px',
                backgroundColor: c.cor,
                animation: `confetti-fall ${c.dur} ease-in forwards`,
                animationDelay: c.atraso,
                transform: c.giro,
              }}
            />
          ))}
        </div>
      )}

      <h2 className="relative z-10 text-2xl md:text-3xl font-black text-zinc-500 uppercase tracking-[0.5em] mb-8 md:mb-10 fade-scale">
        {allRevealed ? 'Resultados da Música' : 'Revelando...'}
      </h2>

      <div className="relative z-10 flex flex-col lg:flex-row items-center justify-center gap-10 lg:gap-20 w-full px-4 flex-1 min-h-0">
        {/* Pódio principal */}
        <div className="flex flex-col items-center">
          {/* Top 3 em layout de pódio (quando todos estão revelados) */}
          {allRevealed && totalPlayers >= 3 ? (
            <div className="flex gap-6 md:gap-12 items-end mb-6">
              {sortedPlayers.slice(0, 3).map((j, idx) => {
                return (
                  <PodiumSlot
                    key={j.id}
                    jogador={j}
                    rank={idx}
                    recorde={idx === 0 && j.score > recordeAnterior && j.score > 0}
                    isTV={isTV}
                    isWinner={idx === 0}
                  />
                );
              })}
            </div>
          ) : (
            /* Revelação progressiva (antes de todos serem revelados, ou <3 jogadores) */
            <div className="flex flex-col items-center gap-6">
              {revealOrder.slice(0, revealedCount).map((j, revIdx) => {
                const actualRank = sortedPlayers.findIndex(p => p.id === j.id);
                const isLatest = revIdx === revealedCount - 1;
                const isFirst = actualRank === 0 && allRevealed;

                return (
                  <div
                    key={j.id}
                    className={`flex items-center gap-4 bg-zinc-900/60 border rounded-2xl p-4 min-w-[280px] md:min-w-[350px] transition-all duration-500 ${
                      isLatest ? 'border-amber-500/50 scale-105 shadow-[0_0_30px_rgba(251,191,36,0.15)]' : 'border-zinc-800/80 opacity-70 scale-95'
                    }`}
                    style={{ animation: 'slideInUp 0.6s ease-out backwards' }}
                  >
                    {/* Rank */}
                    <div className="w-10 flex justify-center shrink-0">
                      {getRankIcon(actualRank)}
                    </div>

                    {/* Avatar */}
                    <div className={`w-14 h-14 rounded-full overflow-hidden border-2 bg-zinc-800 shrink-0 ${
                      actualRank === 0 ? 'border-amber-400' : actualRank === 1 ? 'border-zinc-300' : actualRank === 2 ? 'border-amber-700' : 'border-zinc-700'
                    }`}>
                      {j.fotoUrl ? (
                        <img src={j.fotoUrl} className="w-full h-full object-cover" alt={j.nome} />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-500 bg-zinc-950">
                          <User className="w-6 h-6" />
                        </div>
                      )}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <p className="font-black text-white text-sm md:text-base truncate">{j.nome}{isFirst && j.score > recordeAnterior && j.score > 0 && <span className="ml-2 text-[9px] font-black uppercase tracking-widest text-black bg-amber-400 px-2 py-0.5 rounded-full align-middle">Novo recorde!</span>}</p>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span className={`font-mono text-lg font-black ${actualRank === 0 ? 'text-amber-400' : 'text-zinc-400'}`}>{pts(j.score)}</span>
                        <span className="text-zinc-600 font-bold text-xs">pts</span>
                        {j.pct != null && <span className="text-zinc-500 text-[10px] font-bold">({j.pct}% das notas)</span>}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Indicador de "mais por vir" */}
              {!allRevealed && (
                <div className="flex items-center gap-3 text-zinc-500 animate-pulse mt-2">
                  <span className="text-sm font-bold uppercase tracking-wider">Próximo em breve...</span>
                  <div className="flex gap-1">
                    <div className="w-2 h-2 rounded-full bg-zinc-600 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <div className="w-2 h-2 rounded-full bg-zinc-600 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <div className="w-2 h-2 rounded-full bg-zinc-600 animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Restante da lista (4º em diante) - só aparece quando tudo revelado */}
          {allRevealed && sortedPlayers.length > 3 && (
            <div className="mt-6 flex flex-col gap-2 w-full max-w-sm">
              {sortedPlayers.slice(3).map((j, idx) => {
                return (
                  <div key={j.id} className="flex items-center gap-3 bg-zinc-900/40 border border-zinc-800/60 px-4 py-2.5 rounded-xl" style={{ animation: `slideInUp 0.5s ease-out ${0.3 + idx * 0.1}s backwards` }}>
                    <span className="text-[10px] font-mono text-zinc-500 w-5">#{idx + 4}</span>
                    <div className="w-8 h-8 rounded-full overflow-hidden border border-zinc-700 bg-zinc-800 shrink-0">
                      {j.fotoUrl ? <img src={j.fotoUrl} className="w-full h-full object-cover" alt={j.nome} /> : <div className="w-full h-full flex items-center justify-center"><User className="w-3 h-3 text-zinc-600" /></div>}
                    </div>
                    <span className="font-bold text-xs text-zinc-300 flex-1 truncate">{j.nome}</span>
                    <span className="font-mono text-xs font-bold text-zinc-400">{pts(j.score)} {j.pct != null && <span className="text-zinc-600">({j.pct}%)</span>}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sidebar: Leaderboard + A Seguir */}
        {allRevealed && (
          <div className="flex flex-col gap-4 w-full max-w-xs shrink-0 lg:self-stretch justify-center">
            {/* Leaderboard Histórico */}
            {leaderboard && leaderboard.length > 0 && (
              <div className="bg-zinc-900/40 border border-zinc-800/80 p-5 rounded-3xl backdrop-blur-md" style={{ animation: 'slideInUp 0.7s ease-out 0.5s backwards' }}>
                <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest flex items-center justify-center gap-1.5 mb-4 text-center">
                  <Trophy className="w-3.5 h-3.5" /> RECORDES HISTÓRICOS
                </span>
                <div className="flex flex-col gap-2.5">
                  {leaderboard.slice(0, 5).map((entry, index) => (
                    <div key={index} className="flex justify-between items-center px-3.5 py-2.5 bg-zinc-950/40 border border-zinc-850/30 rounded-2xl">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-5 flex justify-center shrink-0">
                          {getRankIcon(index)}
                        </div>
                        <span className="font-bold text-xs text-zinc-200 truncate">{entry.nome}</span>
                      </div>
                      <span className="font-mono text-[11px] font-black text-amber-400 shrink-0">{entry.v === 2 ? `${pts(entry.score)} pts` : <span className="text-zinc-500" title="Pontuação do sistema antigo">{entry.score} (antigo)</span>}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* A Seguir — próximas músicas */}
            {proximas.length > 0 && (
              <UpNextSection proximas={proximas} isTV={isTV} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ==========================================
// COMPONENTES AUXILIARES
// ==========================================

function getRankIcon(rankIdx: number) {
  if (rankIdx === 0) return <Crown className="w-6 h-6 text-yellow-500 shrink-0" />;
  if (rankIdx === 1) return <Trophy className="w-5 h-5 text-zinc-400 shrink-0" />;
  if (rankIdx === 2) return <Trophy className="w-5 h-5 text-amber-600 shrink-0" />;
  return <span className="text-[10px] font-mono text-zinc-500 font-black">#{rankIdx + 1}</span>;
}

function PodiumSlot({ jogador, rank, recorde }: {
  jogador: Jogador;
  rank: number;
  recorde?: boolean;
  isTV?: boolean;
  isWinner?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center ${rank === 0 ? 'order-2 scale-110 md:scale-125 z-10' : rank === 1 ? 'order-1' : 'order-3'}`}
      style={{ animation: `slideInUp 0.7s ease-out ${rank === 0 ? '0.2s' : rank === 1 ? '0.5s' : '0.8s'} backwards` }}
    >
      <div className="mb-3 flex justify-center">
        {rank === 0 ? <Crown className="w-10 h-10 md:w-12 md:h-12 text-yellow-500 shrink-0" /> :
         rank === 1 ? <Trophy className="w-10 h-10 md:w-12 md:h-12 text-zinc-400 shrink-0" /> :
         rank === 2 ? <Trophy className="w-10 h-10 md:w-12 md:h-12 text-amber-600 shrink-0" /> : null}
      </div>
      <div className={`rounded-full overflow-hidden border-[6px] bg-zinc-900 ${rank === 0 ? 'w-24 h-24 md:w-36 md:h-36 border-amber-400 shadow-[0_0_50px_rgba(251,191,36,0.25)]' : 'w-18 h-18 md:w-24 md:h-24'} ${rank === 1 ? 'border-zinc-300' : rank === 2 ? 'border-amber-700' : ''}`}>
        {jogador.fotoUrl ? <img src={jogador.fotoUrl} className="w-full h-full object-cover" alt={jogador.nome} /> : <div className="w-full h-full flex items-center justify-center text-zinc-500 bg-zinc-950"><User className="w-8 h-8 md:w-12 md:h-12" /></div>}
      </div>
      <p className="mt-3 md:mt-5 font-bold text-white text-md md:text-xl truncate max-w-[150px] text-center leading-snug">{jogador.nome}</p>
      <div className="flex items-baseline gap-1 mt-1">
        <p className={`font-mono text-xl md:text-2xl font-black leading-none ${rank === 0 ? 'text-amber-400' : 'text-zinc-400'}`}>{pts(jogador.score)}</p>
        <p className="text-zinc-600 font-bold text-[10px] md:text-xs">pts</p>
      </div>
      {jogador.pct != null && <p className="text-zinc-500 text-[10px] font-bold mt-0.5">{jogador.pct}% das notas</p>}
      {recorde && (
        <p className="mt-2 text-[10px] md:text-xs font-black uppercase tracking-widest text-black bg-amber-400 px-2.5 py-1 rounded-full animate-pulse">Novo recorde!</p>
      )}
    </div>
  );
}

/** Seção "A Seguir..." que mostra as próximas músicas prontas na fila */
function UpNextSection({ proximas, isTV }: { proximas: FilaItem[]; isTV: boolean }) {
  return (
    <div
      className="bg-zinc-900/40 border border-zinc-800/80 p-5 rounded-3xl backdrop-blur-md"
      style={{ animation: 'slideInUp 0.7s ease-out 0.8s backwards' }}
    >
      <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest flex items-center justify-center gap-1.5 mb-4 text-center">
        <Music className="w-3.5 h-3.5" /> A SEGUIR...
      </span>
      <div className="flex flex-col gap-2.5">
        {proximas.slice(0, 5).map((item, idx) => (
          <div
            key={item.id}
            className="flex gap-2.5 items-center px-3 py-2 bg-zinc-950/40 border border-zinc-850/30 rounded-2xl"
          >
            <span className="text-zinc-600 font-black text-[9px] w-4 text-center shrink-0">{idx + 1}</span>
            {item.capaUrl ? (
              <img src={item.capaUrl} className="w-7 h-7 rounded-lg object-cover shrink-0" alt="Capa" />
            ) : (
              <div className="w-7 h-7 rounded-lg bg-zinc-800 flex items-center justify-center text-[8px] text-zinc-500 shrink-0">🎵</div>
            )}
            <p className="text-[10px] font-black text-zinc-300 truncate flex-1 leading-tight uppercase tracking-wide">{item.titulo}</p>
          </div>
        ))}
        {proximas.length > 5 && (
          <p className="text-[9px] text-zinc-500 font-bold text-center mt-1">
            +{proximas.length - 5} mais na fila
          </p>
        )}
      </div>
    </div>
  );
}
