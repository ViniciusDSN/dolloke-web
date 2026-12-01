"use client";
import React, { useEffect, useState } from 'react';
import type { BibliotecaItem, LetraData } from '../types';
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
          {item.letraStatus === 'suspeita' ? '⚠ ' : ''}Letra {STATUS[item.letraStatus]}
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

      <div className="grid grid-cols-3 gap-2">
        <button onClick={onAbrirEditor} className="py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-black uppercase tracking-wide cursor-pointer">
          Sincronizar na mão
        </button>
        <button onClick={() => setColando(c => !c)} className="py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-black uppercase tracking-wide cursor-pointer">
          Colar letra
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
