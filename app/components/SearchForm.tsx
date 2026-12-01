"use client";
import React from 'react';

import { Search, Loader2 } from 'lucide-react';

interface SearchFormProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isSearching: boolean;
}

export default function SearchForm({ query, onQueryChange, onSubmit, isSearching }: SearchFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex gap-3 md:gap-4">
      <input
        type="search"
        className="flex-1 bg-zinc-900/70 backdrop-blur-sm border border-zinc-800 text-white px-4 md:px-6 py-4 md:py-5 rounded-xl md:rounded-2xl focus:outline-none focus:border-emerald-500 transition-all text-base md:text-lg shadow-inner"
        placeholder="Buscar no YouTube..."
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
      />
      <button
        type="submit"
        disabled={isSearching}
        className="bg-white text-black px-6 md:px-10 py-4 md:py-5 rounded-xl md:rounded-2xl font-bold hover:scale-105 active:scale-95 transition-transform shadow-lg cursor-pointer text-sm md:text-base flex items-center justify-center gap-2"
      >
        {isSearching ? (
          <>
            <Loader2 className="w-4 h-4 md:w-5 md:h-5 shrink-0 animate-spin" />
            Buscando
          </>
        ) : (
          <>
            <Search className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
            Buscar
          </>
        )}
      </button>
    </form>
  );
}
