import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

// O "Banco de Dados" será um arquivo JSON simples
const stateFile = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\estado_fila.json`;

function getState() {
  if (!fs.existsSync(stateFile)) {
    return { fila: [], historico: [], tocando: null };
  }
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf-8'));
  } catch {
    return { fila: [], historico: [], tocando: null };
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
    case 'PLAY':
      const idx = state.fila.findIndex((i: any) => i.id === body.id);
      if (idx !== -1) {
        state.tocando = state.fila[idx];
        state.fila.splice(idx, 1); // Tira da fila e coloca no palco
      }
      break;
    case 'FINISH':
      if (state.tocando) {
        // Guarda no topo do histórico e libera o palco
        state.historico.unshift(state.tocando); 
        state.tocando = null;
      }
      break;
    case 'UPDATE_DATA':
      const itemToUpdate = state.fila.find((i: any) => i.id === body.id);
      if (itemToUpdate) {
        if (body.status !== undefined) itemToUpdate.status = body.status;
        if (body.instrumentalUrl !== undefined) itemToUpdate.instrumentalUrl = body.instrumentalUrl;
        if (body.vocalsUrl !== undefined) itemToUpdate.vocalsUrl = body.vocalsUrl;
      }
      break;
    case 'MOVE':
      const { index, direction } = body;
      if (index >= 0 && index < state.fila.length && index + direction >= 0 && index + direction < state.fila.length) {
        const temp = state.fila[index];
        state.fila[index] = state.fila[index + direction];
        state.fila[index + direction] = temp;
      }
      break;
  }
  
  saveState(state);
  return NextResponse.json(state);
}