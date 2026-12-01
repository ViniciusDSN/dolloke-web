import { NextResponse } from 'next/server';
import { songIdValido } from '@/lib/server/safe';
import { notasDaMusica } from '@/lib/server/store';

// Gabarito de notas (formato v2: segmentos {s, e, m}). O formato antigo é convertido na leitura.

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ song: string }> }) {
  const { song } = await ctx.params;
  if (!songIdValido(song)) return NextResponse.json({ error: 'Música inválida' }, { status: 400 });
  return NextResponse.json({ versao: 2, notas: notasDaMusica(song) });
}
