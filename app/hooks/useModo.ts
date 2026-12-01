"use client";
import { useState, useEffect, useCallback } from 'react';
import type { Modo } from '../types';
import { canal } from '@/lib/client/live';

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
    // só existe no navegador: lido depois da hidratação para não divergir do HTML do servidor
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setModo(saved || (isMobile ? 'celular' : 'pc'));
  }, []);

  // o servidor fica sabendo quais telas de TV/PC estão abertas
  useEffect(() => {
    canal.definirModo(modo);
  }, [modo]);

  const alterarModo = useCallback((novoModo: Modo) => {
    setModo(novoModo);
    localStorage.setItem('dolloke_modo', novoModo);
  }, []);

  return [modo, alterarModo];
}
