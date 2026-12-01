import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { PATHS } from '../_shared/config';
import { DEFAULT_CONFIG } from '../../constants';
import { liveEmitter } from '../_shared/liveState';

export const dynamic = 'force-dynamic';

// ==========================================
// CACHE EM MEMÓRIA — Evita readFileSync a cada request
// ==========================================
let cachedState: ReturnType<typeof readStateFromDisk> | null = null;
let cacheValid = false;

function readStateFromDisk() {
  if (!fs.existsSync(PATHS.STATE_FILE)) {
    return { fila: [], historico: [], tocando: null, jogadores: [], config: { ...DEFAULT_CONFIG } };
  }

  try {
    const data = fs.readFileSync(PATHS.STATE_FILE, 'utf-8');
    const parsed = JSON.parse(data);
    return {
      fila: parsed.fila || [],
      historico: parsed.historico || [],
      tocando: parsed.tocando || null,
      jogadores: parsed.jogadores || [],
      config: { ...DEFAULT_CONFIG, ...(parsed.config || {}) },
    };
  } catch {
    return { fila: [], historico: [], tocando: null, jogadores: [], config: { ...DEFAULT_CONFIG } };
  }
}

function getState() {
  if (cacheValid && cachedState) return cachedState;
  cachedState = readStateFromDisk();
  cacheValid = true;
  return cachedState;
}

function saveState(state: ReturnType<typeof getState>) {
  // Salva sem formatação — ~40% menor e mais rápido para serializar
  fs.writeFileSync(PATHS.STATE_FILE, JSON.stringify(state), 'utf-8');
  cachedState = state;
  cacheValid = true;
}

// Invalidar cache se o arquivo for alterado externamente (ex: outro processo)
try {
  fs.watch(PATHS.STATE_FILE, { persistent: false }, () => {
    cacheValid = false;
  });
} catch { /* Ignorar — cache será invalidado no próximo getState() */ }

// ==========================================
// FUNÇÕES DE SCORING (portadas do cliente)
// ==========================================

/** Converte frequência em Hz para nota MIDI */
function noteFromPitch(frequency: number): number {
  return Math.round(12 * (Math.log(frequency / 440) / Math.log(2))) + 69;
}

/** Compara pitch do jogador com gabarito, ignorando oitavas */
function checkPitchMatch(userFreq: number, expectedFreq: number, tolerancia: number): boolean {
  const expectedMidi = noteFromPitch(expectedFreq);
  const userMidi = noteFromPitch(userFreq);

  let diffMidi = (userMidi - expectedMidi) % 12;
  if (diffMidi > 6) diffMidi -= 12;
  if (diffMidi < -6) diffMidi += 12;

  return Math.abs(diffMidi) <= tolerancia;
}

const TOLERANCIA_DIFICULDADE = 2.5;

/**
 * Calcula a pontuação a partir de um scoreMap (timestamps → frequências)
 * comparando com o gabarito (notas.json).
 */
function calcularScoreFromMap(
  scoreMap: Record<string, number>,
  gabarito: { t: number; f: number }[]
): number {
  if (!gabarito || gabarito.length === 0) return 0;

  const notasAlcancadas = new Set<number>();
  let score = 0;

  for (const [timeStr, userFreq] of Object.entries(scoreMap)) {
    const time = parseFloat(timeStr);
    if (isNaN(time) || userFreq <= 0) continue;

    // Encontrar a nota do gabarito mais próxima dentro de ±0.15s
    const expectedIndex = gabarito.findIndex(n => Math.abs(n.t - time) < 0.15);
    if (expectedIndex === -1) continue;

    // Cada nota só pode ser acertada uma vez
    if (notasAlcancadas.has(expectedIndex)) continue;

    const expected = gabarito[expectedIndex];
    if (checkPitchMatch(userFreq, expected.f, TOLERANCIA_DIFICULDADE)) {
      notasAlcancadas.add(expectedIndex);
      score++;
    }
  }

  return score;
}

export async function GET() {
  return NextResponse.json(getState());
}

export async function POST(request: Request) {
  const body = await request.json();
  const state = getState();

  switch (body.action) {
    case 'ADD':
      state.fila.push(body.item);
      break;

    case 'REMOVE':
      state.fila = state.fila.filter((i: any) => i.id !== body.id);
      break;

    case 'SET_HOST_TYPE':
      state.config.hostType = body.type;
      break;

    case 'SET_VOLUME':
      state.config.volumeGeral = body.volume;
      break;

    case 'SET_CONFIG':
      if (body.volumeGeral !== undefined) state.config.volumeGeral = body.volumeGeral;
      if (body.instVolume !== undefined) state.config.instVolume = body.instVolume;
      if (body.vocVolume !== undefined) state.config.vocVolume = body.vocVolume;
      if (body.vocalsEnabled !== undefined) state.config.vocalsEnabled = body.vocalsEnabled;
      if (body.micEffectsEnabled !== undefined) state.config.micEffectsEnabled = body.micEffectsEnabled;
      if (body.micEnabled !== undefined) state.config.micEnabled = body.micEnabled;
      if (body.latencyCelular !== undefined) state.config.latencyCelular = body.latencyCelular;
      if (body.latencyPC !== undefined) state.config.latencyPC = body.latencyPC;
      if (body.scoringEnabled !== undefined) state.config.scoringEnabled = body.scoringEnabled;
      break;

    case 'TOGGLE_PLAY':
      if (state.tocando) {
        state.tocando.isPlaying = !state.tocando.isPlaying;
        state.tocando.syncTimestamp = Date.now();
      }
      break;

    case 'PLAY': {
      const idx = state.fila.findIndex((i: any) => i.id === body.id);
      if (idx !== -1) {
        state.tocando = {
          ...state.fila[idx],
          fase: 'lobby',
          syncTime: 0,
          syncTimestamp: Date.now(),
          isPlaying: false,
        };
        state.jogadores = [];
        state.config.micEnabled = false;
        state.fila.splice(idx, 1);
      }
      break;
    }

    case 'JOIN_LOBBY':
      if (state.tocando?.fase === 'lobby') {
        if (!state.jogadores.find((j: any) => j.id === body.player.id)) {
          state.jogadores.push({ ...body.player, score: 0 });
        }
      }
      break;

    case 'UPDATE_PLAYER': {
      const player = state.jogadores.find((j: any) => j.id === body.player?.id);
      if (player) {
        if (body.player.nome !== undefined) player.nome = body.player.nome;
        if (body.player.foto !== undefined) player.foto = body.player.foto;
        if (body.player.deviceId !== undefined) player.deviceId = body.player.deviceId;
      }
      break;
    }

    case 'START_SONG':
      if (state.tocando) {
        state.tocando.fase = 'cantando';
        state.tocando.syncTime = 0;
        state.tocando.syncTimestamp = Date.now();
        state.tocando.isPlaying = false;
        state.config.micEnabled = false;
      }
      break;

    case 'SUBMIT_SCORE_MAP': {
      // Novo sistema de pontuação: recebe mapa de timestamps e calcula score no servidor
      if (state.config.scoringEnabled === false) break;

      const { playerId, scoreMap } = body;
      if (!playerId || !scoreMap || !state.tocando) break;

      const player = state.jogadores.find((j: any) => j.id === playerId);
      if (!player) break;

      // Carregar gabarito da música
      const songId = state.tocando.folder || state.tocando.id;
      const notasPath = PATHS.notasJson(songId);

      if (fs.existsSync(notasPath)) {
        try {
          const gabarito = JSON.parse(fs.readFileSync(notasPath, 'utf-8'));
          const score = calcularScoreFromMap(scoreMap, gabarito);
          player.score = score;
        } catch (e) {
          console.error('Erro ao calcular score do mapa:', e);
        }
      }
      break;
    }

    case 'FINISH':
      if (state.tocando) {
        // --- Obter o ID da pasta correto (folder para novos, ou id para existentes) ---
        const songId = state.tocando.folder || state.tocando.id;
        const folderPath = path.join(PATHS.BIBLIOTECA, songId);

        // --- Tentar carregar maxScore do notas.json ---
        let maxScore = 0;
        const notasPath = PATHS.notasJson(songId);
        if (fs.existsSync(notasPath)) {
          try {
            const notas = JSON.parse(fs.readFileSync(notasPath, 'utf-8'));
            maxScore = notas.length;
          } catch (e) {
            console.error('Erro ao ler notas.json para maxScore:', e);
          }
        }
        state.tocando.maxScore = maxScore;

        // --- Atualizar leaderboard da música no disco se ela foi concluída ---
        if (body.completed) {
          try {
            if (fs.existsSync(folderPath)) {
              const leaderboardPath = path.join(folderPath, 'leaderboard.json');
              let leaderboard: any[] = [];
              if (fs.existsSync(leaderboardPath)) {
                try {
                  leaderboard = JSON.parse(fs.readFileSync(leaderboardPath, 'utf-8'));
                } catch (e) {
                  console.error('Erro ao ler leaderboard.json:', e);
                }
              }

              // Atualiza recordes de cada cantor que cantou e fez pontos
              state.jogadores.forEach((player: any) => {
                if (!player.nome || player.score <= 0) return;
                const normalizedName = player.nome.trim();
                const idx = leaderboard.findIndex(
                  (entry: any) => entry.nome.trim().toLowerCase() === normalizedName.toLowerCase()
                );

                if (idx !== -1) {
                  // Atualiza se a nova pontuação for melhor
                  if (player.score > leaderboard[idx].score) {
                    leaderboard[idx].score = player.score;
                    leaderboard[idx].date = Date.now();
                  }
                } else {
                  leaderboard.push({
                    nome: normalizedName,
                    score: player.score,
                    date: Date.now()
                  });
                }
              });

              // Ordena decrescente
              leaderboard.sort((a, b) => b.score - a.score);

              // Grava de volta no disco
              fs.writeFileSync(leaderboardPath, JSON.stringify(leaderboard, null, 2), 'utf-8');
            }
          } catch (err) {
            console.error('Falha ao gravar leaderboard ao finalizar música:', err);
          }
        }

        // --- Adicionar ao histórico e limpar ---
        state.historico.unshift({
          ...state.tocando,
          leaderboard: [...state.jogadores].sort((a: any, b: any) => b.score - a.score),
        });
        state.tocando = null;
        state.jogadores = [];
      }
      break;

    case 'CANCEL':
      if (state.tocando) {
        const { fase, syncTime, syncTimestamp, isPlaying, ...pristineItem } = state.tocando;
        state.fila.unshift(pristineItem);
        state.tocando = null;
        state.jogadores = [];
      }
      break;

    case 'CLEAR_HISTORY':
      state.historico = [];
      break;

    case 'SYNC_TIME':
      if (state.tocando) {
        state.tocando.syncTime = body.time;
        state.tocando.syncTimestamp = Date.now();
        if (body.isPlaying !== undefined) {
          state.tocando.isPlaying = body.isPlaying;
        }
      }
      break;

    case 'MOVE': {
      const { index, direction } = body;
      if (index >= 0 && index < state.fila.length && index + direction >= 0 && index + direction < state.fila.length) {
        const temp = state.fila[index];
        state.fila[index] = state.fila[index + direction];
        state.fila[index + direction] = temp;
      }
      break;
    }

    case 'SHUFFLE': {
      // Fisher-Yates shuffle — embaralha a fila de forma uniforme
      for (let i = state.fila.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [state.fila[i], state.fila[j]] = [state.fila[j], state.fila[i]];
      }
      break;
    }

    case 'UPDATE_DATA': {
      const item = state.fila.find((i: any) => i.id === body.id);
      if (item) {
        if (body.status !== undefined) item.status = body.status;
        if (body.instrumentalUrl !== undefined) item.instrumentalUrl = body.instrumentalUrl;
        if (body.vocalsUrl !== undefined) item.vocalsUrl = body.vocalsUrl;
        if (body.folder !== undefined) item.folder = body.folder;
      }
      break;
    }
  }

  saveState(state);

  // Emitir notificação instantânea para ações que precisam de resposta imediata.
  // SYNC_TIME é de alta frequência e propaga via file watcher.
  const INSTANT_ACTIONS = ['TOGGLE_PLAY', 'PLAY', 'START_SONG', 'FINISH', 'CANCEL', 'ADD', 'REMOVE', 'MOVE', 'SHUFFLE', 'CLEAR_HISTORY', 'SET_CONFIG', 'SUBMIT_SCORE_MAP'];
  if (INSTANT_ACTIONS.includes(body.action)) {
    liveEmitter.emit('state-change');
  }

  return NextResponse.json(state);
}