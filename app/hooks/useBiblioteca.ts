"use client";
import { useState, useMemo, useCallback } from 'react';
import { api } from '../utils/api';
import type { BibliotecaItem, OrdemTipo, OrdemDirecao } from '../types';

/**
 * Hook para gerenciar a biblioteca local.
 * Encapsula carregamento, filtragem e ordenação.
 */
export function useBiblioteca(query: string) {
  const [items, setItems] = useState<BibliotecaItem[]>([]);
  const [ordemTipo, setOrdemTipo] = useState<OrdemTipo>('adicao');
  const [ordemDirecao, setOrdemDirecao] = useState<OrdemDirecao>('desc');

  const carregar = useCallback(async () => {
    try {
      const data = await api.biblioteca.list();
      setItems(data);
    } catch { /* silêncio */ }
  }, []);

  const toggleOrdemDirecao = useCallback(() => {
    setOrdemDirecao(prev => (prev === 'desc' ? 'asc' : 'desc'));
  }, []);

  /** Lista filtrada e ordenada (memoizada) */
  const processada = useMemo(() => {
    return [...items]
      .filter(m => (query ? m.titulo.toLowerCase().includes(query.toLowerCase()) : true))
      .sort((a, b) => {
        if (ordemTipo === 'alfabetica') {
          const val = a.titulo.localeCompare(b.titulo);
          return ordemDirecao === 'asc' ? val : -val;
        }
        const timeA = a.createdAt || 0;
        const timeB = b.createdAt || 0;
        return ordemDirecao === 'desc' ? timeB - timeA : timeA - timeB;
      });
  }, [items, query, ordemTipo, ordemDirecao]);

  return {
    items: processada,
    carregar,
    ordemTipo,
    setOrdemTipo,
    ordemDirecao,
    toggleOrdemDirecao,
  };
}
