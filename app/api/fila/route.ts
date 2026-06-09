import { NextResponse } from 'next/server';
import fs from 'fs';

export const dynamic = 'force-dynamic';

const stateFile = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\estado_fila.json`;

function getState() {
  const defaultConfig = { 
    hostType: 'pc',  // PC é o modo principal agora
    volumeGeral: 1.0, 
    instVolume: 1.0, 
    vocVolume: 0.5, 
    vocalsEnabled: false,
    micEffectsEnabled: true
  };

  if (!fs.existsSync(stateFile)) {
    return { fila: [], historico: [], tocando: null, jogadores: [], config: defaultConfig };
  }
  
  try {
    const data = fs.readFileSync(stateFile, 'utf-8');
    const parsed = JSON.parse(data);
    return {
      fila: parsed.fila || [],
      historico: parsed.historico || [],
      tocando: parsed.tocando || null,
      jogadores: parsed.jogadores || [],
      config: { ...defaultConfig, ...(parsed.config || {}) }
    };
  } catch {
    return { fila: [], historico: [], tocando: null, jogadores: [], config: defaultConfig };
  }
}

function saveState(state: any) {
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf-8');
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
        const isPcMode = state.config.hostType === 'pc';
        state.tocando = {
          ...state.fila[idx],
          fase: 'lobby',  // MUDANÇA: Sempre abre lobby, tanto PC quanto TV
          syncTime: 0,
          syncTimestamp: Date.now(),
          isPlaying: false  // Começa pausado até o lobby iniciar
        };
        // MUDANÇA: Não cria jogador automático — o lobby cuida de registrar jogadores
        state.jogadores = [];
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

    case 'START_SONG':
      if (state.tocando) {
        state.tocando.fase = 'cantando';
        state.tocando.syncTime = 0;
        state.tocando.syncTimestamp = Date.now();
        state.tocando.isPlaying = true;
      }
      break;

    case 'FINISH':
      if (state.tocando) {
        state.historico.unshift({
          ...state.tocando,
          leaderboard: [...state.jogadores].sort((a, b) => b.score - a.score)
        });
        state.tocando = null;
        state.jogadores = [];
      }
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

    case 'ADD_SCORE': {
      const player = state.jogadores.find((j: any) => j.id === body.playerId);
      if (player) player.score += body.points;
      break;
    }

    case 'MOVE': {
      const { index, direction } = body;
      if (index >= 0 && index < state.fila.length && index + direction >= 0 && index + direction < state.fila.length) {
        const temp = state.fila[index];
        state.fila[index] = state.fila[index + direction];
        state.fila[index + direction] = temp;
      }
      break;
    }

    case 'UPDATE_DATA': {
      const item = state.fila.find((i: any) => i.id === body.id);
      if (item) {
        if (body.status) item.status = body.status;
        if (body.instrumentalUrl) item.instrumentalUrl = body.instrumentalUrl;
        if (body.vocalsUrl) item.vocalsUrl = body.vocalsUrl;
      }
      break;
    }
  }
  
  saveState(state);
  return NextResponse.json(state);
}