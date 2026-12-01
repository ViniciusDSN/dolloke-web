"use client";
import { useEffect, useRef, useCallback } from 'react';
import { api } from '../utils/api';
import { POLLING_INTERVAL_MS, PROCESSING_TIMEOUT_MS } from '../constants';
import type { GlobalState, Modo } from '../types';
import type { FilaActions } from './useFilaActions';

/**
 * Limite de downloads/processamentos simultâneos.
 * Downloads do YouTube são rápidos, mas o UVR é pesado.
 * Permitimos 2 para que enquanto um está processando no UVR,
 * o próximo já pode estar baixando do YouTube.
 */
const MAX_CONCURRENT = 2;

/**
 * Hook para processar a fila de download automaticamente.
 * Quando detecta itens "Na Fila de Download", inicia download e monitoramento.
 *
 * Usa refs para evitar que re-renders do efeito criem condições de corrida.
 * O monitoramento de status é gerenciado separadamente da detecção de novos itens.
 *
 * OTIMIZAÇÕES v2:
 * - Permite até MAX_CONCURRENT downloads simultâneos (não bloqueia enquanto um está processando)
 * - Guard contra execuções duplicadas via processando flag
 * - Proteção contra reinício do servidor (debounce + Set de IDs ativos)
 */
export function useDownloadQueue(
  globalState: GlobalState,
  modo: Modo,
  filaActions: FilaActions,
  onBibliotecaReload: () => void,
) {
  // Rastreia os IDs que já estão sendo processados (download ou monitoramento)
  const activeIdsRef = useRef<Set<string>>(new Set());
  // Map de intervalos de monitoramento ativos para limpeza
  const monitoringIntervalsRef = useRef<Map<string, NodeJS.Timeout>>(new Map());
  // Guard contra execuções simultâneas de processarFila
  const isProcessingRef = useRef(false);

  const onBibliotecaReloadRef = useRef(onBibliotecaReload);
  useEffect(() => { onBibliotecaReloadRef.current = onBibliotecaReload; }, [onBibliotecaReload]);

  const filaActionsRef = useRef(filaActions);
  useEffect(() => { filaActionsRef.current = filaActions; }, [filaActions]);

  const iniciarMonitoramento = useCallback((idItem: string, pastaDaMusica: string) => {
    // Limpa monitoramento anterior para esse item, se existir
    const oldInterval = monitoringIntervalsRef.current.get(idItem);
    if (oldInterval) clearInterval(oldInterval);

    const startTime = Date.now();

    const interval = setInterval(async () => {
      try {
        const data = await api.status.check(pastaDaMusica);

        if (data.erro) {
          console.error(`[Dolloke] Erro no processamento de "${pastaDaMusica}": ${data.erro}`);
          await filaActionsRef.current.updateData(idItem, { status: `Erro: ${data.erro}` });
          clearInterval(interval);
          monitoringIntervalsRef.current.delete(idItem);
          activeIdsRef.current.delete(idItem);
          return;
        }

        if (data.pronto) {
          await filaActionsRef.current.updateData(idItem, { status: 'pronto' });
          onBibliotecaReloadRef.current();
          clearInterval(interval);
          monitoringIntervalsRef.current.delete(idItem);
          activeIdsRef.current.delete(idItem);
          return;
        }

        if (Date.now() - startTime > PROCESSING_TIMEOUT_MS) {
          console.error(`[Dolloke] Timeout de 10 minutos no processamento de "${pastaDaMusica}"`);
          await filaActionsRef.current.updateData(idItem, {
            status: 'Erro: Tempo limite excedido (10 min). O processo pode ter travado.',
          });
          clearInterval(interval);
          monitoringIntervalsRef.current.delete(idItem);
          activeIdsRef.current.delete(idItem);
          return;
        }
      } catch { /* silêncio */ }
    }, POLLING_INTERVAL_MS);

    monitoringIntervalsRef.current.set(idItem, interval);
  }, []);

  useEffect(() => {
    if (modo === 'celular') return;

    // Guard: não executar se já estiver processando
    if (isProcessingRef.current) return;

    const processarFila = async () => {
      isProcessingRef.current = true;

      try {
        // Encontra TODOS os itens na fila que precisam ser baixados e que NÃO estamos já processando
        const pendentes = globalState.fila.filter(
          item => item.status === 'Na Fila de Download' && !activeIdsRef.current.has(item.id)
        );

        if (pendentes.length === 0) return;

        // Quantos slots temos disponíveis?
        const slotsDisponiveis = MAX_CONCURRENT - activeIdsRef.current.size;
        if (slotsDisponiveis <= 0) return;

        // Pegar os próximos itens até o limite de concorrência
        const paraProcessar = pendentes.slice(0, slotsDisponiveis);

        // Iniciar todos em paralelo
        const promises = paraProcessar.map(async (nextItem) => {
          if (!nextItem.ytUrl) return;

          // Marca como ativo ANTES de fazer qualquer coisa async (previne duplicatas)
          activeIdsRef.current.add(nextItem.id);

          await filaActionsRef.current.updateData(nextItem.id, { status: 'Baixando...' });

          try {
            const data = await api.processar.start({
              ytUrl: nextItem.ytUrl,
              lyrics: nextItem.lrcText || '',
              titulo: nextItem.titulo,
            });

            if (data.success && data.folder) {
              await filaActionsRef.current.updateData(nextItem.id, {
                status: 'Processando Áudio...',
                instrumentalUrl: `/api/stream?folder=${data.folder}&type=instrumental`,
                vocalsUrl: `/api/stream?folder=${data.folder}&type=vocal`,
                folder: data.folder,
              });
              iniciarMonitoramento(nextItem.id, data.folder);
            } else {
              await filaActionsRef.current.updateData(nextItem.id, {
                status: 'Erro: O servidor falhou ao iniciar o processamento.',
              });
              activeIdsRef.current.delete(nextItem.id);
            }
          } catch {
            await filaActionsRef.current.updateData(nextItem.id, {
              status: 'Erro: Sem conexão com o servidor.',
            });
            activeIdsRef.current.delete(nextItem.id);
          }
        });

        await Promise.allSettled(promises);
      } finally {
        isProcessingRef.current = false;
      }
    };

    processarFila();
  }, [globalState.fila, modo, iniciarMonitoramento]);

  // Limpar intervalos de monitoramento ao desmontar
  useEffect(() => {
    return () => {
      monitoringIntervalsRef.current.forEach(interval => clearInterval(interval));
      monitoringIntervalsRef.current.clear();
      activeIdsRef.current.clear();
    };
  }, []);

  // Limpa IDs ativos que não estão mais na fila (foram removidos manualmente)
  useEffect(() => {
    const filaIds = new Set(globalState.fila.map(i => i.id));
    activeIdsRef.current.forEach(id => {
      if (!filaIds.has(id)) {
        activeIdsRef.current.delete(id);
        const interval = monitoringIntervalsRef.current.get(id);
        if (interval) {
          clearInterval(interval);
          monitoringIntervalsRef.current.delete(id);
        }
      }
    });
  }, [globalState.fila]);
}
