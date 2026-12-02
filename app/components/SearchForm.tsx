"use client";
import React from 'react';

import { Search, Loader2, X } from 'lucide-react';

interface SearchFormProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isSearching: boolean;
  /** o texto digitado não achou nada na biblioteca: o botão deixa claro que vai ao YouTube */
  semNaBiblioteca?: boolean;
}

export default function SearchForm({ query, onQueryChange, onSubmit, isSearching, semNaBiblioteca = false }: SearchFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex gap-3 md:gap-4">
      <div className="relative flex-1 min-w-0">
        {/* o "×" nativo do campo de busca some; no lugar, um ícone de verdade */}
        <input
          type="search"
          className="w-full bg-zinc-900/70 backdrop-blur-sm border border-zinc-800 text-white pl-4 md:pl-6 pr-12 md:pr-14 py-4 md:py-5 rounded-xl md:rounded-2xl focus:outline-none focus:border-emerald-500 transition-all text-base md:text-lg shadow-inner [&::-webkit-search-cancel-button]:appearance-none"
          placeholder="Pesquisar"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            className="absolute right-2.5 md:right-3.5 top-1/2 -translate-y-1/2 w-8 h-8 md:w-9 md:h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            title="Limpar a busca"
            aria-label="Limpar a busca"
          >
            <X className="w-4 h-4 md:w-5 md:h-5" />
          </button>
        )}
      </div>
      <button
        type="submit"
        disabled={isSearching}
        className="bg-white text-black px-6 md:px-10 py-4 md:py-5 rounded-xl md:rounded-2xl font-bold hover:scale-105 active:scale-95 transition-transform shadow-lg cursor-pointer text-sm md:text-base flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
      >
        {isSearching ? (
          <>
            <Loader2 className="w-4 h-4 md:w-5 md:h-5 shrink-0 animate-spin" />
            Buscando
          </>
        ) : (
          <>
            <Search className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
            {semNaBiblioteca ? 'Buscar no YouTube' : 'Buscar'}
          </>
        )}
      </button>
    </form>
  );
}
