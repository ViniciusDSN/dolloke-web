"use client";
import React from 'react';

interface LetraManualModalProps {
  manualLyrics: string;
  onLyricsChange: (value: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export default function LetraManualModal({ manualLyrics, onLyricsChange, onConfirm, onClose }: LetraManualModalProps) {
  return (
    <div className="fixed inset-0 z-300 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm fade-scale">
      <div className="bg-[#18181b] w-full max-w-2xl rounded-2xl md:rounded-3xl border border-zinc-800 p-6 md:p-8 shadow-2xl">
        <h2 className="text-xl md:text-2xl font-bold mb-2">Letra Manual</h2>
        <textarea
          className="w-full h-60 md:h-80 bg-zinc-900 border border-zinc-800 rounded-xl md:rounded-2xl p-4 md:p-6 text-zinc-100 focus:outline-none focus:border-emerald-500 mb-4 md:mb-6 custom-scrollbar resize-none font-sans"
          value={manualLyrics}
          onChange={(e) => onLyricsChange(e.target.value)}
        />
        <div className="flex gap-3 md:gap-4">
          <button
            onClick={onClose}
            className="flex-1 py-3 md:py-4 rounded-xl md:rounded-2xl font-bold text-zinc-400 hover:bg-zinc-800 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            className="flex-2 px-8 md:px-12 py-3 md:py-4 rounded-xl md:rounded-2xl font-bold bg-emerald-500 text-black hover:bg-emerald-400 shadow-xl cursor-pointer"
          >
            Adicionar
          </button>
        </div>
      </div>
    </div>
  );
}
