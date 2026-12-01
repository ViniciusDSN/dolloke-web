"use client";
import { useCallback } from 'react';
import { api } from '../utils/api';
import type { FilaItem } from '../types';

/**
 * Hook para ações na fila de músicas.
 * Wrapper tipado sobre a API de fila.
 */
export function useFilaActions() {
  const send = useCallback(async (body: Record<string, unknown>) => {
    try {
      await api.fila.send(body);
    } catch (error) {
      console.error('Erro de conexão:', error);
    }
  }, []);

  const addToQueue = useCallback((item: FilaItem) => {
    return send({ action: 'ADD', item });
  }, [send]);

  const removeFromQueue = useCallback((id: string) => {
    return send({ action: 'REMOVE', id });
  }, [send]);

  const moveInQueue = useCallback((index: number, direction: number) => {
    return send({ action: 'MOVE', index, direction });
  }, [send]);

  const updateData = useCallback((id: string, data: Record<string, unknown>) => {
    return send({ action: 'UPDATE_DATA', id, ...data });
  }, [send]);

  const play = useCallback((id: string) => {
    return send({ action: 'PLAY', id });
  }, [send]);

  const finish = useCallback((completed: boolean = false) => {
    return send({ action: 'FINISH', completed });
  }, [send]);

  const cancel = useCallback(() => {
    return send({ action: 'CANCEL' });
  }, [send]);

  const setHostType = useCallback((type: 'pc' | 'tv') => {
    return send({ action: 'SET_HOST_TYPE', type });
  }, [send]);

  const joinLobby = useCallback((player: { id: string; nome: string; foto: string | null; deviceId?: string }) => {
    return send({ action: 'JOIN_LOBBY', player: { ...player } });
  }, [send]);

  const updatePlayer = useCallback((player: { id: string; nome: string; foto: string | null; deviceId?: string }) => {
    return send({ action: 'UPDATE_PLAYER', player: { ...player } });
  }, [send]);

  const startSong = useCallback(() => {
    return send({ action: 'START_SONG' });
  }, [send]);

  const addScore = useCallback((points: number, playerId: string) => {
    return send({ action: 'ADD_SCORE', points, playerId });
  }, [send]);

  const setConfig = useCallback((config: Record<string, unknown>) => {
    return send({ action: 'SET_CONFIG', ...config });
  }, [send]);

  const syncTime = useCallback((time: number, isPlaying: boolean) => {
    return send({ action: 'SYNC_TIME', time, isPlaying });
  }, [send]);

  const togglePlay = useCallback(() => {
    return send({ action: 'TOGGLE_PLAY' });
  }, [send]);

  const clearHistory = useCallback(() => {
    return send({ action: 'CLEAR_HISTORY' });
  }, [send]);

  const shuffleQueue = useCallback(() => {
    return send({ action: 'SHUFFLE' });
  }, [send]);

  return {
    send,
    addToQueue,
    removeFromQueue,
    moveInQueue,
    updateData,
    play,
    finish,
    cancel,
    setHostType,
    joinLobby,
    updatePlayer,
    startSong,
    addScore,
    setConfig,
    syncTime,
    togglePlay,
    clearHistory,
    shuffleQueue,
  };
}

export type FilaActions = ReturnType<typeof useFilaActions>;
