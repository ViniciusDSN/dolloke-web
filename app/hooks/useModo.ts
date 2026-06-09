"use client";
import { useState, useEffect, useCallback } from 'react';
import type { Modo } from '../types';

/**
 * Hook para gerenciar o modo de operação (celular/tv/pc).
 * Detecta automaticamente e persiste no localStorage.
 */
export function useModo(): [Modo, (modo: Modo) => void] {
  const [modo, setModo] = useState<Modo>('celular');

  useEffect(() => {
    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 || /Mobi|Android/i.test(navigator.userAgent));

    const saved = localStorage.getItem('dolloke_modo') as Modo | null;
    if (saved) {
      setModo(saved);
    } else {
      setModo(isMobile ? 'celular' : 'pc');
    }
  }, []);

  const alterarModo = useCallback((novoModo: Modo) => {
    setModo(novoModo);
    localStorage.setItem('dolloke_modo', novoModo);
  }, []);

  return [modo, alterarModo];
}
