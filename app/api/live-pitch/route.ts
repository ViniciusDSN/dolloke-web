import { NextResponse } from 'next/server';
import { liveEmitter, livePitches } from '../_shared/liveState';

export const dynamic = 'force-dynamic';

type LivePitchSampleInput = {
  pitch?: unknown;
  capturedAt?: unknown;
};

type LivePitchRequestBody = {
  playerId?: unknown;
  pitch?: unknown;
  samples?: unknown;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as LivePitchRequestBody;
    const playerId = typeof body.playerId === 'string' ? body.playerId.trim() : '';

    if (!playerId) {
      return NextResponse.json({ error: 'Parâmetros inválidos' }, { status: 400 });
    }

    const serverReceivedAt = Date.now();
    const payloads: Array<{ pitch: number; capturedAt?: number; serverReceivedAt: number }> = [];

    if (Array.isArray(body.samples)) {
      for (const sample of body.samples as LivePitchSampleInput[]) {
        if (!sample || typeof sample.pitch !== 'number' || !Number.isFinite(sample.pitch)) continue;

        const capturedAt =
          typeof sample.capturedAt === 'number' && Number.isFinite(sample.capturedAt)
            ? sample.capturedAt
            : undefined;

        payloads.push({
          pitch: sample.pitch,
          capturedAt,
          serverReceivedAt,
        });
      }
    }

    if (payloads.length === 0 && typeof body.pitch === 'number' && Number.isFinite(body.pitch)) {
      payloads.push({ pitch: body.pitch, serverReceivedAt });
    }

    if (payloads.length === 0) {
      return NextResponse.json({ error: 'Parâmetros inválidos' }, { status: 400 });
    }

    for (const payload of payloads) {
      livePitches[playerId] = payload.pitch;
      liveEmitter.emit('pitch-update', {
        playerId,
        pitch: payload.pitch,
        capturedAt: payload.capturedAt,
        serverReceivedAt: payload.serverReceivedAt,
      });
    }

    return NextResponse.json({ success: true, accepted: payloads.length });
  } catch {
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
