"use client";
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import type { AppConfig, Dificuldade } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';
import { api, type Etapa } from '@/lib/client/api';
import { X } from 'lucide-react';

interface Props {
  config: AppConfig;
  filaActions: FilaActions;
  onClose: () => void;
}

const DIFICULDADES: { v: Dificuldade; nome: string; dica: string }[] = [
  { v: 'facil', nome: 'Fácil', dica: '±1,5 semitom' },
  { v: 'normal', nome: 'Normal', dica: '±1 semitom' },
  { v: 'dificil', nome: 'Difícil', dica: '±0,6 semitom' },
];

const ETAPAS: { v: Etapa; nome: string; dica: string }[] = [
  { v: 'notas', nome: 'Gabarito de notas', dica: 'notas com início e fim (pontuação nova)' },
  { v: 'letra', nome: 'Letra por palavra', dica: 'alinha a letra na voz e confere com o Whisper' },
  { v: 'volume', nome: 'Volume e formato', dica: 'mede o volume e converte WAV em MP3' },
  { v: 'separar', nome: 'Separar de novo', dica: 'lento: refaz voz e instrumental com o modelo atual' },
];

function Chave({ ligado, onChange, titulo, dica }: { ligado: boolean; onChange: (v: boolean) => void; titulo: string; dica?: string }) {
  return (
    <label className="flex items-center justify-between gap-4 py-3 cursor-pointer select-none">
      <div>
        <p className="text-sm font-bold text-zinc-200">{titulo}</p>
        {dica && <p className="text-xs text-zinc-500 leading-snug">{dica}</p>}
      </div>
      <input type="checkbox" checked={ligado} onChange={e => onChange(e.target.checked)} className="sr-only" />
      <span className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${ligado ? 'bg-emerald-500' : 'bg-zinc-700'}`}>
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${ligado ? 'translate-x-5' : ''}`} />
      </span>
    </label>
  );
}

function Deslizante({ titulo, dica, valor, onCommit }: { titulo: string; dica: string; valor: number; onCommit: (v: number) => void }) {
  const [v, setV] = useState(valor);
  return (
    <div className="py-3">
      <div className="flex justify-between items-baseline">
        <p className="text-sm font-bold text-zinc-200">{titulo}</p>
        <span className="text-xs font-mono font-bold text-zinc-300">{v} ms</span>
      </div>
      <p className="text-xs text-zinc-500 leading-snug mb-2">{dica}</p>
      <input
        type="range" min="0" max="600" step="10" value={v}
        onChange={e => setV(parseInt(e.target.value, 10))}
        onPointerUp={() => onCommit(v)}
        onKeyUp={() => onCommit(v)}
        className="w-full accent-emerald-500"
      />
    </div>
  );
}

export default function ConfigModal({ config, filaActions, onClose }: Props) {
  const [etapas, setEtapas] = useState<Etapa[]>(['notas', 'letra', 'volume']);
  const [msgReproc, setMsgReproc] = useState('');
  const set = (patch: Partial<AppConfig>) => filaActions.setConfig(patch);

  const reprocessarTudo = async () => {
    if (!etapas.length) return;
    const lenta = etapas.includes('separar');
    if (!confirm(`Reprocessar a biblioteca inteira${lenta ? ' (incluindo separar de novo, que demora bastante)' : ''}? Roda em segundo plano, uma música por vez.`)) return;
    const r = await api.reprocessar({ todas: true, etapas }).catch(() => null);
    setMsgReproc(r?.ok ? `${r.total ?? 0} músicas na fila de processamento.` : r?.erro || 'Não foi possível iniciar.');
  };

  // portal no body: o pai tem backdrop-filter, que prende o `fixed` dentro dele
  return createPortal(
    <div className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-zinc-900 border border-zinc-800 rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto custom-scrollbar p-6 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xl font-extrabold text-white">Configurações</h2>
          <button onClick={onClose} className="p-2 text-zinc-500 hover:text-white cursor-pointer" title="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="divide-y divide-zinc-800">
          <Chave ligado={config.scoringEnabled} onChange={v => set({ scoringEnabled: v })} titulo="Pontuação" dica="Os celulares escutam e pontuam; o som sai pelos microfones de mesa." />

          <div className="py-3">
            <p className="text-sm font-bold text-zinc-200 mb-2">Dificuldade</p>
            <div className="grid grid-cols-3 gap-2">
              {DIFICULDADES.map(d => (
                <button
                  key={d.v}
                  onClick={() => set({ dificuldade: d.v })}
                  className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                    config.dificuldade === d.v ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400' : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {d.nome}
                  <span className="block text-[11px] font-bold opacity-70 mt-0.5">{d.dica}</span>
                </button>
              ))}
            </div>
          </div>

          <Chave ligado={config.graficoAoVivo} onChange={v => set({ graficoAoVivo: v })} titulo="Gráfico de afinação ao vivo" dica="Notas da música e a voz de cada cantor na TV (leve: 30 quadros por segundo)." />
          <Chave ligado={config.normalizarVolume} onChange={v => set({ normalizarVolume: v })} titulo="Igualar o volume entre músicas" dica="Usa o volume medido de cada música (-14 LUFS). Desligue se não gostar." />

          <Deslizante
            titulo="Atraso padrão do celular"
            dica="Ponto de partida para celulares novos; cada celular ajusta o seu na tela dele."
            valor={config.latencyCelular}
            onCommit={v => set({ latencyCelular: v })}
          />
          <Deslizante
            titulo="Atraso dos microfones do PC"
            dica="Compensa o atraso da placa de som na pontuação dos microfones ligados no PC."
            valor={config.latencyPC}
            onCommit={v => set({ latencyPC: v })}
          />

          <div className="py-3">
            <p className="text-sm font-bold text-zinc-200">Reprocessar a biblioteca</p>
            <p className="text-xs text-zinc-500 leading-snug mb-2">Atualiza as músicas antigas para o processamento novo, sem baixar de novo.</p>
            <div className="flex flex-col gap-1.5 mb-3">
              {ETAPAS.map(e => (
                <label key={e.v} className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={etapas.includes(e.v)}
                    onChange={ev => setEtapas(l => (ev.target.checked ? [...l, e.v] : l.filter(x => x !== e.v)))}
                    className="mt-0.5 w-4 h-4 accent-emerald-500"
                  />
                  <span className="text-xs text-zinc-300 font-bold">
                    {e.nome} <span className="text-zinc-500 font-medium">· {e.dica}</span>
                  </span>
                </label>
              ))}
            </div>
            <button
              onClick={reprocessarTudo}
              disabled={!etapas.length}
              className="w-full py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Reprocessar todas
            </button>
            {msgReproc && <p className="text-xs text-emerald-400 font-bold mt-2">{msgReproc}</p>}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
