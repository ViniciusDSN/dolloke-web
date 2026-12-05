"use client";
import React, { useEffect, useState } from 'react';
import { Loader2, Music2, User } from 'lucide-react';
import { useLive } from '@/lib/client/live';
import type { FilaItem, Jogador, SurpresaVista } from '../types';
import { CORES_JOGADORES } from '@/lib/shared/constants';

// ==========================================
// PEÇAS DO PALCO (tema festa colorida)
// Tudo em CSS simples: nada anima a cada quadro, para a TV fraca aguentar.
// ==========================================

const COR_PADRAO: [number, number, number] = [70, 20, 160];

/**
 * Cor mais viva da capa (amostra 32x32 num canvas). Capa de outro site (sem CORS)
 * não deixa ler os pixels: fica a cor padrão.
 */
function useCorDaCapa(url: string | null): [number, number, number] {
  const [cor, setCor] = useState<{ url: string | null; rgb: [number, number, number] }>({ url: null, rgb: COR_PADRAO });
  useEffect(() => {
    if (!url) return;
    let vivo = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 32;
        const g = c.getContext('2d', { willReadFrequently: true });
        if (!g) return;
        g.drawImage(img, 0, 0, 32, 32);
        const px = g.getImageData(0, 0, 32, 32).data;
        // agrupa por matiz (12 faixas) pesando saturação; ignora quase preto/branco
        const somas = Array.from({ length: 12 }, () => ({ p: 0, r: 0, g: 0, b: 0 }));
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i] / 255, gg = px[i + 1] / 255, b = px[i + 2] / 255;
          const max = Math.max(r, gg, b), min = Math.min(r, gg, b);
          const l = (max + min) / 2;
          const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
          if (l < 0.15 || l > 0.85 || s < 0.25) continue;
          let h = 0;
          if (max === r) h = ((gg - b) / (max - min)) % 6;
          else if (max === gg) h = (b - r) / (max - min) + 2;
          else h = (r - gg) / (max - min) + 4;
          const faixa = Math.floor((((h * 60) + 360) % 360) / 30);
          const peso = s * s;
          const f = somas[faixa];
          f.p += peso; f.r += px[i] * peso; f.g += px[i + 1] * peso; f.b += px[i + 2] * peso;
        }
        const melhor = somas.reduce((a, b) => (b.p > a.p ? b : a));
        if (vivo && melhor.p > 8) setCor({ url, rgb: [melhor.r / melhor.p, melhor.g / melhor.p, melhor.b / melhor.p].map(Math.round) as [number, number, number] });
      } catch { /* canvas bloqueado: fica a padrão */ }
    };
    img.src = url;
    return () => {
      vivo = false;
    };
  }, [url]);
  return cor.url === url ? cor.rgb : COR_PADRAO;
}

/** Fundo: capa da música desfocada, tingida com a cor da própria capa e escurecida */
export function FundoCapa({ capaUrl }: { capaUrl: string | null }) {
  const [r, g, b] = useCorDaCapa(capaUrl);
  // a cor da capa também vira o contorno da faixa da letra
  useEffect(() => {
    document.documentElement.style.setProperty('--cor-tema', `${r} ${g} ${b}`);
    return () => {
      document.documentElement.style.removeProperty('--cor-tema');
    };
  }, [r, g, b]);
  return (
    <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none" aria-hidden>
      {capaUrl && (
        <img src={capaUrl} alt="" className="absolute inset-0 w-full h-full object-cover scale-125 blur-[70px] saturate-150" />
      )}
      <div
        className="absolute inset-0 transition-[background] duration-1000"
        style={{ background: `linear-gradient(135deg, rgba(${r},${g},${b},0.6), rgba(150,20,90,0.42) 60%, rgba(${r},${g},${b},0.4))` }}
      />
      <div className="absolute inset-0 bg-[rgba(12,4,28,0.5)]" />
      {/* grão de filme + vinheta: parados, só dão profundidade */}
      <div className="absolute inset-0 palco-grao" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,transparent_40%,rgba(5,0,15,0.7)_100%)]" />
    </div>
  );
}

/** Capa da música surpresa escondida: um "?" grande */
function CapaSurpresa({ className = '' }: { className?: string }) {
  return (
    <div className={`bg-gradient-to-br from-fuchsia-500 to-indigo-700 flex items-center justify-center text-white ${className}`}>
      <svg viewBox="0 0 10 10" className="w-3/5 h-3/5" aria-label="Música surpresa">
        <text x="5" y="8.4" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="currentColor" fontFamily="var(--font-bricolage), sans-serif">?</text>
      </svg>
    </div>
  );
}

export function Capa({ url, className = '', surpresa = false }: { url: string | null; className?: string; surpresa?: boolean }) {
  if (!url && surpresa) return <CapaSurpresa className={className} />;
  return url ? (
    <img src={url} alt="" className={`object-cover bg-zinc-900 ${className}`} />
  ) : (
    <div className={`bg-zinc-800 flex items-center justify-center text-zinc-400 ${className}`}>
      <Music2 className="w-1/3 h-1/3" />
    </div>
  );
}

/** Capa como disco de vinil, girando enquanto a música toca */
export function Vinil({ url, girando, className = '', surpresa = false }: { url: string | null; girando: boolean; className?: string; surpresa?: boolean }) {
  return (
    <div className={`vinil ${girando ? '' : 'vinil-parado'} ${className}`}>
      {/* surpresa: sem o furo do meio, que tampava o "?" */}
      <div className={`vinil-rotulo ${surpresa && !url ? "vinil-sem-furo" : ""}`}>
        <Capa url={url} surpresa={surpresa} className="w-full h-full rounded-full" />
      </div>
      <div className="vinil-brilho" />
    </div>
  );
}

/** Capa grande (inclinada, borda branca, ou vinil) + título e artista */
export function CabecalhoMusica({
  titulo,
  artista,
  capaUrl,
  rotulo,
  vinil = false,
  girando = false,
  surpresa,
}: {
  titulo: string;
  artista?: string;
  capaUrl: string | null;
  rotulo?: string;
  vinil?: boolean;
  girando?: boolean;
  surpresa?: SurpresaVista;
}) {
  const oculta = surpresa === 'oculta';
  return (
    // key: quando a surpresa é revelada, capa e título entram de novo com animação
    <div key={oculta ? 'oculta' : titulo} className={`flex items-center gap-[2vw] min-w-0 ${surpresa === 'revelada' ? 'fade-scale' : ''}`}>
      {vinil ? (
        <Vinil url={capaUrl} surpresa={oculta} girando={girando} className="shrink-0 w-[clamp(96px,12vw,240px)]" />
      ) : (
        <Capa
          url={capaUrl}
          surpresa={oculta}
          className="shrink-0 w-[clamp(96px,12vw,240px)] aspect-square rounded-[clamp(16px,1.4vw,28px)] -rotate-[4deg] border-[clamp(4px,0.35vw,7px)] border-white shadow-[0_14px_0_rgba(0,0,0,0.22)]"
        />
      )}
      <div className="min-w-0">
        {rotulo && <p className="text-[clamp(0.7rem,0.9vw,1rem)] font-semibold uppercase tracking-[0.25em] text-white/70 mb-1">{rotulo}</p>}
        {surpresa === 'revelada' && <p className="text-[clamp(0.7rem,0.9vw,1rem)] font-semibold uppercase tracking-[0.25em] text-fuchsia-300 mb-1">Era a música surpresa!</p>}
        {surpresa === 'minha' && <SeloSurpresa />}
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

/** Para quem pediu a surpresa: lembra que só ele está vendo o nome */
export function SeloSurpresa({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-block mb-1 bg-fuchsia-500/25 text-fuchsia-200 font-semibold rounded-full px-2.5 py-0.5 text-[clamp(0.65rem,0.85vw,0.95rem)] ${className}`}>
      Surpresa · só você vê
    </span>
  );
}

/** Cartão grande "Próxima música" que entra deslizando no fim da música */
export function ProximaMusica({ fila, atraso = 2.5 }: { fila: FilaItem[]; atraso?: number }) {
  const prox = fila.find(i => i.status === 'pronto');
  if (!prox) return null;
  return (
    <div
      className="absolute right-[3vw] bottom-[4vh] z-20 flex items-center gap-[1.2vw] bg-zinc-950/70 backdrop-blur-sm rounded-[clamp(20px,1.8vw,36px)] p-[clamp(10px,1vw,20px)] pr-[clamp(20px,2.2vw,44px)] max-w-[44vw] shadow-2xl"
      style={{ animation: `entraDireita 0.8s cubic-bezier(0.22,1,0.36,1) ${atraso}s backwards` }}
    >
      <Vinil url={prox.capaUrl} surpresa={prox.surpresa === 'oculta'} girando className="shrink-0 w-[clamp(64px,6.5vw,130px)]" />
      <div className="min-w-0">
        <p className="font-semibold uppercase tracking-[0.3em] text-emerald-500 text-[clamp(0.7rem,0.9vw,1.05rem)]">Próxima música</p>
        <p className="font-display font-extrabold text-white truncate text-[clamp(1.2rem,2.2vw,2.8rem)] leading-tight">{prox.titulo}</p>
        {prox.artista && <p className="text-white/75 truncate text-[clamp(0.85rem,1.2vw,1.5rem)]">{prox.artista}</p>}
      </div>
    </div>
  );
}

/** "A seguir": próximas músicas (as que ainda estão baixando aparecem com o progresso) */
export function FilaCard({ fila, max = 3, className = '' }: { fila: FilaItem[]; max?: number; className?: string }) {
  const { jobs } = useLive();
  const prontos = fila.filter(i => i.status !== 'erro').slice(0, max);
  const situacao = (item: FilaItem): string | null => {
    if (item.status === 'pronto') return null;
    if (item.status === 'aguardando') return 'Na fila para baixar';
    const job = jobs.find(j => j.id === item.jobId);
    return job?.status === 'rodando' ? `Preparando · ${Math.round(job.progresso)}%` : 'Preparando...';
  };
  return (
    <div className={`bg-white/15 backdrop-blur-sm rounded-[clamp(18px,1.4vw,28px)] p-[clamp(12px,1.1vw,22px)] w-[clamp(220px,20vw,400px)] ${className}`}>
      <h4 className="font-semibold uppercase tracking-[0.25em] text-white text-[clamp(0.65rem,0.8vw,0.95rem)] mb-3">A seguir</h4>
      {prontos.length === 0 ? (
        <p className="text-white/70 text-[clamp(0.8rem,0.95vw,1.1rem)]">Fila vazia. Escolham a próxima!</p>
      ) : (
        <div className="flex flex-col gap-[clamp(8px,0.6vw,12px)]">
          {prontos.map(item => (
            <div key={item.id} className="flex items-center gap-3 min-w-0">
              <Capa url={item.capaUrl} surpresa={item.surpresa === 'oculta'} className="shrink-0 w-[clamp(36px,2.7vw,54px)] aspect-square rounded-[clamp(8px,0.7vw,14px)]" />
              <div className="min-w-0">
                <p className="font-semibold text-white truncate text-[clamp(0.85rem,1vw,1.25rem)] leading-tight">{item.titulo}</p>
                {situacao(item) ? (
                  <p className="text-amber-300 font-semibold truncate text-[clamp(0.7rem,0.8vw,1rem)] flex items-center gap-1">
                    <Loader2 className="w-[1em] h-[1em] animate-spin shrink-0" /> {situacao(item)}
                  </p>
                ) : (
                  item.artista && <p className="text-white/75 truncate text-[clamp(0.7rem,0.8vw,1rem)]">{item.artista}</p>
                )}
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
