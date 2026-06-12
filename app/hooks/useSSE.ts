"use client";
import { useState, useEffect, useRef, useCallback } from 'react';
import type { GlobalState } from '../types';
import { SSE_RECONNECT_DELAY_MS } from '../constants';
import { api } from '../utils/api';

/**
 * Hook para conexão SSE com auto-reconexão.
 * Retorna o estado global atualizado em tempo real e permite ouvir atualizações rápidas de pitch.
 */
export function useSSE(
  onPitchUpdate?: (data: { playerId: string; pitch: number }) => void
): [GlobalState, boolean] {
  const [globalState, setGlobalState] = useState<GlobalState>({
    fila: [],
    historico: [],
    tocando: null,
    jogadores: [],
  });

  const [sseConnected, setSseConnected] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const sseRef = useRef<EventSource | null>(null);
  const reconnectRef = useRef<NodeJS.Timeout | null>(null);
  const onPitchUpdateRef = useRef(onPitchUpdate);

  // Mantém a referência do callback sempre atualizada sem recriar conexões
  useEffect(() => {
    onPitchUpdateRef.current = onPitchUpdate;
  }, [onPitchUpdate]);

  const connect = useCallback(() => {
    if (sseRef.current) sseRef.current.close();

    const sse = new EventSource('/api/sse');
    sseRef.current = sse;

    sse.onopen = () => {
      setSseConnected(true);
    };

    sse.onmessage = (event) => {
      try {
        setGlobalState(JSON.parse(event.data));
        setSseConnected(true);
        setHasLoaded(true);
      } catch { /* JSON inválido — ignora */ }
    };

    // Escuta eventos de pitch rápidos em tempo real
    sse.addEventListener('pitch-update', (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(event.data);
        onPitchUpdateRef.current?.(parsed);
      } catch { /* Ignora */ }
    });

    sse.onerror = () => {
      sse.close();
      sseRef.current = null;
      setSseConnected(false);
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

  // Fallback de polling HTTP caso a conexão SSE falhe/seja bloqueada
  useEffect(() => {
    if (sseConnected) return;

    const fetchState = async () => {
      try {
        const state = await api.fila.get();
        setGlobalState(state);
        setHasLoaded(true);
      } catch (err) {
        console.warn("Erro no fallback de polling da fila:", err);
      }
    };

    fetchState();
    const interval = setInterval(fetchState, 3000);
    return () => clearInterval(interval);
  }, [sseConnected]);

  return [globalState, hasLoaded];
}
