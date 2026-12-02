"use client";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MotorAudio } from '@/lib/client/motorAudio';
import { api } from '@/lib/client/api';
import { formatTime, gerarLrc } from '@/lib/shared/lyrics';
import type { LetraData } from '../types';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import { avisar } from '@/lib/client/aviso';

// ==========================================
// EDITOR DE SINCRONIA
// Toca a música e você marca o começo de cada linha (espaço ou o botão).
// Ao salvar, o alinhador acerta as palavras dentro de cada linha.
// ==========================================

interface Props {
  songId: string;
  titulo: string;
  onClose: () => void;
  onSalvo?: () => void;
}

interface Linha {
  t: number | null;
  text: string;
}

function paraLinhas(l: LetraData | null): Linha[] {
  if (!l) return [];
  if (l.linhas.length) {
    const off = l.offset || 0;
    return l.linhas.map(x => ({ t: Math.max(0, Math.round((x.t + off) * 100) / 100), text: x.text }));
  }
  if (l.textoPlano) {
    return l.textoPlano
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean)
      .map(text => ({ t: null, text }));
  }
  return [];
}

/** Preenche linhas sem tempo por interpolação e garante a ordem crescente */
function completar(linhas: Linha[], duracao: number): { t: number; text: string }[] {
  const t = linhas.map(l => l.t);
  const conhecidas = t.map((x, i) => (x == null ? -1 : i)).filter(i => i >= 0);
  const out = linhas.map((l, i) => {
    if (l.t != null) return l.t;
    const ant = [...conhecidas].reverse().find(j => j < i);
    const prox = conhecidas.find(j => j > i);
    if (ant != null && prox != null) return t[ant]! + ((t[prox]! - t[ant]!) * (i - ant)) / (prox - ant);
    if (ant != null) return Math.min(duracao || Infinity, t[ant]! + 3 * (i - ant));
    if (prox != null) return Math.max(0, t[prox]! - 3 * (prox - i));
    return 3 * i;
  });
  for (let i = 1; i < out.length; i++) if (out[i] < out[i - 1] + 0.1) out[i] = out[i - 1] + 0.1;
  return linhas.map((l, i) => ({ t: Math.round(out[i] * 100) / 100, text: l.text }));
}

export default function EditorSincronia({ songId, titulo, onClose, onSalvo }: Props) {
  const motorRef = useRef<MotorAudio | null>(null);
  // espelho do estado do motor (o motor avisa quando muda)
  const [info, setInfo] = useState<{ estado: MotorAudio['estado'] | null; tocando: boolean; progresso: number; duracao: number }>({
    estado: null,
    tocando: false,
    progresso: 0,
    duracao: 0,
  });
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregandoLetra, setCarregandoLetra] = useState(true);
  const [prox, setProx] = useState(0);
  const [atual, setAtual] = useState(-1);
  const [guia, setGuia] = useState(true);
  const [alinhar, setAlinhar] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [mudou, setMudou] = useState(false);
  const tempoRef = useRef<HTMLSpanElement>(null);
  const linhaRefs = useRef<(HTMLDivElement | null)[]>([]);
  const linhasRef = useRef(linhas);
  useEffect(() => {
    linhasRef.current = linhas;
  }, [linhas]);

  useEffect(() => {
    const m = new MotorAudio();
    motorRef.current = m;
    m.onEstado = () => setInfo({ estado: m.estado, tocando: m.tocando, progresso: m.progresso, duracao: m.duracao });
    const base = `/api/media/${encodeURIComponent(songId)}`;
    m.carregar(`${base}/instrumental`, `${base}/vocal`);
    api.letra
      .obter(songId)
      .then(l => setLinhas(paraLinhas(l)))
      .finally(() => setCarregandoLetra(false));
    return () => {
      m.onEstado = null;
      m.descarregar();
      m.ctx.close().catch(() => {});
      motorRef.current = null;
    };
  }, [songId]);

  const pronto = info.estado === 'pronto';

  useEffect(() => {
    motorRef.current?.aplicarVolumes({ geral: 1, inst: 0.8, voc: 1, vocAtivo: guia, normalizacao: 1 });
  }, [guia, pronto]);

  // tempo na tela e linha que está tocando
  useEffect(() => {
    let raf = 0;
    let ultimo = 0;
    const passo = (agora: number) => {
      raf = requestAnimationFrame(passo);
      if (agora - ultimo < 66) return;
      ultimo = agora;
      const m = motorRef.current;
      if (!m) return;
      const pos = m.posicaoOuvida();
      if (tempoRef.current) tempoRef.current.textContent = `${formatTime(pos)} / ${formatTime(m.duracao)}`;
      const ls = linhasRef.current;
      let i = -1;
      for (let k = 0; k < ls.length; k++) {
        const t = ls[k].t;
        if (t != null && t <= pos) i = k;
      }
      setAtual(a => (a === i ? a : i));
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, []);

  const alternar = useCallback(() => {
    const m = motorRef.current;
    if (!m || m.estado !== 'pronto') return;
    m.liberar();
    if (m.tocando) m.pausar();
    else m.tocar();
  }, []);

  const tocarDe = useCallback((t: number) => {
    const m = motorRef.current;
    if (!m || m.estado !== 'pronto') return;
    m.liberar();
    m.tocar(Math.max(0, t));
  }, []);

  const proxRef = useRef(prox);
  useEffect(() => {
    proxRef.current = prox;
  }, [prox]);
  const marcar = useCallback(() => {
    const m = motorRef.current;
    if (!m || m.estado !== 'pronto') return;
    const p = proxRef.current;
    if (p >= linhasRef.current.length) return;
    const pos = Math.round(m.posicaoOuvida() * 100) / 100;
    setLinhas(ls => ls.map((l, i) => (i === p ? { ...l, t: pos } : l)));
    setMudou(true);
    proxRef.current = p + 1; // dois toques rápidos marcam duas linhas
    setProx(p + 1);
    linhaRefs.current[p + 1]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, []);

  const ajustar = (i: number, d: number) => {
    setLinhas(ls => ls.map((l, k) => (k === i && l.t != null ? { ...l, t: Math.max(0, Math.round((l.t + d) * 100) / 100) } : l)));
    setMudou(true);
  };

  // teclado: espaço marca, P toca/pausa, setas escolhem a próxima linha
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === ' ') {
        e.preventDefault();
        marcar();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        alternar();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setProx(p => Math.max(0, p - 1));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setProx(p => Math.min(linhasRef.current.length, p + 1));
      } else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [marcar, alternar, onClose]);

  const salvar = async () => {
    if (!linhas.length) return;
    setSalvando(true);
    const lrc = gerarLrc(completar(linhas, info.duracao || 0));
    const r = await api.letra.salvar(songId, lrc, alinhar).catch(() => null);
    setSalvando(false);
    if (!r?.ok) {
      avisar(r?.erro || 'Não foi possível salvar a letra.');
      return;
    }
    onSalvo?.();
    onClose();
  };

  const fechar = () => {
    if (mudou && !confirm('Sair sem salvar as marcações?')) return;
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[400] bg-black/90 backdrop-blur-sm flex items-center justify-center p-3 md:p-6">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl w-full max-w-2xl h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* topo */}
        <div className="p-4 md:p-5 border-b border-zinc-800 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-emerald-500 uppercase tracking-[0.25em]">Sincronizar letra</p>
            <h3 className="text-base md:text-lg font-bold text-white truncate">{titulo}</h3>
          </div>
          <button onClick={fechar} className="p-2 text-zinc-500 hover:text-white cursor-pointer" title="Fechar (Esc)">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* controles */}
        <div className="px-4 md:px-5 py-3 border-b border-zinc-800 flex flex-wrap items-center gap-2.5">
          <button
            onClick={alternar}
            disabled={!pronto}
            className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center disabled:opacity-40 cursor-pointer"
            title="Tocar / pausar (P)"
          >
            {info.tocando ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>
          <button
            onClick={() => {
              tocarDe(0);
              setProx(0);
            }}
            disabled={!pronto}
            className="h-10 px-3 rounded-full bg-zinc-800 text-zinc-300 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            title="Voltar ao início e marcar tudo de novo"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Do início
          </button>
          <span ref={tempoRef} className="text-xs font-mono font-bold text-zinc-400 ml-1">
            0:00 / 0:00
          </span>
          <label className="ml-auto flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-400 cursor-pointer select-none">
            <input type="checkbox" checked={guia} onChange={e => setGuia(e.target.checked)} className="w-4 h-4 accent-indigo-500" />
            Voz guia
          </label>
        </div>

        {!pronto && (
          <div className="px-5 py-2 text-xs font-bold text-zinc-500">
            {info.estado === 'erro' ? 'Não foi possível carregar o áudio.' : `Carregando a música... ${Math.round((info.progresso || 0) * 100)}%`}
          </div>
        )}

        {/* linhas */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-3 md:px-4 py-3 flex flex-col gap-1.5">
          {carregandoLetra && <p className="text-zinc-500 text-sm font-bold p-4">Carregando a letra...</p>}
          {!carregandoLetra && linhas.length === 0 && (
            <p className="text-zinc-500 text-sm font-bold p-4">Esta música não tem letra. Cole uma letra primeiro (em &quot;Colar letra&quot;).</p>
          )}
          {linhas.map((l, i) => {
            const fora = i > 0 && l.t != null && linhas[i - 1].t != null && l.t < linhas[i - 1].t!;
            return (
              <div
                key={i}
                ref={el => {
                  linhaRefs.current[i] = el;
                }}
                onClick={() => setProx(i)}
                className={`flex items-center gap-2 rounded-xl px-2.5 py-2 border cursor-pointer ${
                  i === prox ? 'border-emerald-500/70 bg-emerald-500/10' : i === atual ? 'border-zinc-600 bg-zinc-800/60' : 'border-transparent hover:bg-zinc-800/40'
                }`}
              >
                <button
                  onClick={e => {
                    e.stopPropagation();
                    if (l.t != null) tocarDe(l.t - 1.5);
                  }}
                  className={`w-16 shrink-0 text-left text-xs font-mono font-bold ${l.t == null ? 'text-zinc-600' : fora ? 'text-red-400' : 'text-zinc-300 hover:text-white'}`}
                  title="Ouvir a partir daqui"
                >
                  {l.t == null ? '--:--' : `${formatTime(l.t)}.${String(Math.floor(((l.t % 1) * 10) + 1e-6))}`}
                </button>
                <div className="flex shrink-0">
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      ajustar(i, -0.1);
                    }}
                    className="w-6 h-6 rounded-md text-zinc-500 hover:text-white hover:bg-zinc-700 text-xs font-bold cursor-pointer"
                    title="0,1 s mais cedo"
                  >
                    −
                  </button>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      ajustar(i, 0.1);
                    }}
                    className="w-6 h-6 rounded-md text-zinc-500 hover:text-white hover:bg-zinc-700 text-xs font-bold cursor-pointer"
                    title="0,1 s mais tarde"
                  >
                    +
                  </button>
                </div>
                <p className={`text-sm font-bold leading-snug ${i === atual ? 'text-white' : 'text-zinc-400'}`}>{l.text}</p>
              </div>
            );
          })}
        </div>

        {/* rodapé */}
        <div className="p-4 md:p-5 border-t border-zinc-800 flex flex-col gap-3">
          <button
            onClick={marcar}
            disabled={!pronto || prox >= linhas.length}
            className="w-full py-4 rounded-2xl bg-emerald-500 text-black font-bold text-base uppercase tracking-wider disabled:opacity-40 active:scale-[0.98] transition-transform cursor-pointer"
          >
            {prox >= linhas.length ? 'Todas marcadas' : `Marcar linha ${prox + 1} (espaço)`}
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-bold text-zinc-400 cursor-pointer select-none flex-1 min-w-[200px]">
              <input type="checkbox" checked={alinhar} onChange={e => setAlinhar(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
              Depois acertar palavra por palavra (automático, leva ~1 min)
            </label>
            <button onClick={fechar} className="px-5 py-3 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer">
              Cancelar
            </button>
            <button
              onClick={salvar}
              disabled={salvando || !linhas.length}
              className="px-6 py-3 rounded-xl bg-white text-black text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              {salvando ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
          <p className="text-xs text-zinc-500 leading-snug">
            Aperte espaço quando cada linha começar a ser cantada. Clique numa linha para marcar a partir dela; clique no tempo para ouvir dali.
          </p>
        </div>
      </div>
    </div>
  );
}
