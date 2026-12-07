// ==========================================
// TIPOS COMPARTILHADOS (cliente + servidor)
// ==========================================

export type Modo = 'celular' | 'tv' | 'pc';
/** lobby = entrando cantores; cantando = música tocando; resultado = música acabou, juntando as notas */
export type Fase = 'lobby' | 'cantando' | 'resultado';
export type Dificuldade = 'facil' | 'normal' | 'dificil';

/** Status de um item da fila */
export type FilaStatus = 'aguardando' | 'processando' | 'pronto' | 'erro';

export interface FilaItem {
  /** id da entrada na fila (não é o id da música) */
  id: string;
  /** pasta da música na biblioteca; null enquanto a música nova ainda é processada */
  songId: string | null;
  titulo: string;
  artista?: string;
  capaUrl: string | null;
  status: FilaStatus;
  jobId?: string;
  erro?: string;
  /** música surpresa, do jeito que cada aparelho vê (ver SurpresaVista) */
  surpresa?: SurpresaVista;
  /** só no servidor: dados da surpresa (nunca vai para os aparelhos) */
  sp?: SurpresaInterna;
}

/**
 * Música surpresa vista por um aparelho:
 * minha = foi este aparelho que pediu (vê tudo); oculta = nome e capa escondidos;
 * revelada = estava escondida e acabou de ser revelada (a TV anima a capa)
 */
export type SurpresaVista = 'minha' | 'oculta' | 'revelada';

/** Só no servidor */
export interface SurpresaInterna {
  /** aparelho que pediu */
  dono: string;
  /** id falso da música para os outros aparelhos (o id real tem o nome da música) */
  alias: string;
  /** baixada agora para a surpresa: fica fora da biblioteca dos outros até ser cantada */
  nova: boolean;
  /** posição (s) em que é revelada para todos */
  revelarEm?: number;
  revelada?: boolean;
}

/** Âncora de reprodução: a música estava na posição `pos` (s) no instante `at` (ms, relógio do servidor) */
export interface PlaybackAnchor {
  pos: number;
  at: number;
  playing: boolean;
}

export interface Tocando {
  filaId: string;
  songId: string;
  titulo: string;
  artista?: string;
  capaUrl: string | null;
  instrumentalUrl: string;
  vocalUrl: string;
  /** loudness medido (LUFS) para a normalização de volume */
  lufs: number | null;
  /** duração (s), quando conhecida */
  duracao?: number;
  fase: Fase;
  isPlaying: boolean;
  anchor: PlaybackAnchor;
  /** pedido de pular para um ponto (vem do celular); o anfitrião aplica uma vez */
  seek?: { pos: number; n: number };
  /** recordes da música (top 5) para lobby/pódio */
  recordes: LeaderboardEntry[];
  /** música surpresa, do jeito que cada aparelho vê */
  surpresa?: SurpresaVista;
  /** posição (s) em que a surpresa é revelada (vai junto para a TV mostrar a revelação na hora certa) */
  revelarEm?: number;
  /** só no servidor */
  sp?: SurpresaInterna;
}

export interface Jogador {
  id: string;
  nome: string;
  fotoUrl: string | null;
  /** microfone local (modo PC) */
  deviceId?: string;
  cor: string;
  /** pontuação final (0-10000), definida quando a trilha é enviada */
  score: number;
  /** % de notas cantadas certas (0-100) */
  pct?: number;
  enviou?: boolean;
  /** atraso medido na pontuação (s): ajuda a calibrar o celular */
  atraso?: number;
  /** canal do microfone local (interface com 2 mics em um só aparelho) */
  canal?: 'mix' | 'L' | 'R';
  /** escolheu cantar sem pontuar (celular ruim de microfone, ou só quer curtir) */
  semPontos?: boolean;
}

export interface LeaderboardEntry {
  nome: string;
  score: number;
  /** % de notas certas na música (só pontuação nova) */
  pct?: number;
  date?: number;
  /** 2 = pontuação nova (0-10000). Sem versão = sistema antigo (contagem de notas). */
  v?: number;
}

export interface AppConfig {
  hostType: 'pc' | 'tv';
  volumeGeral: number;
  instVolume: number;
  vocVolume: number;
  vocalsEnabled: boolean;
  micEffectsEnabled: boolean;
  micEnabled: boolean;
  /** atraso do microfone do celular (ms), compensado na pontuação */
  latencyCelular: number;
  /** atraso do microfone do PC (ms) */
  latencyPC: number;
  scoringEnabled: boolean;
  normalizarVolume: boolean;
  dificuldade: Dificuldade;
  graficoAoVivo: boolean;
}

/** Estado ao vivo enviado a todos os aparelhos (enxuto: só o necessário) */
export interface LiveState {
  fila: FilaItem[];
  tocando: Tocando | null;
  jogadores: Jogador[];
  config: AppConfig;
}

export interface JobInfo {
  id: string;
  tipo: 'baixar' | 'reprocessar';
  songId: string | null;
  filaId: string | null;
  titulo: string;
  status: 'fila' | 'rodando' | 'ok' | 'erro' | 'cancelado';
  progresso: number;
  etapa: string;
  erro?: string;
}

export interface HistoricoItem {
  id: number;
  data: number;
  songId: string;
  titulo: string;
  capaUrl: string | null;
  jogadores: { nome: string; fotoUrl: string | null; score: number; pct?: number; v?: number; semPontos?: boolean }[];
}

export type LetraTipo = 'palavra' | 'linha' | 'texto' | 'nenhuma';

export interface BibliotecaItem {
  id: string;
  titulo: string;
  artista?: string;
  capaUrl: string | null;
  duracao?: number;
  criadoEm: number;
  pronto: boolean;
  letra: LetraTipo;
  /** resultado da conferência da letra com o Whisper */
  letraStatus?: 'ok' | 'suspeita' | 'transcrita' | 'sem_verificacao';
  recorde: LeaderboardEntry | null;
  leaderboard: LeaderboardEntry[];
  versaoPipeline?: number;
  modelo?: string;
}

/** Nota-alvo do gabarito: início (s), fim (s), altura MIDI (inteiro) */
export interface NotaAlvo {
  s: number;
  e: number;
  m: number;
}

/** Linha de letra pronta para exibir */
export interface LetraPalavra {
  t: number;
  e: number;
  w: string;
}

export interface LetraLinha {
  t: number;
  e: number;
  text: string;
  words?: LetraPalavra[];
}

export interface LetraData {
  linhas: LetraLinha[];
  /** letra sem tempo (quando não há sincronia) */
  textoPlano?: string;
  fonte: 'lrclib' | 'manual' | 'whisper' | 'desconhecida';
  porPalavra: boolean;
  offset: number;
  verificacao?: { status: string; similaridade?: number };
}

export interface YtResult {
  id: string;
  title: string;
  url: string;
  thumbnail: string;
  author: string;
  durationText: string;
  seconds: number;
  /** faixa de áudio do YouTube Music (canal "Artista - Topic"): só a música, sem partes do clipe */
  audio?: boolean;
}

export interface LrcResult {
  id: number;
  trackName: string;
  artistName: string;
  duration: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}

export interface AudioDevice {
  deviceId: string;
  label: string;
}

/** Perfil do cantor guardado no aparelho (foto pequena em dataURL, só para reenviar) */
export interface MobilePlayer {
  id: string;
  nome: string;
  foto: string | null;
  deviceId?: string;
  canal?: 'mix' | 'L' | 'R';
  /** cantar sem pontuar (fica salvo no celular) */
  semPontos?: boolean;
}

/** Quadro de afinação: [tempo da música (s), nota MIDI (float, 0 = sem voz)] */
export type PitchFrame = [number, number];
