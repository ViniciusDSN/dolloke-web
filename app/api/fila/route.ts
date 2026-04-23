import { NextResponse } from 'next/server';
import fs from 'fs';

export const dynamic = 'force-dynamic';

const stateFile = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\estado_fila.json`;

function getState() {
  if (!fs.existsSync(stateFile)) {
    return { fila: [], historico: [], tocando: null, jogadores: [], config: { hostType: 'tv', volumeGeral: 1.0 } };
  }
  try {
    const data = fs.readFileSync(stateFile, 'utf-8');
    const parsed = JSON.parse(data);
    return {
      fila: parsed.fila || [],
      historico: parsed.historico || [],
      tocando: parsed.tocando || null,
      jogadores: parsed.jogadores || [],
      config: parsed.config || { hostType: 'tv', volumeGeral: 1.0 }
    };
  } catch {
    return { fila: [], historico: [], tocando: null, jogadores: [], config: { hostType: 'tv', volumeGeral: 1.0 } };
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
      if (!state.config) state.config = { hostType: 'tv', volumeGeral: 1.0 };
      state.config.hostType = body.type;
      break;

    case 'SET_VOLUME':
      if (!state.config) state.config = { hostType: 'tv', volumeGeral: 1.0 };
      state.config.volumeGeral = body.volume;
      break;

    case 'PLAY':
      const idx = state.fila.findIndex((i: any) => i.id === body.id);
      if (idx !== -1) {
        const isPcMode = state.config?.hostType === 'pc';
        state.tocando = {
          ...state.fila[idx],
          fase: isPcMode ? 'cantando' : 'lobby', 
          syncTime: 0,
          syncTimestamp: Date.now(),
          isPlaying: isPcMode // Se pular o lobby, já avisa que tá tocando
        };
        state.jogadores = isPcMode ? [{ id: 'local-pc', nome: 'Cantor Local (PC)', foto: null, score: 0 }] : [];
        state.fila.splice(idx, 1);
      }
      break;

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
        // ZERA O RELÓGIO: Assim que o show começa, os 30s do lobby são apagados!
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
          state.tocando.isPlaying = body.isPlaying; // Sincroniza o botão de Pause da TV
        }
      }
      break;

    case 'ADD_SCORE':
      const player = state.jogadores.find((j: any) => j.id === body.playerId);
      if (player) player.score += body.points;
      break;

    case 'MOVE':
      const { index, direction } = body;
      if (index >= 0 && index < state.fila.length && index + direction >= 0 && index + direction < state.fila.length) {
        const temp = state.fila[index];
        state.fila[index] = state.fila[index + direction];
        state.fila[index + direction] = temp;
      }
      break;

    case 'UPDATE_DATA':
      const item = state.fila.find((i: any) => i.id === body.id);
      if (item) {
        if (body.status) item.status = body.status;
        if (body.instrumentalUrl) item.instrumentalUrl = body.instrumentalUrl;
        if (body.vocalsUrl) item.vocalsUrl = body.vocalsUrl;
      }
      break;
  }
  
  saveState(state);
  return NextResponse.json(state);
}