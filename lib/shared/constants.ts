import type { AppConfig } from './types';

export const DEFAULT_CONFIG: AppConfig = {
  hostType: 'pc',
  volumeGeral: 1.0,
  instVolume: 1.0,
  vocVolume: 0.5,
  vocalsEnabled: false,
  micEffectsEnabled: true,
  micEnabled: false,
  latencyCelular: 120,
  latencyPC: 60,
  scoringEnabled: true,
  normalizarVolume: true,
  dificuldade: 'normal',
  graficoAoVivo: false,
};

/** Loudness alvo da normalização (LUFS) */
export const LUFS_ALVO = -14;
/** Limites do ganho de normalização (dB) */
export const GANHO_MIN_DB = -12;
export const GANHO_MAX_DB = 6;

/** Paleta de cores dos cantores */
export const CORES_JOGADORES = ['#ff6b00', '#ff007f', '#39ff14', '#00f0ff', '#ffb800', '#b026ff', '#ff4d4d', '#4dff88'];

/** Tempo depois do fim até avançar automaticamente (ms) */
export const POST_SONG_DELAY_MS = 12000;

/** Intervalo de envio da âncora de reprodução pelo anfitrião (ms) */
export const ANCHOR_INTERVAL_MS = 4000;

/** Intervalo de envio dos quadros de afinação ao vivo (ms) */
export const LIVE_SEND_INTERVAL_MS = 250;

/** Converte LUFS medido em ganho linear para chegar no alvo */
export function ganhoNormalizacao(lufs: number | null | undefined): number {
  if (lufs == null || !Number.isFinite(lufs)) return 1;
  const db = Math.max(GANHO_MIN_DB, Math.min(GANHO_MAX_DB, LUFS_ALVO - lufs));
  return Math.pow(10, db / 20);
}
