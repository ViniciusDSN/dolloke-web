import { NextResponse } from 'next/server';
import { listarHistorico, aplicarAcao } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const limite = parseInt(new URL(request.url).searchParams.get('limite') || '20', 10) || 20;
  return NextResponse.json(listarHistorico(limite));
}

export async function DELETE() {
  return NextResponse.json(aplicarAcao({ action: 'CLEAR_HISTORY' }));
}
