"use client";
import { useMemo } from 'react';
import { api } from '@/lib/client/api';
import { idAparelho } from '@/lib/client/aparelho';
import type { AppConfig, MobilePlayer } from '../types';

type Resposta = { ok: boolean; erro?: string };

/** Corpo de cantor enviado ao servidor (foto pequena em dataURL) */
function corpoCantor(p: MobilePlayer) {
  return { id: p.id, nome: p.nome, foto: p.foto, deviceId: p.deviceId, canal: p.canal ?? 'mix', semPontos: !!p.semPontos };
}

/**
 * Ações na fila/partida. Todas passam pelo servidor, que avisa todos os aparelhos.
 */
export function useFilaActions() {
  return useMemo(() => {
    const send = async (body: Record<string, unknown>): Promise<Resposta> => {
      try {
        const r = await api.acao(body);
        if (!r.ok && r.erro) console.warn('[Dolloke]', body.action, r.erro);
        return r;
      } catch (e) {
        console.error('Erro de conexão:', e);
        return { ok: false, erro: 'Sem conexão com o servidor' };
      }
    };
    return {
      send,
      addSong: (songId: string, surpresa = false) =>
        send(surpresa ? { action: 'ADD_SONG', songId, surpresa, aparelho: idAparelho() } : { action: 'ADD_SONG', songId }),
      removeFromQueue: (id: string) => send({ action: 'REMOVE', id }),
      moveInQueue: (index: number, direction: number) => send({ action: 'MOVE', index, direction }),
      shuffleQueue: () => send({ action: 'SHUFFLE' }),
      /** abre o lobby da próxima música pronta (host = tela que vai tocar o som) */
      play: (id?: string, host?: 'pc' | 'tv') => send({ action: 'PLAY', id, host }),
      startSong: (host?: 'pc' | 'tv') => send({ action: 'START_SONG', host }),
      finish: (completed = false, filaId?: string) => send({ action: 'FINISH', completed, filaId }),
      cancel: () => send({ action: 'CANCEL' }),
      setHostType: (type: 'pc' | 'tv') => send({ action: 'SET_HOST_TYPE', type }),
      joinLobby: (p: MobilePlayer) => send({ action: 'JOIN_LOBBY', player: corpoCantor(p) }),
      updatePlayer: (p: MobilePlayer) => send({ action: 'UPDATE_PLAYER', player: corpoCantor(p) }),
      removePlayer: (playerId: string) => send({ action: 'REMOVE_PLAYER', playerId }),
      setConfig: (config: Partial<AppConfig>) => send({ action: 'SET_CONFIG', ...config }),
      togglePlay: () => send({ action: 'TOGGLE_PLAY' }),
      seek: (pos: number) => send({ action: 'SEEK', pos }),
      clearHistory: () => send({ action: 'CLEAR_HISTORY' }),
    };
  }, []);
}

export type FilaActions = ReturnType<typeof useFilaActions>;
