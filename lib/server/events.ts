import { EventEmitter } from 'node:events';

// ==========================================
// CENTRAL DE EVENTOS (um por processo)
// state   -> estado ao vivo mudou
// anchor  -> anfitrião informou posição da música
// pitch   -> afinação ao vivo de um cantor
// job     -> progresso de processamento
// library -> biblioteca mudou
// history -> histórico mudou
// ==========================================

const g = globalThis as unknown as { __dollokeHub?: EventEmitter };

export const hub: EventEmitter = g.__dollokeHub ?? new EventEmitter();
hub.setMaxListeners(200);
g.__dollokeHub = hub;
