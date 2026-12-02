import { NextResponse } from 'next/server';
import type { LrcResult } from '@/lib/shared/types';

// Busca só de letras no lrclib (usada no "Editar música" para trocar a letra sem baixar de novo).
// ?q=texto&dur=segundos: as de duração mais próxima e com tempo por linha vêm primeiro.

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const u = new URL(request.url);
  const q = (u.searchParams.get('q') || '').trim().slice(0, 200);
  const dur = Number(u.searchParams.get('dur')) || 0;
  if (!q) return NextResponse.json({ error: 'Termo vazio' }, { status: 400 });

  let lista: Record<string, unknown>[] = [];
  try {
    const r = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
      headers: { 'User-Agent': 'Dolloke/2.0 (karaoke caseiro)' },
      signal: AbortSignal.timeout(8000),
    });
    lista = r.ok ? await r.json() : [];
  } catch {
    return NextResponse.json({ error: 'lrclib fora do ar' }, { status: 502 });
  }

  const letras: LrcResult[] = (Array.isArray(lista) ? lista : [])
    .map(t => ({
      id: Number(t.id),
      trackName: String(t.trackName ?? ''),
      artistName: String(t.artistName ?? ''),
      duration: Number(t.duration) || 0,
      syncedLyrics: typeof t.syncedLyrics === 'string' ? t.syncedLyrics : null,
      plainLyrics: typeof t.plainLyrics === 'string' ? t.plainLyrics : null,
    }))
    .filter(t => t.syncedLyrics || t.plainLyrics);

  const pontos = (l: LrcResult) => {
    let p = l.syncedLyrics ? 100 : 0;
    if (dur) {
      const d = Math.abs(l.duration - dur);
      p += d <= 2 ? 80 : d <= 5 ? 50 : d <= 10 ? 15 : -30;
    }
    return p;
  };
  letras.sort((a, b) => pontos(b) - pontos(a));
  return NextResponse.json({ letras: letras.slice(0, 15) });
}
