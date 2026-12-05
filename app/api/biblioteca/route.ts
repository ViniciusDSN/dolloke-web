import { NextResponse } from 'next/server';
import {
  listarBiblioteca,
  lerLeaderboard,
  moverParaLixeira,
  obterMusica,
  salvarInfo,
  salvarLeaderboard,
} from '@/lib/server/library';
import { aparelhoValido, songDir, songIdValido, textoCurto } from '@/lib/server/safe';
import { ocultasNaBiblioteca } from '@/lib/server/store';
import type { LeaderboardEntry } from '@/lib/shared/types';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  // música baixada para a surpresa de outro aparelho não aparece até ser revelada
  const d = new URL(req.url).searchParams.get('d');
  const ocultas = ocultasNaBiblioteca(aparelhoValido(d) ? d : null);
  const lista = listarBiblioteca();
  return NextResponse.json(ocultas.size ? lista.filter(m => !ocultas.has(m.id)) : lista);
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const { action, id } = body;
  if (!songIdValido(id) || !songDir(id) || !obterMusica(id)) {
    return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
  }

  try {
    if (action === 'DELETE') {
      moverParaLixeira(id);
      return NextResponse.json({ success: true });
    }
    if (action === 'EDIT') {
      const titulo = textoCurto(body.titulo, 200);
      if (!titulo) return NextResponse.json({ error: 'Título é obrigatório' }, { status: 400 });
      const artista = textoCurto(body.artista, 200);
      const info = salvarInfo(id, { titulo, ...(artista ? { artista } : {}) });
      return NextResponse.json({ success: true, info });
    }
    if (action === 'UPDATE_LEADERBOARD') {
      if (!Array.isArray(body.leaderboard)) return NextResponse.json({ error: 'Ranking inválido' }, { status: 400 });
      salvarLeaderboard(id, body.leaderboard as LeaderboardEntry[]);
      return NextResponse.json({ success: true, leaderboard: lerLeaderboard(id) });
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Erro interno' }, { status: 500 });
  }
  return NextResponse.json({ error: 'Ação inválida' }, { status: 400 });
}
