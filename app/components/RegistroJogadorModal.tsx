"use client";
import React from 'react';
import { Camera } from 'lucide-react';
import type { Modo, AudioDevice } from '../types';

interface RegistroJogadorModalProps {
  modo: Modo;
  isEditMode?: boolean;
  editingFoto?: string | null;
  tempNome: string;
  onTempNomeChange: (value: string) => void;
  isCapturing: boolean;
  audioDevices: AudioDevice[];
  selectedMic: string;
  onSelectedMicChange: (value: string) => void;
  selectedCanal: 'mix' | 'L' | 'R';
  onSelectedCanalChange: (value: 'mix' | 'L' | 'R') => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onTirarFoto: () => void;
  onCapturar: () => void;
  onRegistrarSemFoto: () => void;
  onCancelarCamera: () => void;
  onClose: () => void;
  /** PC: esquece o cantor salvo neste computador */
  onEsquecer?: () => void;
}

const CANAIS: { v: 'mix' | 'L' | 'R'; nome: string }[] = [
  { v: 'mix', nome: 'Normal' },
  { v: 'L', nome: 'Entrada 1 (esq.)' },
  { v: 'R', nome: 'Entrada 2 (dir.)' },
];

export default function RegistroJogadorModal({
  modo,
  isEditMode = false,
  editingFoto = null,
  tempNome,
  onTempNomeChange,
  isCapturing,
  audioDevices,
  selectedMic,
  onSelectedMicChange,
  selectedCanal,
  onSelectedCanalChange,
  videoRef,
  onTirarFoto,
  onCapturar,
  onRegistrarSemFoto,
  onCancelarCamera,
  onClose,
  onEsquecer,
}: RegistroJogadorModalProps) {
  return (
    <div className="fixed inset-0 z-200 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 md:p-6 font-sans">
      <div className="bg-zinc-900 p-6 md:p-10 rounded-4xl md:rounded-[3rem] border border-zinc-800 w-full max-w-md shadow-2xl text-center fade-scale max-h-[95vh] overflow-y-auto custom-scrollbar">
        <h2 className="text-2xl md:text-3xl font-extrabold mb-6 md:mb-8 text-white">{isEditMode ? 'Editar Perfil' : 'Adicionar Cantor'}</h2>

        {isCapturing ? (
          <div className="flex flex-col gap-4 fade-scale">
            <div className="w-56 h-56 md:w-64 md:h-64 mx-auto rounded-full overflow-hidden border-4 border-emerald-500 mb-2 shadow-[0_0_30px_rgba(255,230,0,0.3)] relative">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover -scale-x-100" />
            </div>
            <button
              onClick={onCapturar}
              className="w-full py-4 md:py-5 bg-emerald-500 text-black rounded-xl md:rounded-2xl font-bold text-lg md:text-xl hover:scale-105 transition-transform shadow-xl cursor-pointer flex items-center justify-center gap-2"
            >
              <Camera className="w-5 h-5" /> CAPTURAR
            </button>
            <button onClick={onCancelarCamera} className="text-zinc-500 font-bold hover:text-white transition-colors cursor-pointer">
              Cancelar Câmera
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4 fade-scale">
            <input
              className="w-full bg-zinc-950 border border-zinc-800 p-4 md:p-5 rounded-xl md:rounded-2xl mb-2 md:mb-4 text-center text-lg md:text-xl font-bold text-white outline-none focus:border-emerald-500 transition-colors"
              value={tempNome}
              onChange={e => onTempNomeChange(e.target.value)}
              placeholder="Nome Artístico"
              maxLength={40}
            />

            {modo === 'pc' && (
              <div className="mb-2 md:mb-4 text-left flex flex-col gap-3">
                <div>
                  <label className="text-[11px] md:text-xs font-bold uppercase text-zinc-500 tracking-widest px-2">Microfone do cantor</label>
                  <select
                    value={selectedMic}
                    onChange={e => onSelectedMicChange(e.target.value)}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 p-3 md:p-4 rounded-xl text-white outline-none focus:border-emerald-500"
                  >
                    {audioDevices.length === 0 && <option value="">Nenhum microfone encontrado</option>}
                    {audioDevices.map(d => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Microfone ${d.deviceId.slice(0, 5)}...`}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] md:text-xs font-bold uppercase text-zinc-500 tracking-widest px-2">Canal</label>
                  <div className="grid grid-cols-3 gap-2 mt-1">
                    {CANAIS.map(c => (
                      <button
                        key={c.v}
                        type="button"
                        onClick={() => onSelectedCanalChange(c.v)}
                        className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                          selectedCanal === c.v ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400' : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                        }`}
                      >
                        {c.nome}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-zinc-500 mt-1.5 px-1 leading-snug">
                    Interface com dois microfones no mesmo cabo USB? Escolha a entrada de cada cantor para a pontuação não misturar as vozes.
                  </p>
                </div>
              </div>
            )}

            <button
              onClick={onTirarFoto}
              className="w-full py-4 md:py-5 bg-indigo-600 text-white rounded-xl md:rounded-2xl font-bold text-base md:text-lg hover:scale-105 transition-transform shadow-xl cursor-pointer flex items-center justify-center gap-2"
            >
              <Camera className="w-5 h-5" /> {isEditMode ? 'ALTERAR FOTO' : 'TIRAR FOTO'}
            </button>
            {isEditMode && editingFoto && (
              <div className="w-full flex items-center justify-center">
                <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-zinc-700">
                  <img src={editingFoto} className="w-full h-full object-cover" alt="Foto atual" />
                </div>
              </div>
            )}
            <button
              onClick={onRegistrarSemFoto}
              className="w-full py-4 md:py-5 bg-zinc-800 text-zinc-300 hover:text-white rounded-xl md:rounded-2xl font-bold text-base md:text-lg transition-colors cursor-pointer"
            >
              {isEditMode ? 'SALVAR PERFIL' : 'CANTAR SEM FOTO'}
            </button>
            {isEditMode && onEsquecer && (
              <button onClick={onEsquecer} className="text-red-400/80 hover:text-red-400 text-xs font-bold cursor-pointer">
                Esquecer este cantor neste PC
              </button>
            )}
            <button onClick={onClose} className="mt-2 md:mt-4 text-zinc-600 font-bold hover:text-zinc-400 cursor-pointer">
              Cancelar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
