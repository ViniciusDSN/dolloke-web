import { NextResponse } from 'next/server';
import { db } from '@/lib/server/db';
import { acharPorYoutube } from '@/lib/server/library';
import { enfileirarDownload } from '@/lib/server/jobs';
import { aparelhoValido, slug, textoCurto, urlYoutube, numeroEntre } from '@/lib/server/safe';
import { adicionarNaFila, atualizarItemFila, itemDaBiblioteca, marcarSurpresa } from '@/lib/server/store';
import type { FilaItem } from '@/lib/shared/types';

// Pede uma música nova: entra na fila do karaokê na hora (como "processando")
// e o servidor baixa/separa em segundo plano, uma por vez.
// Nada de linha de comando montada com texto do usuário (antes dava para injetar comando).

export const dynamic = 'force-dynamic';

function capaValida(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 600) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, erro: 'JSON inválido' }, { status: 400 });
  }

  const yt = urlYoutube(body.ytUrl);
  if (!yt) return NextResponse.json({ ok: false, erro: 'Link do YouTube inválido' }, { status: 400 });
  const titulo = textoCurto(body.titulo, 200);
  if (!titulo) return NextResponse.json({ ok: false, erro: 'Falta o título' }, { status: 400 });
  const artista = textoCurto(body.artista, 200) || undefined;
  const lrc = typeof body.lrc === 'string' && body.lrc.length <= 200_000 ? body.lrc : undefined;
  const capaUrl = capaValida(body.capaUrl);
  const duracao = numeroEntre(body.duracao, 1, 60 * 60) ?? undefined;
  // música surpresa: só o aparelho que pediu vê o nome
  const surpresa = body.surpresa === true;
  if (surpresa && !aparelhoValido(body.aparelho)) return NextResponse.json({ ok: false, erro: 'Aparelho não identificado' }, { status: 400 });
  const marcar = (item: FilaItem, nova: boolean) => {
    if (surpresa) marcarSurpresa(item, body.aparelho as string, nova);
    return item;
  };

  // já existe na biblioteca? só coloca na fila
  const existente = acharPorYoutube(yt.id);
  if (existente?.pronto) {
    const item = itemDaBiblioteca(existente.id);
    if (item) {
      adicionarNaFila(marcar(item, false));
      return NextResponse.json({ ok: true, songId: existente.id, existente: true });
    }
  }

  const songId = existente?.id ?? `${slug(titulo, 60) || 'musica'}_${yt.id}`;

  // já está sendo processada? não duplica
  const pend = db()
    .prepare("SELECT id FROM jobs WHERE song_id = ? AND tipo = 'baixar' AND status IN ('fila','rodando')")
    .get(songId);
  if (pend) return NextResponse.json({ ok: true, songId, jobId: String(pend.id), duplicado: true });

  const filaId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  adicionarNaFila(marcar({ id: filaId, songId: null, titulo, artista, capaUrl, status: 'aguardando' }, true));
  const job = enfileirarDownload({ ytUrl: yt.url, ytId: yt.id, songId, titulo, artista, lrc, capaUrl, duracao }, filaId);
  atualizarItemFila(filaId, { jobId: job.id });

  return NextResponse.json({ ok: true, songId, jobId: job.id });
}
