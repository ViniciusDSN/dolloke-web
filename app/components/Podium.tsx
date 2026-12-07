"use client";
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Crown, Music2, Trophy, User } from 'lucide-react';
import type { Jogador, FilaItem, LeaderboardEntry } from '../types';
import { Capa } from './Palco';

// ==========================================
// PÓDIO (tema festa colorida)
// Suspense, revelação do último ao primeiro e, no fim, o pódio com recordes e "a seguir".
// ==========================================

const CORES_FESTA = ['#ffe600', '#00e5ff', '#ff3d8b', '#7cff6b', '#b26bff', '#ff9a1f'];

const CONFETE = Array.from({ length: 36 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  cor: CORES_FESTA[i % CORES_FESTA.length],
  dur: `${2.2 + ((i * 7) % 10) / 4}s`,
  atraso: `${((i * 3) % 10) / 20}s`,
  giro: `rotate(${(i * 47) % 360}deg)`,
}));

interface PodiumProps {
  jogadores: Jogador[];
  isTV: boolean;
  leaderboard?: LeaderboardEntry[];
  fila?: FilaItem[];
}

const REVEAL_DELAY_INITIAL = 1500; // espera antes de revelar o último
const REVEAL_DELAY_STEP = 2500; // intervalo entre revelações

/** 8520 -> "8.520" */
const pts = (n: number) => Math.round(n).toLocaleString('pt-BR');

// pódio: 1º amarelo, 2º ciano, 3º rosa
const COR_LUGAR = ['#ffe600', '#00e5ff', '#ff3d8b'];

export default function Podium({ jogadores, leaderboard = [], fila = [] }: PodiumProps) {
  const recordeAnterior = leaderboard.filter(e => e.v === 2).reduce((m, e) => Math.max(m, e.score), 0);
  const ordenados = [...jogadores].sort((a, b) => b.score - a.score);
  const total = ordenados.length;
  const [revelados, setRevelados] = useState(0);
  const proximas = fila.filter(i => i.status === 'pronto');

  useEffect(() => {
    if (total === 0) return;
    const timers = Array.from({ length: total }, (_, i) =>
      setTimeout(() => setRevelados(i + 1), REVEAL_DELAY_INITIAL + i * REVEAL_DELAY_STEP),
    );
    return () => timers.forEach(t => clearTimeout(t));
  }, [total]);

  // depois dos useEffect: o hook precisa rodar sempre, antes dos returns
  const { areaRef, conteudoRef, escala } = useCaber([revelados, total]);

  if (total === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center fade-scale p-8 gap-6">
        <Music2 className="w-[clamp(48px,5vw,96px)] h-[clamp(48px,5vw,96px)] text-white/70" />
        <h1 className="font-display text-[clamp(2.2rem,5vw,5rem)] font-extrabold text-white drop-shadow-[0_5px_0_rgba(40,8,80,0.5)]">Show concluído!</h1>
        <p className="text-white/80 text-[clamp(1rem,1.6vw,1.8rem)] font-semibold">Ninguém pontuou dessa vez.</p>
        {proximas.length > 0 && <ASeguir proximas={proximas} />}
      </div>
    );
  }

  if (revelados === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center gap-8">
        <h1 className="font-display font-extrabold text-white text-[clamp(2.4rem,6vw,6.5rem)] leading-none drop-shadow-[0_6px_0_rgba(40,8,80,0.5)]">
          Quem será que ganhou?
        </h1>
        <div className="flex gap-4">
          {COR_LUGAR.map((c, i) => (
            <div key={c} className="w-[clamp(14px,1.4vw,26px)] aspect-square rounded-full animate-bounce" style={{ backgroundColor: c, animationDelay: `${i * 150}ms` }} />
          ))}
        </div>
      </div>
    );
  }

  const todos = revelados >= total;
  const ordemRevelacao = [...ordenados].reverse();

  return (
    <div ref={areaRef} className="w-full h-full relative overflow-hidden">
      {todos && (
        <div className="absolute inset-0 pointer-events-none z-50 overflow-hidden">
          {CONFETE.map((c, i) => (
            <div
              key={i}
              className="absolute w-[clamp(8px,0.7vw,14px)] h-[clamp(8px,0.7vw,14px)] rounded-[3px]"
              style={{ left: c.left, top: '-16px', backgroundColor: c.cor, animation: `confetti-fall ${c.dur} ease-in forwards`, animationDelay: c.atraso, transform: c.giro }}
            />
          ))}
        </div>
      )}

      {/* tamanho natural, depois encolhido inteiro para caber (8 cantores não saem mais da tela) */}
      <div
        ref={conteudoRef}
        className="absolute left-1/2 top-1/2 flex flex-col items-center px-[2vw] py-[2vh] origin-center"
        style={{ transform: `translate(-50%, -50%) scale(${escala})` }}
      >
      <span className="bg-emerald-500 text-zinc-950 font-display font-extrabold rounded-full px-6 py-1.5 text-[clamp(1rem,1.5vw,1.8rem)] mb-[4vh] fade-scale">
        {todos ? 'Resultado' : 'Revelando...'}
      </span>

      <div className="flex flex-row items-center justify-center gap-[4vw]">
        <div className="flex flex-col items-center">
          {todos && total >= 2 ? (
            <div className="flex items-end gap-[2vw]">
              {ordenados.slice(0, 3).map((j, lugar) => (
                <Degrau key={j.id} jogador={j} lugar={lugar} recorde={lugar === 0 && j.score > recordeAnterior && j.score > 0} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-[1.6vh]">
              {ordemRevelacao.slice(0, revelados).map((j, i) => {
                const lugar = ordenados.findIndex(p => p.id === j.id);
                const ultimo = i === revelados - 1;
                return (
                  <div
                    key={j.id}
                    className={`flex items-center gap-4 bg-white/15 backdrop-blur-sm rounded-full pl-2 pr-8 py-2 min-w-[min(80vw,520px)] transition-all duration-500 ${ultimo ? 'scale-105' : 'opacity-70'}`}
                    style={{ animation: 'slideInUp 0.6s ease-out backwards' }}
                  >
                    <Avatar jogador={j} cor={COR_LUGAR[lugar] ?? '#ffffff'} tamanho="clamp(48px,4.5vw,84px)" />
                    <span className="font-display font-extrabold text-white/70 text-[clamp(1rem,1.5vw,1.8rem)] w-12">{lugar + 1}º</span>
                    <p className="flex-1 min-w-0 font-semibold text-white truncate text-[clamp(1.1rem,1.8vw,2.1rem)]">{j.nome}</p>
                    <Pontos jogador={j} destaque={lugar === 0} />
                  </div>
                );
              })}
              {!todos && <p className="text-white/70 font-semibold text-[clamp(0.9rem,1.2vw,1.4rem)] animate-pulse mt-2">E agora...</p>}
            </div>
          )}

          {todos && total > 3 && (
            <div className="mt-[3vh] flex flex-col gap-2 w-[min(80vw,460px)]">
              {ordenados.slice(3).map((j, i) => (
                <div key={j.id} className="flex items-center gap-3 bg-white/12 rounded-full pl-1.5 pr-5 py-1.5" style={{ animation: `slideInUp 0.5s ease-out ${0.3 + i * 0.1}s backwards` }}>
                  <Avatar jogador={j} cor="#ffffff55" tamanho="clamp(32px,2.6vw,48px)" />
                  <span className="text-white/70 font-semibold w-8">{i + 4}º</span>
                  <span className="font-semibold text-white flex-1 truncate">{j.nome}</span>
                  <span className="font-display font-extrabold text-white tabular-nums">{pts(j.score)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {todos && (
          <div className="flex flex-col gap-4 w-[clamp(260px,22vw,420px)] shrink-0">
            {leaderboard.length > 0 && (
              <div className="bg-white/15 backdrop-blur-sm rounded-[clamp(18px,1.4vw,28px)] p-5" style={{ animation: 'slideInUp 0.7s ease-out 0.5s backwards' }}>
                <h4 className="font-semibold uppercase tracking-[0.25em] text-white text-[clamp(0.65rem,0.8vw,0.95rem)] mb-3 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-emerald-500" /> Recordes da música
                </h4>
                <div className="flex flex-col gap-2">
                  {leaderboard.slice(0, 5).map((e, i) => (
                    <div key={i} className="flex justify-between items-center gap-3 text-[clamp(0.85rem,1vw,1.2rem)]">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-6 text-center font-display font-extrabold" style={{ color: COR_LUGAR[i] ?? '#ffffffaa' }}>{i + 1}</span>
                        <span className="font-semibold text-white truncate">{e.nome}</span>
                      </span>
                      <span className="font-display font-extrabold text-white tabular-nums shrink-0">
                        {e.v === 2 ? `${pts(e.score)}${e.pct != null ? ` · ${e.pct}%` : ''}` : <span className="text-white/50 font-semibold" title="Pontuação do sistema antigo">{e.score} (antigo)</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {proximas.length > 0 && <ASeguir proximas={proximas} />}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}

/** Escala que faz o conteúdo (no tamanho natural) caber inteiro na área */
function useCaber(deps: unknown[]) {
  const areaRef = useRef<HTMLDivElement>(null);
  const conteudoRef = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useLayoutEffect(() => {
    const area = areaRef.current;
    const conteudo = conteudoRef.current;
    if (!area || !conteudo) return;
    const medir = () => {
      // offsetWidth/Height ignoram o transform: é o tamanho natural
      const f = Math.min(1, (area.clientWidth * 0.95) / Math.max(1, conteudo.offsetWidth), (area.clientHeight * 0.95) / Math.max(1, conteudo.offsetHeight));
      setEscala(Math.floor(f * 1000) / 1000);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(area);
    ro.observe(conteudo);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { areaRef, conteudoRef, escala };
}

// ==========================================
// PEÇAS
// ==========================================

function Avatar({ jogador, cor, tamanho }: { jogador: Jogador; cor: string; tamanho: string }) {
  return (
    <div className="shrink-0 rounded-full overflow-hidden flex items-center justify-center" style={{ width: tamanho, height: tamanho, backgroundColor: cor }}>
      {jogador.fotoUrl ? (
        <img src={jogador.fotoUrl} className="w-full h-full object-cover" alt={jogador.nome} />
      ) : (
        <User className="w-1/2 h-1/2 text-zinc-950" />
      )}
    </div>
  );
}

function Pontos({ jogador, destaque }: { jogador: Jogador; destaque?: boolean }) {
  return (
    <div className="text-right shrink-0">
      <p className={`font-display font-extrabold tabular-nums leading-none text-[clamp(1.3rem,2.2vw,2.6rem)] ${destaque ? 'text-emerald-500' : 'text-white'}`}>{pts(jogador.score)}</p>
      {jogador.pct != null && <p className="text-white/70 font-semibold text-[clamp(0.7rem,0.85vw,1rem)]">{jogador.pct}% das notas</p>}
    </div>
  );
}

function Degrau({ jogador, lugar, recorde }: { jogador: Jogador; lugar: number; recorde?: boolean }) {
  const cor = COR_LUGAR[lugar];
  const altura = ['clamp(150px,24vh,300px)', 'clamp(110px,17vh,220px)', 'clamp(80px,12vh,160px)'][lugar];
  return (
    <div
      className={`flex flex-col items-center w-[clamp(140px,14vw,280px)] ${lugar === 0 ? 'order-2' : lugar === 1 ? 'order-1' : 'order-3'}`}
      style={{ animation: `slideInUp 0.7s ease-out ${lugar === 0 ? '0.2s' : lugar === 1 ? '0.5s' : '0.8s'} backwards` }}
    >
      {lugar === 0 && <Crown className="w-[clamp(36px,3.4vw,64px)] h-[clamp(36px,3.4vw,64px)] text-emerald-500 mb-2 drop-shadow-[0_3px_0_rgba(40,8,80,0.5)]" />}
      <div className="rounded-full p-[clamp(4px,0.35vw,7px)] bg-white shadow-[0_10px_0_rgba(0,0,0,0.2)]">
        <Avatar jogador={jogador} cor={cor} tamanho={lugar === 0 ? 'clamp(90px,9vw,170px)' : 'clamp(70px,6.5vw,124px)'} />
      </div>
      <p className="mt-3 font-semibold text-white truncate max-w-full text-[clamp(1rem,1.6vw,1.9rem)]">{jogador.nome}</p>
      <p className="font-display font-extrabold tabular-nums text-white leading-none text-[clamp(1.4rem,2.4vw,2.9rem)] drop-shadow-[0_3px_0_rgba(40,8,80,0.45)]">{pts(jogador.score)}</p>
      {jogador.pct != null && <p className="text-white/75 font-semibold text-[clamp(0.7rem,0.85vw,1rem)]">{jogador.pct}% das notas</p>}
      {recorde && <p className="mt-2 bg-indigo-500 text-white font-semibold rounded-full px-3 py-0.5 text-[clamp(0.7rem,0.9vw,1.05rem)] animate-pulse">Novo recorde!</p>}
      <div
        className="mt-3 w-full rounded-t-[clamp(16px,1.4vw,28px)] flex items-start justify-center pt-3 font-display font-extrabold text-zinc-950 text-[clamp(2rem,4vw,4.8rem)]"
        style={{ height: altura, backgroundColor: cor }}
      >
        {lugar + 1}
      </div>
    </div>
  );
}

function ASeguir({ proximas }: { proximas: FilaItem[] }) {
  return (
    <div className="bg-white/15 backdrop-blur-sm rounded-[clamp(18px,1.4vw,28px)] p-5 w-full" style={{ animation: 'slideInUp 0.7s ease-out 0.8s backwards' }}>
      <h4 className="font-semibold uppercase tracking-[0.25em] text-white text-[clamp(0.65rem,0.8vw,0.95rem)] mb-3">A seguir</h4>
      <div className="flex flex-col gap-2.5">
        {proximas.slice(0, 4).map(item => (
          <div key={item.id} className="flex items-center gap-3 min-w-0">
            <Capa url={item.capaUrl} surpresa={item.surpresa === 'oculta'} className="shrink-0 w-[clamp(34px,2.6vw,50px)] aspect-square rounded-[clamp(8px,0.7vw,14px)]" />
            <div className="min-w-0">
              <p className="font-semibold text-white truncate text-[clamp(0.85rem,1vw,1.2rem)] leading-tight">{item.titulo}</p>
              {item.artista && <p className="text-white/70 truncate text-[clamp(0.7rem,0.8vw,0.95rem)]">{item.artista}</p>}
            </div>
          </div>
        ))}
        {proximas.length > 4 && <p className="text-white/70 font-semibold text-sm">+{proximas.length - 4} na fila</p>}
      </div>
    </div>
  );
}
