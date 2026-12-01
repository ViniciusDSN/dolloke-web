import { NextResponse } from 'next/server';
import ytSearch from 'yt-search';
import type { LrcResult, YtResult } from '@/lib/shared/types';

// Busca no YouTube + letras no lrclib, com ordenação pensada para karaokê:
// áudio oficial primeiro; ao vivo, cover, karaokê/instrumental e versões aceleradas por último.
// A letra que mais combina (artista/título/duração do vídeo escolhido) vem primeiro.

export const dynamic = 'force-dynamic';

const UA = 'Dolloke/2.0 (karaoke caseiro)';

const RUIM = [
  { re: /\b(karaok[eê]|instrumental|playback|backing track)\b/i, peso: 120 },
  { re: /\b(sped ?up|slowed|nightcore|reverb|8d|bass boosted)\b/i, peso: 80 },
  { re: /\b(ao vivo|live|cover|remix|ac[uú]stico|acoustic|tutorial|reaction|react)\b/i, peso: 45 },
];

function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function palavras(s: string): Set<string> {
  return new Set(normalizar(s).split(' ').filter(w => w.length > 1));
}

/** fração das palavras da busca que aparecem no texto */
function cobertura(busca: Set<string>, texto: string): number {
  if (!busca.size) return 0;
  const t = palavras(texto);
  let n = 0;
  for (const w of busca) if (t.has(w)) n++;
  return n / busca.size;
}

function pontuarVideo(v: YtResult, busca: Set<string>, consulta: string): number {
  let p = cobertura(busca, `${v.title} ${v.author}`) * 100;
  const t = `${v.title} ${v.author}`;
  for (const r of RUIM) if (r.re.test(t) && !r.re.test(consulta)) p -= r.peso;
  if (/ - topic$/i.test(v.author)) p += 40; // "Artista - Topic" = áudio oficial
  if (/official (audio|video)|[aá]udio oficial|clipe oficial|v[ií]deo oficial/i.test(v.title)) p += 25;
  if (v.seconds < 60 || v.seconds > 900) p -= 60;
  return p;
}

export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 200);
  if (!q) return NextResponse.json({ error: 'Termo vazio' }, { status: 400 });
  const busca = palavras(q);

  const [yt, lrc] = await Promise.allSettled([
    ytSearch(q + ' audio'),
    fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(8000),
    }).then(r => (r.ok ? r.json() : [])),
  ]);

  let videos: YtResult[] = [];
  if (yt.status === 'fulfilled') {
    videos = yt.value.videos.slice(0, 15).map(v => ({
      id: v.videoId,
      title: v.title,
      url: v.url,
      thumbnail: v.thumbnail || v.image || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      author: v.author.name,
      durationText: v.timestamp,
      seconds: v.seconds,
    }));
    const pontos = new Map(videos.map(v => [v.id, pontuarVideo(v, busca, q)]));
    videos.sort((a, b) => (pontos.get(b.id) ?? 0) - (pontos.get(a.id) ?? 0));
    videos = videos.slice(0, 8);
  }

  let lyrics: LrcResult[] = [];
  if (lrc.status === 'fulfilled' && Array.isArray(lrc.value)) {
    lyrics = (lrc.value as Record<string, unknown>[])
      .map(t => ({
        id: Number(t.id),
        trackName: String(t.trackName ?? ''),
        artistName: String(t.artistName ?? ''),
        duration: Number(t.duration) || 0,
        syncedLyrics: typeof t.syncedLyrics === 'string' ? t.syncedLyrics : null,
        plainLyrics: typeof t.plainLyrics === 'string' ? t.plainLyrics : null,
      }))
      .filter(t => t.syncedLyrics || t.plainLyrics);

    const top = videos[0];
    const pontuar = (l: LrcResult) => {
      let p = l.syncedLyrics ? 100 : 0;
      p += cobertura(busca, `${l.trackName} ${l.artistName}`) * 60;
      if (top) {
        const d = Math.abs(l.duration - top.seconds);
        if (d <= 2) p += 70;
        else if (d <= 5) p += 45;
        else if (d <= 10) p += 15;
        else p -= 20;
        p += cobertura(palavras(l.trackName), top.title) * 30;
      }
      return p;
    };
    const pontos = new Map(lyrics.map(l => [l.id, pontuar(l)]));
    lyrics.sort((a, b) => (pontos.get(b.id) ?? 0) - (pontos.get(a.id) ?? 0));
    lyrics = lyrics.slice(0, 8);
  }

  if (yt.status === 'rejected' && lrc.status === 'rejected') {
    return NextResponse.json({ error: 'Falha na busca' }, { status: 502 });
  }
  return NextResponse.json({ videos, lyrics });
}
