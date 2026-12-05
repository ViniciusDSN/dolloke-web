import { NextResponse } from 'next/server';
import { aplicarAcao, estadoPara, getState } from '@/lib/server/store';
import { aparelhoValido } from '@/lib/server/safe';
import { atualizarNotasAntigas } from '@/lib/server/jobs';

// Ações da fila / partida. Responde só { ok } (antes devolvia o estado inteiro de 9 MB).

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const d = new URL(req.url).searchParams.get('d');
  return NextResponse.json(estadoPara(aparelhoValido(d) ? d : null));
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, erro: 'JSON inválido' }, { status: 400 });
  }
  const r = aplicarAcao(body);
  // música da biblioteca com gabarito antigo: refaz as notas enquanto espera a vez
  if (r.ok && body.action === 'ADD_SONG' && typeof body.songId === 'string') {
    const item = getState().fila.findLast(i => i.songId === body.songId);
    atualizarNotasAntigas(body.songId, item?.titulo ?? body.songId);
  }
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
