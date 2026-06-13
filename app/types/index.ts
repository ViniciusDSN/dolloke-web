// ==========================================
// TIPOS CENTRALIZADOS — DOLLOKE
// ==========================================

/** Modo de operação do app */
export type Modo = 'celular' | 'tv' | 'pc';

/** Fase de uma música em reprodução */
export type Fase = 'lobby' | 'cantando';

/** Status de um item na fila */
export type FilaStatus =
  | 'Na Fila de Download'
  | 'Baixando...'
  | 'Processando Áudio...'
  | 'pronto'
  | `Erro: ${string}`;

/** Item na fila de músicas */
export interface FilaItem {
  id: string;
  titulo: string;
  thumbnailUrl: string | null;
  instrumentalUrl?: string;
  vocalsUrl?: string;
  lrcText?: string;
  status: string;
  ytUrl?: string;
  fase?: Fase;
  isPlaying?: boolean;
  syncTime?: number;
  syncTimestamp?: number;
  leaderboard?: LeaderboardEntry[];
  maxScore?: number;
  folder?: string;
}

/** Jogador registrado */
export interface Jogador {
  id: string;
  nome: string;
  foto: string | null;
  deviceId?: string;
  score: number;
  color?: string;
}

/** Jogador mobile (antes de ter score) */
export interface MobilePlayer {
  id: string;
  nome: string;
  foto: string | null;
  deviceId?: string;
}

/** Entrada do leaderboard */
export interface LeaderboardEntry {
  nome: string;
  score: number;
}

/** Configuração global do app */
export interface AppConfig {
  hostType: 'pc' | 'tv';
  volumeGeral: number;
  instVolume: number;
  vocVolume: number;
  vocalsEnabled: boolean;
  micEffectsEnabled: boolean;
  micEnabled: boolean;
}

/** Estado global sincronizado via SSE */
export interface GlobalState {
  fila: FilaItem[];
  historico: FilaItem[];
  tocando: FilaItem | null;
  jogadores: Jogador[];
  config?: AppConfig;
}

/** Nota musical do gabarito */
export interface NotaGabarito {
  t: number;
  f: number;
}

/** Linha de letra parseada */
export interface LrcLine {
  time: number;
  text: string;
  isPlain?: boolean;
}

/** Resultado de busca no YouTube */
export interface YtResult {
  id: string;
  title: string;
  url: string;
  thumbnail: string;
  author: string;
  durationText: string;
  seconds: number;
}

/** Resultado de busca de letra (LRC) */
export interface LrcResult {
  id: number;
  trackName: string;
  artistName: string;
  duration: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}

/** Item da biblioteca local */
export interface BibliotecaItem {
  id: string;
  titulo: string;
  thumbnailUrl: string | null;
  lrcText: string;
  ytUrl: string;
  status: string;
  instrumentalUrl: string;
  vocalsUrl: string;
  createdAt: number;
  leaderboard?: LeaderboardEntry[];
}

/** Configuração de voz processada (efeitos de áudio) */
export interface VoiceConfig {
  eqHighCut: number;
  eqBassBoost: number;
  delayTime: number;
  delayFeedback: number;
  reverbDecay: number;
  reverbWet: number;
}

/** Dispositivo de áudio (microfone) */
export interface AudioDevice {
  deviceId: string;
  label: string;
}

/** Tipo de ordenação da biblioteca */
export type OrdemTipo = 'adicao' | 'alfabetica';
export type OrdemDirecao = 'desc' | 'asc';

/** Nós de efeito do microfone (cadeia de processamento) */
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

/** Afinação em tempo real de um cantor no visualizador */
export interface SingerPitch {
  playerId: string;
  pitch: number;
  color: string;
  name: string;
}

/** Pacote de atualização de pitch transmitido via SSE */
export interface LivePitchUpdate {
  playerId: string;
  pitch: number;
  capturedAt?: number;
  serverReceivedAt?: number;
}

export interface LivePitchBatchSample {
  pitch: number;
  capturedAt: number;
}

export interface LivePitchTimelineEvent {
  time: number;
  pitch: number;
}

export interface LivePitchTimelineBuffer {
  events: LivePitchTimelineEvent[];
  head: number;
  lastAcceptedTime: number;
}

