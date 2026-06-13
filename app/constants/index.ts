// ==========================================
// CONSTANTES COMPARTILHADAS — DOLLOKE
// ==========================================

import type { AppConfig } from '../types';

/** Tolerância de comparação de pitch (em semitons). Compartilhada entre PC e celular. */
export const TOLERANCIA_DIFICULDADE = 2.5;

/** Intervalo de envio de pontos em lote para o servidor (ms) */
export const SCORE_SEND_INTERVAL_MS = 3000;

/** Intervalo de atualização visual dos scores (ms) */
export const VISUAL_UPDATE_INTERVAL_MS = 150;

/** Intervalo de polling de status de processamento (ms) */
export const POLLING_INTERVAL_MS = 3000;

/** Timeout máximo de processamento de música (ms) — 10 minutos */
export const PROCESSING_TIMEOUT_MS = 10 * 60 * 1000;

/** Delay de reconexão do SSE (ms) */
export const SSE_RECONNECT_DELAY_MS = 2000;

/** Intervalo de envio de pontos no celular (ms) */
export const MOBILE_SCORE_SEND_INTERVAL_MS = 5000;

/** Duração do combo counter antes de resetar (ms) */
export const COMBO_RESET_DELAY_MS = 1200;

/** Duração do popup de score antes de sumir (ms) */
export const SCORE_POPUP_DURATION_MS = 900;

/** Tempo antes de auto-avançar após fim da música (ms) */
export const POST_SONG_DELAY_MS = 10000;

/** Drift máximo de sincronização vocal/instrumental antes de corrigir (s) */
export const MAX_AUDIO_DRIFT_S = 0.3;

/** Intervalo de sync com servidor durante reprodução (s) */
export const SERVER_SYNC_INTERVAL_S = 1;

/** Intervalo do cronômetro invisível do celular (ms) */
export const MOBILE_TIMER_INTERVAL_MS = 33;

export const LIVE_PITCH_POST_INTERVAL_MS = 180;

export const LIVE_PITCH_DELTA_THRESHOLD = 1.8;

export const LIVE_PITCH_BATCH_INTERVAL_MS = 120;

export const LIVE_PITCH_MAX_BATCH_SIZE = 6;

export const LIVE_PITCH_SILENCE_HOLD_MS = 700;

/** Configuração padrão do app */
export const DEFAULT_CONFIG: AppConfig = {
  hostType: 'pc',
  volumeGeral: 1.0,
  instVolume: 1.0,
  vocVolume: 0.5,
  vocalsEnabled: false,
  micEffectsEnabled: true,
  micEnabled: false,
};
