"use client";
import { useState, useCallback } from 'react';
import { api } from '@/lib/client/api';
import type { YtResult, LrcResult } from '../types';
import { avisar } from '@/lib/client/aviso';

/** "Artista - Topic" -> "Artista" */
const limparCanal = (s: string) => s.replace(/\s*-\s*Topic$/i, '').trim();

/**
 * Busca de músicas (YouTube + letras do lrclib) e envio para processar.
 * O processamento roda no servidor: pode fechar a aba que ele continua.
 */
export function useSearch(onDownloadStarted?: () => void) {
  const [ytResults, setYtResults] = useState<YtResult[]>([]);
  const [lrcResults, setLrcResults] = useState<LrcResult[]>([]);
  const [selectedYt, setSelectedYt] = useState<YtResult | null>(null);
  const [selectedLrc, setSelectedLrc] = useState<LrcResult | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchDone, setSearchDone] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [manualLyrics, setManualLyrics] = useState('');

  const resetState = useCallback(() => {
    setShowModal(false);
    setManualLyrics('');
    setSelectedYt(null);
    setSelectedLrc(null);
    setYtResults([]);
    setLrcResults([]);
    setSearchDone(false);
  }, []);

  const search = useCallback(async (query: string) => {
    if (!query.trim()) return;
    setIsSearching(true);
    setSearchDone(false);
    setSelectedYt(null);
    setSelectedLrc(null);
    try {
      const data = await api.buscar(query.trim());
      const videos = data.videos || [];
      const letras = data.lyrics || [];
      setYtResults(videos);
      setLrcResults(letras);
      // já deixa marcado o melhor de cada (o servidor ordena por relevância)
      if (videos[0]) setSelectedYt(videos[0]);
      if (letras[0]) setSelectedLrc(letras[0]);
      setSearchDone(true);
      if (!videos.length) avisar('O YouTube não devolveu nenhum vídeo. Tente buscar de novo.');
    } catch {
      avisar('Erro na busca.');
    } finally {
      setIsSearching(false);
    }
  }, []);

  /** Manda o vídeo escolhido (com a letra) para a fila de processamento */
  const dispararProcessamento = useCallback(
    async (letra: string, titulo: string, artista?: string, surpresa = false) => {
      if (!selectedYt) return;
      let r: { ok: boolean; erro?: string };
      try {
        r = await api.processar({
          ytUrl: selectedYt.url,
          titulo: titulo || selectedYt.title,
          artista: artista || limparCanal(selectedYt.author) || undefined,
          lrc: letra || undefined,
          capaUrl: selectedYt.thumbnail || null,
          duracao: selectedYt.seconds || undefined,
          surpresa,
        });
      } catch {
        r = { ok: false, erro: 'Sem conexão com o servidor' };
      }
      if (!r.ok) {
        avisar(r.erro || 'Não foi possível adicionar a música.');
        return;
      }
      resetState();
      if (surpresa) avisar('Música surpresa na fila! Só você sabe qual é.', 'surpresa');
      else avisar(`Baixando e colocando na fila: ${titulo || selectedYt.title}`, 'ok');
      onDownloadStarted?.();
    },
    [selectedYt, onDownloadStarted, resetState],
  );

  return {
    ytResults,
    lrcResults,
    selectedYt,
    setSelectedYt,
    selectedLrc,
    setSelectedLrc,
    isSearching,
    searchDone,
    showModal,
    setShowModal,
    manualLyrics,
    setManualLyrics,
    search,
    dispararProcessamento,
    resetState,
  };
}
