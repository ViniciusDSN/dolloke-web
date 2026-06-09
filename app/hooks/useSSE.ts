"use client";
import { useState, useEffect, useRef, useCallback } from 'react';
import type { GlobalState } from '../types';
import { SSE_RECONNECT_DELAY_MS } from '../constants';

/**
 * Hook para conexão SSE com auto-reconexão.
 * Retorna o estado global atualizado em tempo real.
 */
export function useSSE(): GlobalState {
  const [globalState, setGlobalState] = useState<GlobalState>({
    fila: [],
    historico: [],
    tocando: null,
    jogadores: [],
  });

  const sseRef = useRef<EventSource | null>(null);
  const reconnectRef = useRef<NodeJS.Timeout | null>(null);

  const connect = useCallback(() => {
    if (sseRef.current) sseRef.current.close();

    const sse = new EventSource('/api/sse');
    sseRef.current = sse;

    sse.onmessage = (event) => {
      try {
        setGlobalState(JSON.parse(event.data));
      } catch { /* JSON inválido — ignora */ }
    };

    sse.onerror = () => {
      sse.close();
      sseRef.current = null;
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      reconnectRef.current = setTimeout(connect, SSE_RECONNECT_DELAY_MS);
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      sseRef.current?.close();
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
    };
  }, [connect]);

  return globalState;
}
