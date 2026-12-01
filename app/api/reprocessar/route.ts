import { NextResponse } from 'next/server';
import { enfileirarReprocessamento, type Etapa } from '@/lib/server/jobs';
import { listarBiblioteca, obterMusica } from '@/lib/server/library';
import { songIdValido } from '@/lib/server/safe';

// Reprocessa uma música (ou a biblioteca toda) sem baixar de novo:
//   separar = refaz a separação de voz (ex.: modelo novo)
//   notas   = refaz o gabarito de notas
//   letra   = alinha a letra palavra por palavra (e confere com o Whisper)
//   volume  = mede o volume (normalização) e converte WAV antigo para MP3

export const dynamic = 'force-dynamic';

const ETAPAS: Etapa[] = ['separar', 'notas', 'letra', 'volume'];

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, erro: 'JSON inválido' }, { status: 400 });
  }
  const etapas = (Array.isArray(body.etapas) ? body.etapas : []).filter((e): e is Etapa =>
    ETAPAS.includes(e as Etapa),
  );
  if (!etapas.length) return NextResponse.json({ ok: false, erro: 'Escolha o que reprocessar' }, { status: 400 });

  if (body.todas === true) {
    const musicas = listarBiblioteca().filter(m => m.pronto);
    for (const m of musicas) enfileirarReprocessamento(m.id, m.titulo, etapas);
    return NextResponse.json({ ok: true, total: musicas.length });
  }

  if (!songIdValido(body.songId)) return NextResponse.json({ ok: false, erro: 'Música inválida' }, { status: 400 });
  const m = obterMusica(body.songId);
  if (!m) return NextResponse.json({ ok: false, erro: 'Música não encontrada' }, { status: 404 });
  const job = enfileirarReprocessamento(m.id, m.titulo, etapas);
  return NextResponse.json({ ok: true, jobId: job.id });
}
