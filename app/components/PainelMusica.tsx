"use client";
import React, { useEffect, useState } from 'react';
import { Loader2, Search, TriangleAlert } from 'lucide-react';
import type { BibliotecaItem, LetraData, LrcResult } from '../types';
import { api, type Etapa } from '@/lib/client/api';
import { useLive } from '@/lib/client/live';

// ==========================================
// LETRA E REPROCESSAMENTO DE UMA MÚSICA (dentro do "Editar música")
// ==========================================

interface Props {
  item: BibliotecaItem;
  onAbrirEditor: () => void;
}

const TIPO_LETRA: Record<string, { txt: string; cor: string }> = {
  palavra: { txt: 'Por palavra', cor: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' },
  linha: { txt: 'Por linha', cor: 'text-sky-400 border-sky-500/30 bg-sky-500/10' },
  texto: { txt: 'Sem tempo', cor: 'text-amber-400 border-amber-500/30 bg-amber-500/10' },
  nenhuma: { txt: 'Sem letra', cor: 'text-zinc-400 border-zinc-600 bg-zinc-800' },
};

const STATUS: Record<string, string> = {
  ok: 'conferida com a voz',
  suspeita: 'pode ser de outra versão',
  transcrita: 'transcrita pelo Whisper',
};

/** primeira linha cantada (sem tempos nem marcações tipo [Verse 1]) para reconhecer a letra */
function primeiraLinha(lrc: string | null): string {
  return (
    (lrc || '')
      .split('\n')
      .map(l => l.replace(/\[[^\]]*\]/g, '').trim())
      .find(Boolean) || ''
  );
}

const ETAPAS: { v: Etapa; nome: string }[] = [
  { v: 'notas', nome: 'Notas' },
  { v: 'letra', nome: 'Letra' },
  { v: 'volume', nome: 'Volume' },
  { v: 'separar', nome: 'Separar (lento)' },
];

export default function PainelMusica({ item, onAbrirEditor }: Props) {
  const { jobs } = useLive();
  const [letra, setLetra] = useState<LetraData | null>(null);
  const [colando, setColando] = useState(false);
  const [texto, setTexto] = useState('');
  const [etapas, setEtapas] = useState<Etapa[]>(['notas', 'letra']);
  const [msg, setMsg] = useState('');
  // busca de outra letra no lrclib (troca só a letra, sem baixar a música de novo)
  const [buscando, setBuscando] = useState(false);
  const [termo, setTermo] = useState('');
  const [achadas, setAchadas] = useState<LrcResult[] | null>(null);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    api.letra.obter(item.id).then(setLetra).catch(() => {});
  }, [item.id]);

  const job = jobs.find(j => j.songId === item.id && (j.status === 'fila' || j.status === 'rodando'));
  const tipo = TIPO_LETRA[item.letra] ?? TIPO_LETRA.nenhuma;
  const offset = letra?.offset || 0;

  const mudarAtraso = async (d: number) => {
    const novo = Math.round((offset + d) * 100) / 100;
    setLetra(l => (l ? { ...l, offset: novo } : l));
    const r = await api.letra.atraso(item.id, novo).catch(() => null);
    if (r?.letra) setLetra(r.letra);
  };

  const salvarColada = async () => {
    if (!texto.trim()) return;
    const r = await api.letra.salvar(item.id, texto, true).catch(() => null);
    if (!r?.ok) {
      setMsg(r?.erro || 'Não foi possível salvar a letra.');
      return;
    }
    setColando(false);
    setTexto('');
    setMsg('Letra salva. O alinhamento automático começou.');
    if (r.letra) setLetra(r.letra);
  };

  const pesquisar = async (q: string) => {
    if (!q.trim()) return;
    setCarregando(true);
    try {
      setAchadas(await api.letra.buscar(q.trim(), item.duracao));
    } catch {
      setAchadas([]);
      setMsg('Não foi possível buscar no lrclib.');
    } finally {
      setCarregando(false);
    }
  };

  const abrirBusca = () => {
    if (buscando) return setBuscando(false);
    const q = [item.titulo, item.artista].filter(Boolean).join(' ');
    setBuscando(true);
    setColando(false);
    setTermo(q);
    setAchadas(null);
    pesquisar(q);
  };

  const usarLetra = async (l: LrcResult) => {
    const lrc = l.syncedLyrics || l.plainLyrics;
    if (!lrc) return;
    const r = await api.letra.salvar(item.id, lrc, true).catch(() => null);
    if (!r?.ok) {
      setMsg(r?.erro || 'Não foi possível trocar a letra.');
      return;
    }
    setBuscando(false);
    setMsg('Letra trocada. O alinhamento automático começou.');
    if (r.letra) setLetra(r.letra);
  };

  const reprocessar = async () => {
    if (!etapas.length) return;
    const r = await api.reprocessar({ songId: item.id, etapas }).catch(() => null);
    setMsg(r?.ok ? 'Reprocessamento na fila.' : r?.erro || 'Não foi possível reprocessar.');
  };

  return (
    <div className="border-t border-zinc-800/80 pt-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">Letra</label>
        <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${tipo.cor}`}>{tipo.txt}</span>
      </div>
      {item.letraStatus && STATUS[item.letraStatus] && (
        <p className={`text-[11px] font-bold -mt-1 ${item.letraStatus === 'suspeita' ? 'text-amber-400' : 'text-zinc-500'}`}>
          {item.letraStatus === 'suspeita' && <TriangleAlert className="inline w-3.5 h-3.5 -mt-0.5 mr-1" />}Letra {STATUS[item.letraStatus]}
        </p>
      )}

      {letra && letra.linhas.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-zinc-400 font-bold flex-1">Atraso da letra</span>
          <button onClick={() => mudarAtraso(-0.1)} className="w-7 h-7 rounded-lg bg-zinc-800 text-zinc-300 font-black cursor-pointer" title="Letra 0,1 s mais cedo">
            −
          </button>
          <span className="text-xs font-mono font-bold text-zinc-200 w-14 text-center">
            {offset >= 0 ? '+' : ''}
            {offset.toFixed(1)} s
          </span>
          <button onClick={() => mudarAtraso(0.1)} className="w-7 h-7 rounded-lg bg-zinc-800 text-zinc-300 font-black cursor-pointer" title="Letra 0,1 s mais tarde">
            +
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={abrirBusca}
          className={`py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wide cursor-pointer ${buscando ? 'bg-emerald-500 text-black' : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'}`}
          title="Procura outra letra no lrclib e troca só a letra"
        >
          Buscar letra
        </button>
        <button
          onClick={() => {
            setColando(c => !c);
            setBuscando(false);
          }}
          className="py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-black uppercase tracking-wide cursor-pointer"
        >
          Colar letra
        </button>
        <button onClick={onAbrirEditor} className="py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-black uppercase tracking-wide cursor-pointer">
          Sincronizar na mão
        </button>
        <button
          onClick={() => api.letra.alinhar(item.id).then(() => setMsg('Alinhamento na fila.'))}
          disabled={item.letra === 'nenhuma'}
          className="py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 text-[10px] font-black uppercase tracking-wide cursor-pointer"
          title="Refaz o alinhamento palavra por palavra"
        >
          Realinhar
        </button>
      </div>

      {buscando && (
        <div className="flex flex-col gap-2">
          <form
            onSubmit={e => {
              e.preventDefault();
              pesquisar(termo);
            }}
            className="flex gap-2"
          >
            <input
              value={termo}
              onChange={e => setTermo(e.target.value)}
              placeholder="Música e artista"
              className="flex-1 min-w-0 bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs text-zinc-100 outline-none"
            />
            <button type="submit" disabled={carregando} className="px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer" title="Buscar">
              {carregando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            </button>
          </form>
          {achadas && !carregando && achadas.length === 0 && <p className="text-[11px] text-zinc-500 font-bold">Nada encontrado. Tente outro termo.</p>}
          {achadas && achadas.length > 0 && (
            <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto custom-scrollbar pr-1">
              {achadas.map(l => {
                const dif = item.duracao ? Math.round(l.duration - item.duracao) : null;
                const perto = dif !== null && Math.abs(dif) <= 3;
                return (
                  <button
                    key={l.id}
                    onClick={() => usarLetra(l)}
                    className="text-left bg-zinc-950/60 border border-zinc-800 hover:border-emerald-500 rounded-xl px-3 py-2 cursor-pointer transition-colors"
                    title="Usar esta letra"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-zinc-200 truncate flex-1">
                        {l.artistName} - {l.trackName}
                      </span>
                      <span className={`text-[10px] font-mono shrink-0 ${perto ? 'text-emerald-400' : 'text-zinc-500'}`}>
                        {Math.floor(l.duration / 60)}:{String(Math.round(l.duration % 60)).padStart(2, '0')}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                      <span className={l.syncedLyrics ? 'text-sky-400' : 'text-amber-400'}>{l.syncedLyrics ? 'Com tempo' : 'Sem tempo'}</span>
                      {' · '}
                      {primeiraLinha(l.syncedLyrics || l.plainLyrics)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {colando && (
        <div className="flex flex-col gap-2">
          <textarea
            value={texto}
            onChange={e => setTexto(e.target.value)}
            placeholder="Cole a letra (com [mm:ss.xx] ou sem tempo; sem tempo o Whisper acha onde cada linha cai)"
            className="w-full h-32 bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-xl p-3 text-xs text-zinc-100 outline-none resize-none custom-scrollbar"
          />
          <button onClick={salvarColada} disabled={!texto.trim()} className="py-2.5 rounded-xl bg-emerald-500 text-black text-[10px] font-black uppercase tracking-wider disabled:opacity-40 cursor-pointer">
            Salvar letra e alinhar
          </button>
        </div>
      )}

      <div className="border-t border-zinc-800/80 pt-3">
        <label className="text-[10px] font-black text-zinc-500 uppercase tracking-widest block mb-2">Reprocessar</label>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 mb-2.5">
          {ETAPAS.map(e => (
            <label key={e.v} className="flex items-center gap-1.5 text-xs font-bold text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={etapas.includes(e.v)}
                onChange={ev => setEtapas(l => (ev.target.checked ? [...l, e.v] : l.filter(x => x !== e.v)))}
                className="w-4 h-4 accent-emerald-500"
              />
              {e.nome}
            </label>
          ))}
        </div>
        <button
          onClick={reprocessar}
          disabled={!etapas.length || !!job}
          className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 text-[10px] font-black uppercase tracking-wider cursor-pointer"
        >
          {job ? (job.status === 'fila' ? 'Na fila...' : `${job.etapa || 'Processando'} · ${Math.round(job.progresso)}%`) : 'Reprocessar esta música'}
        </button>
      </div>

      {msg && <p className="text-[11px] font-bold text-emerald-400">{msg}</p>}
    </div>
  );
}
