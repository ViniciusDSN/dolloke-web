// ==========================================
// TIPOS DO CLIENTE
// Os tipos de dados vêm de lib/shared/types (os mesmos do servidor).
// ==========================================

export type {
  Modo,
  Fase,
  Dificuldade,
  FilaStatus,
  FilaItem,
  SurpresaVista,
  PlaybackAnchor,
  Tocando,
  Jogador,
  LeaderboardEntry,
  AppConfig,
  LiveState,
  LiveState as GlobalState,
  JobInfo,
  HistoricoItem,
  LetraTipo,
  BibliotecaItem,
  NotaAlvo,
  LetraPalavra,
  LetraLinha,
  LetraData,
  YtResult,
  LrcResult,
  AudioDevice,
  MobilePlayer,
  PitchFrame,
} from '@/lib/shared/types';

/** Ordenação da biblioteca */
export type OrdemTipo = 'adicao' | 'alfabetica';
export type OrdemDirecao = 'desc' | 'asc';

/** Configuração sugerida para os efeitos de voz */
export interface VoiceConfig {
  eqHighCut: number;
  eqBassBoost: number;
  delayTime: number;
  delayFeedback: number;
  reverbDecay: number;
  reverbWet: number;
}

/** Nós da cadeia de efeitos do microfone */
export interface MicEffectNodes {
  dryGain: GainNode;
  eqBass: BiquadFilterNode;
  eqTreble: BiquadFilterNode;
  delayNode: DelayNode;
  feedbackGain: GainNode;
  delayWet: GainNode;
  reverbNode: ConvolverNode;
  reverbWet: GainNode;
}
