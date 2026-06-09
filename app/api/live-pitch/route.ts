import { NextResponse } from 'next/server';
import { liveEmitter, livePitches } from '../_shared/liveState';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { playerId, pitch } = await request.json();

    if (!playerId || pitch === undefined) {
      return NextResponse.json({ error: 'Parâmetros inválidos' }, { status: 400 });
    }

    // Salva no cache em memória
    livePitches[playerId] = pitch;

    // Emite o evento em tempo real para o sse
    liveEmitter.emit('pitch-update', { playerId, pitch });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
