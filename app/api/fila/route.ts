import { NextResponse } from 'next/server';
import { aplicarAcao, getState } from '@/lib/server/store';

// Ações da fila / partida. Responde só { ok } (antes devolvia o estado inteiro de 9 MB).

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(getState());
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, erro: 'JSON inválido' }, { status: 400 });
  }
  const r = aplicarAcao(body);
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
