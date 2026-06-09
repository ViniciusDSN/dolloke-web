"use client";
import { useEffect, useRef, useCallback } from 'react';
import { api } from '../utils/api';
import { POLLING_INTERVAL_MS, PROCESSING_TIMEOUT_MS } from '../constants';
import type { GlobalState, Modo } from '../types';
import type { FilaActions } from './useFilaActions';

/**
 * Hook para processar a fila de download automaticamente.
 * Quando detecta itens "Na Fila de Download", inicia download e monitoramento.
 */
export function useDownloadQueue(
  globalState: GlobalState,
  modo: Modo,
  filaActions: FilaActions,
  onBibliotecaReload: () => void,
) {
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  const iniciarMonitoramento = useCallback(async (idItem: string, pastaDaMusica: string) => {
    const startTime = Date.now();

    pollingRef.current = setInterval(async () => {
      try {
        const data = await api.status.check(pastaDaMusica);

        if (data.erro) {
          console.error(`[Dolloke] Erro no processamento de "${pastaDaMusica}": ${data.erro}`);
          await filaActions.updateData(idItem, { status: `Erro: ${data.erro}` });
          if (pollingRef.current) clearInterval(pollingRef.current);
          return;
        }

        if (data.pronto) {
          await filaActions.updateData(idItem, { status: 'pronto' });
          onBibliotecaReload();
          if (pollingRef.current) clearInterval(pollingRef.current);
          return;
        }

        if (Date.now() - startTime > PROCESSING_TIMEOUT_MS) {
          console.error(`[Dolloke] Timeout de 10 minutos no processamento de "${pastaDaMusica}"`);
          await filaActions.updateData(idItem, {
            status: 'Erro: Tempo limite excedido (10 min). O processo pode ter travado.',
          });
          if (pollingRef.current) clearInterval(pollingRef.current);
          return;
        }
      } catch { /* silêncio */ }
    }, POLLING_INTERVAL_MS);
  }, [filaActions, onBibliotecaReload]);

  useEffect(() => {
    if (modo === 'celular') return;

    const processarFilaDeDownload = async () => {
      const isBusy = globalState.fila.some(
        item => item.status === 'Baixando...' || item.status === 'Processando Áudio...',
      );
      if (isBusy) return;

      const nextItem = globalState.fila.find(item => item.status === 'Na Fila de Download');
      if (!nextItem?.ytUrl) return;

      await filaActions.updateData(nextItem.id, { status: 'Baixando...' });

      try {
        const data = await api.processar.start({
          ytUrl: nextItem.ytUrl,
          lyrics: nextItem.lrcText || '',
          titulo: nextItem.titulo,
        });

        if (data.success && data.folder) {
          await filaActions.updateData(nextItem.id, {
            status: 'Processando Áudio...',
            instrumentalUrl: `/api/stream?folder=${data.folder}&type=instrumental`,
            vocalsUrl: `/api/stream?folder=${data.folder}&type=vocal`,
          });
          iniciarMonitoramento(nextItem.id, data.folder);
        } else {
          await filaActions.updateData(nextItem.id, {
            status: 'Erro: O servidor falhou ao iniciar o processamento.',
          });
        }
      } catch {
        await filaActions.updateData(nextItem.id, {
          status: 'Erro: Sem conexão com o servidor.',
        });
      }
    };

    processarFilaDeDownload();
  }, [globalState.fila, modo, filaActions, iniciarMonitoramento]);
}
