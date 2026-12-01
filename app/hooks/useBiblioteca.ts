"use client";
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { api } from '@/lib/client/api';
import { canal } from '@/lib/client/live';
import type { BibliotecaItem, OrdemTipo, OrdemDirecao } from '../types';

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Biblioteca local: carrega, filtra e ordena. Recarrega sozinha quando o
 * servidor avisa que mudou (música nova pronta, edição, exclusão).
 */
export function useBiblioteca(query: string) {
  const [items, setItems] = useState<BibliotecaItem[]>([]);
  const [ordemTipo, setOrdemTipo] = useState<OrdemTipo>('adicao');
  const [ordemDirecao, setOrdemDirecao] = useState<OrdemDirecao>('desc');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const carregar = useCallback(async () => {
    try {
      const data = await api.biblioteca.listar();
      if (Array.isArray(data)) setItems(data);
    } catch { /* servidor fora */ }
  }, []);

  useEffect(() => {
    const primeira = setTimeout(carregar, 0);
    const off = canal.on('library', () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(carregar, 300);
    });
    return () => {
      clearTimeout(primeira);
      off();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [carregar]);

  const toggleOrdemDirecao = useCallback(() => {
    setOrdemDirecao(prev => (prev === 'desc' ? 'asc' : 'desc'));
  }, []);

  const processada = useMemo(() => {
    const q = semAcento(query.trim());
    return items
      .filter(m => !q || semAcento(`${m.titulo} ${m.artista ?? ''}`).includes(q))
      .sort((a, b) => {
        if (ordemTipo === 'alfabetica') {
          const val = a.titulo.localeCompare(b.titulo, 'pt-BR');
          return ordemDirecao === 'asc' ? val : -val;
        }
        return ordemDirecao === 'desc' ? b.criadoEm - a.criadoEm : a.criadoEm - b.criadoEm;
      });
  }, [items, query, ordemTipo, ordemDirecao]);

  return {
    items: processada,
    total: items.length,
    carregar,
    ordemTipo,
    setOrdemTipo,
    ordemDirecao,
    toggleOrdemDirecao,
  };
}
