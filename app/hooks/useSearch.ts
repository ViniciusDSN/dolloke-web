"use client";
import { useState, useCallback } from 'react';
import { api } from '../utils/api';
import type { YtResult, LrcResult, FilaItem } from '../types';
import type { FilaActions } from './useFilaActions';

/**
 * Hook para busca de músicas (YouTube + LRC).
 * Encapsula busca, seleção de resultados e disparo de processamento.
 */
export function useSearch(filaActions: FilaActions, onDownloadStarted?: () => void) {
  const [ytResults, setYtResults] = useState<YtResult[]>([]);
  const [lrcResults, setLrcResults] = useState<LrcResult[]>([]);
  const [selectedYt, setSelectedYt] = useState<YtResult | null>(null);
  const [selectedLrc, setSelectedLrc] = useState<LrcResult | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchDone, setSearchDone] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [manualLyrics, setManualLyrics] = useState('');

  const search = useCallback(async (query: string) => {
    if (!query) return;
    setIsSearching(true);
    setSearchDone(false);
    setSelectedYt(null);
    setSelectedLrc(null);

    try {
      const data = await api.search.query(query);
      setYtResults(data.videos || []);
      setLrcResults(data.lyrics || []);
      setSearchDone(true);
    } catch {
      alert('Erro na busca.');
    } finally {
      setIsSearching(false);
    }
  }, []);

  const dispararProcessamento = useCallback(async (letra: string, titulo: string) => {
    if (!selectedYt) return;

    const nova: FilaItem = {
      id: Date.now().toString(),
      titulo,
      thumbnailUrl: selectedYt.thumbnail,
      status: 'Na Fila de Download',
      lrcText: letra,
      ytUrl: selectedYt.url,
    };

    await filaActions.addToQueue(nova);
    resetState();
    if (onDownloadStarted) onDownloadStarted();
  }, [selectedYt, filaActions, onDownloadStarted]);

  const resetState = useCallback(() => {
    setShowModal(false);
    setManualLyrics('');
    setSelectedYt(null);
    setSelectedLrc(null);
    setYtResults([]);
    setLrcResults([]);
    setSearchDone(false);
  }, []);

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
