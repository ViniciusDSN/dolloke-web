"use client";
import React, { useEffect, useState } from 'react';
import { Mic, Smartphone, TvMinimal } from 'lucide-react';
import type { Modo } from '../types';

// ==========================================
// TV: o único botão da tela. Ninguém controla a TV pelo controle remoto
// (tudo é pelo celular); ele existe para quem abriu o modo TV sem querer.
// Some junto com o ponteiro do mouse quando ele fica parado.
// ==========================================

const OCIOSO_MS = 3000;

/** Esconde o ponteiro (e o botão de modo) depois de uns segundos parado */
export function usePonteiroOcioso(ativo: boolean): boolean {
  const [ocioso, setOcioso] = useState(true);
  useEffect(() => {
    if (!ativo) return;
    let t = 0;
    const mexeu = () => {
      setOcioso(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setOcioso(true), OCIOSO_MS);
    };
    window.addEventListener('pointermove', mexeu);
    window.addEventListener('pointerdown', mexeu);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pointermove', mexeu);
      window.removeEventListener('pointerdown', mexeu);
    };
  }, [ativo]);
  useEffect(() => {
    const raiz = document.documentElement;
    raiz.classList.toggle('tv-ocioso', ativo && ocioso);
    return () => raiz.classList.remove('tv-ocioso');
  }, [ativo, ocioso]);
  return ativo && ocioso;
}

const MODOS = [
  { key: 'tv' as Modo, label: 'TV', icon: TvMinimal },
  { key: 'pc' as Modo, label: 'PC', icon: Mic },
  { key: 'celular' as Modo, label: 'Celular', icon: Smartphone },
];

export default function TrocarModoTV({ onModo }: { onModo: (m: Modo) => void }) {
  const ocioso = usePonteiroOcioso(true);
  const [aberto, setAberto] = useState(false);
  const escondido = ocioso && !aberto;
  return (
    <div
      className={`fixed left-[2vw] bottom-[2vh] z-[1000] transition-opacity duration-300 ${escondido ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
      onMouseLeave={() => setAberto(false)}
    >
      {aberto ? (
        <div className="flex gap-1 bg-zinc-950/85 backdrop-blur-sm rounded-full p-1 shadow-xl">
          {MODOS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => {
                setAberto(false);
                if (key !== 'tv') onModo(key);
              }}
              className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold cursor-pointer ${key === 'tv' ? 'bg-white/20 text-white' : 'text-white/75 hover:bg-white/15 hover:text-white'}`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      ) : (
        <button
          onClick={() => setAberto(true)}
          className="flex items-center gap-1.5 bg-zinc-950/70 backdrop-blur-sm text-white/80 hover:text-white rounded-full px-4 py-2 text-sm font-semibold cursor-pointer shadow-xl"
          title="Trocar o modo deste aparelho"
        >
          <TvMinimal className="w-4 h-4" /> Modo TV
        </button>
      )}
    </div>
  );
}
