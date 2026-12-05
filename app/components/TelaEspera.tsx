"use client";
import React, { useCallback, useEffect, useState } from 'react';
import { Crown, Maximize, Smartphone, User } from 'lucide-react';
import type { FilaItem, HistoricoItem } from '../types';
import { api } from '@/lib/client/api';
import { canal } from '@/lib/client/live';
import { musicasDaNoite, rankingDaNoite } from '@/lib/shared/ranking';
import { Capa, FilaCard, FundoCapa } from './Palco';

// ==========================================
// TELA DE ESPERA (TV sem música tocando)
// Como entrar pelo celular, ranking da noite e o que já foi cantado.
// ==========================================

const pts = (n: number) => Math.round(n).toLocaleString('pt-BR');

/** Histórico do servidor, recarregado quando uma música termina */
export function useHistorico(limite = 60): HistoricoItem[] {
  const [itens, setItens] = useState<HistoricoItem[]>([]);
  const carregar = useCallback(() => {
    api.historico
      .listar(limite)
      .then(l => Array.isArray(l) && setItens(l))
      .catch(() => {});
  }, [limite]);
  useEffect(() => {
    carregar();
    return canal.on('history', carregar);
  }, [carregar]);
  return itens;
}

/** Ranking da noite (cartão), usado na TV e na central do PC */
export function RankingNoite({ historico, grande = false, max = 5 }: { historico: HistoricoItem[]; grande?: boolean; max?: number }) {
  const ranking = rankingDaNoite(historico).slice(0, max);
  if (!ranking.length) return null;
  return (
    <div className={grande ? 'bg-white/15 backdrop-blur-sm rounded-[clamp(18px,calc(var(--u)*1.6),32px)] p-[clamp(16px,calc(var(--u)*1.6),32px)]' : 'bg-zinc-900/70 backdrop-blur-sm rounded-4xl md:rounded-[2.5rem] p-5 md:p-8 border border-zinc-800 shadow-xl'}>
      <h2 className={`font-display font-extrabold text-white flex items-center gap-2 ${grande ? 'text-[clamp(1.2rem,calc(var(--u)*1.8),2.2rem)] mb-[1.5vh]' : 'text-lg md:text-xl mb-4'}`}>
        <Crown className={grande ? 'w-[1.1em] h-[1.1em] text-emerald-500' : 'w-5 h-5 text-emerald-500'} /> Ranking da noite
      </h2>
      <ol className={`flex flex-col ${grande ? 'gap-[1.2vh]' : 'gap-2.5'}`}>
        {ranking.map((r, i) => (
          <li key={r.nome} className="flex items-center gap-3 min-w-0">
            <span className={`font-display font-extrabold tabular-nums w-[1.6em] text-center ${i === 0 ? 'text-emerald-500' : 'text-white/60'} ${grande ? 'text-[clamp(1.1rem,calc(var(--u)*1.6),2rem)]' : 'text-base'}`}>{i + 1}</span>
            <div className={`shrink-0 rounded-full overflow-hidden bg-zinc-700 flex items-center justify-center ${grande ? 'w-[clamp(36px,calc(var(--u)*3),60px)] aspect-square' : 'w-9 h-9'}`}>
              {r.fotoUrl ? <img src={r.fotoUrl} alt="" className="w-full h-full object-cover" /> : <User className="w-1/2 h-1/2 text-zinc-300" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className={`font-semibold text-white truncate ${grande ? 'text-[clamp(1rem,calc(var(--u)*1.4),1.7rem)]' : 'text-sm'}`}>{r.nome}</p>
              <p className={`text-white/60 ${grande ? 'text-[clamp(0.75rem,calc(var(--u)*0.95),1.1rem)]' : 'text-xs'}`}>
                {r.musicas} {r.musicas === 1 ? 'música' : 'músicas'}{r.pct != null ? ` · média ${r.pct}%` : ''}
              </p>
            </div>
            <span className={`font-display font-extrabold tabular-nums text-white ${grande ? 'text-[clamp(1.1rem,calc(var(--u)*1.6),2rem)]' : 'text-sm'}`}>{pts(r.total)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Tela cheia sem teclado (controle da TV): some quando já está em tela cheia ou o navegador não deixa */
function BotaoTelaCheia() {
  const [cheia, setCheia] = useState(true); // escondido até saber (evita piscar no primeiro quadro)
  useEffect(() => {
    const ver = () => setCheia(!!document.fullscreenElement || !document.fullscreenEnabled);
    ver();
    document.addEventListener('fullscreenchange', ver);
    return () => document.removeEventListener('fullscreenchange', ver);
  }, []);
  if (cheia) return null;
  return (
    <button
      onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}
      className="bg-white/15 hover:bg-white/25 text-white font-semibold rounded-full px-[calc(var(--u)*1.6)] py-[1.2vh] text-[clamp(0.9rem,calc(var(--u)*1.2),1.4rem)] cursor-pointer flex items-center gap-2"
    >
      <Maximize className="w-[1.1em] h-[1.1em]" /> Tela cheia
    </button>
  );
}

export default function TelaEspera({ fila, onCantar, onAbrirBusca }: { fila: FilaItem[]; onCantar: () => void; onAbrirBusca: () => void }) {
  const historico = useHistorico();
  const [enderecos, setEnderecos] = useState<string[]>([]);
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/endereco')
      .then(r => r.json())
      .then(d => {
        if (Array.isArray(d.enderecos)) setEnderecos(d.enderecos);
        if (typeof d.qr === 'string') setQr(d.qr);
      })
      .catch(() => {});
  }, []);

  const noite = musicasDaNoite(historico);
  // músicas mais cantadas na noite
  const contagem = new Map<string, { titulo: string; capaUrl: string | null; n: number }>();
  for (const h of noite) {
    const c = contagem.get(h.songId) ?? { titulo: h.titulo, capaUrl: h.capaUrl, n: 0 };
    c.n += 1;
    contagem.set(h.songId, c);
  }
  const maisCantadas = [...contagem.values()].sort((a, b) => b.n - a.n).slice(0, 4);
  const temFila = fila.some(i => i.status === 'pronto');

  return (
    // --u: unidade que encolhe pela largura OU pela altura (janela baixa, fora da tela cheia, também cabe)
    <div className="h-dvh w-full relative overflow-hidden text-white" style={{ '--u': 'min(1vw, 1.9vh)' } as React.CSSProperties}>
      <FundoCapa capaUrl={null} />
      <div className="relative z-10 h-full flex flex-col px-[calc(var(--u)*4)] pt-[4vh] pb-[4vh] gap-[3vh]">
        <div className="flex items-start justify-between gap-6">
          <div>
            <h1 className="font-display font-extrabold text-emerald-500 text-[clamp(2.5rem,calc(var(--u)*6),7rem)] leading-none drop-shadow-[0_5px_0_rgba(40,8,80,0.55)]">DOLLOKE</h1>
            <p className="mt-2 text-white/80 font-semibold text-[clamp(1rem,calc(var(--u)*1.6),2rem)]">
              {temFila
                ? 'Tudo pronto para a próxima!'
                : fila.some(i => i.status === 'processando' || i.status === 'aguardando')
                  ? 'Preparando a próxima música...'
                  : 'Escolham a próxima música pelo celular ou pela busca.'}
            </p>
            <div className="mt-[2vh] flex flex-wrap gap-3">
              {temFila && (
                <button onClick={onCantar} className="bg-emerald-500 text-zinc-950 font-display font-extrabold uppercase tracking-wider rounded-full px-[calc(var(--u)*2)] py-[1.2vh] text-[clamp(1rem,calc(var(--u)*1.4),1.7rem)] shadow-[0_8px_0_rgba(0,0,0,0.25)] hover:scale-105 active:translate-y-1 transition-transform cursor-pointer">
                  Cantar agora
                </button>
              )}
              <button onClick={onAbrirBusca} className="bg-white/15 hover:bg-white/25 text-white font-semibold rounded-full px-[calc(var(--u)*1.6)] py-[1.2vh] text-[clamp(0.9rem,calc(var(--u)*1.2),1.4rem)] cursor-pointer">
                Buscar músicas
              </button>
              <BotaoTelaCheia />
            </div>
          </div>
          <FilaCard fila={fila} />
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-[calc(var(--u)*3)] items-start">
          <div className="flex flex-col gap-[3vh]">
            {enderecos[0] && (
              <div className="bg-white/15 backdrop-blur-sm rounded-[clamp(18px,calc(var(--u)*1.6),32px)] p-[clamp(16px,calc(var(--u)*1.6),32px)] flex items-center gap-[calc(var(--u)*1.5)]">
                {qr ? (
                  // SVG gerado pelo próprio servidor (biblioteca qrcode), sem nada vindo de fora
                  <div className="shrink-0 w-[clamp(110px,calc(var(--u)*10),200px)] aspect-square rounded-[clamp(10px,calc(var(--u)*0.9),18px)] overflow-hidden bg-white [&>svg]:w-full [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: qr }} />
                ) : (
                  <Smartphone className="w-[clamp(36px,calc(var(--u)*3.5),70px)] h-[clamp(36px,calc(var(--u)*3.5),70px)] text-emerald-500 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-white/75 font-semibold uppercase tracking-[0.2em] text-[clamp(0.7rem,calc(var(--u)*0.9),1.05rem)]">Entre pelo celular</p>
                  {qr && <p className="text-white/70 text-[clamp(0.75rem,calc(var(--u)*0.95),1.1rem)] mb-1">aponte a câmera ou digite:</p>}
                  <p className="font-display font-extrabold text-[clamp(1.2rem,calc(var(--u)*2.2),2.8rem)] break-all leading-tight">{enderecos[0].replace(/^https?:\/\//, '')}</p>
                  <p className="text-white/60 text-[clamp(0.75rem,calc(var(--u)*0.95),1.1rem)] mt-1">no navegador, na mesma rede Wi-Fi</p>
                </div>
              </div>
            )}
          </div>
          {/* ranking e "já cantadas" juntos à direita: as duas colunas ficam com alturas parecidas */}
          <div className="flex flex-col gap-[3vh] min-h-0 overflow-hidden">
            <RankingNoite historico={historico} grande />
            {maisCantadas.length > 0 && (
              <div className="bg-white/15 backdrop-blur-sm rounded-[clamp(18px,calc(var(--u)*1.6),32px)] p-[clamp(16px,calc(var(--u)*1.6),32px)]">
                <h2 className="font-display font-extrabold text-[clamp(1.2rem,calc(var(--u)*1.8),2.2rem)] mb-[1.5vh]">Já cantadas hoje</h2>
                <div className="flex flex-col gap-[1.2vh]">
                  {maisCantadas.map(m => (
                    <div key={m.titulo} className="flex items-center gap-3 min-w-0">
                      <Capa url={m.capaUrl} className="shrink-0 w-[clamp(36px,calc(var(--u)*3),60px)] aspect-square rounded-[clamp(8px,calc(var(--u)*0.7),14px)]" />
                      <p className="font-semibold truncate flex-1 text-[clamp(1rem,calc(var(--u)*1.4),1.7rem)]">{m.titulo}</p>
                      {m.n > 1 && <span className="text-white/70 font-semibold text-[clamp(0.8rem,calc(var(--u)*1.1),1.3rem)]">{m.n}x</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
