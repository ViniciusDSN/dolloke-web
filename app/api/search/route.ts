import { NextResponse } from 'next/server';
import ytSearch from 'yt-search';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q');

  if (!q) return NextResponse.json({ error: 'Termo vazio' }, { status: 400 });

  try {
    const [ytResult, lrcResponse] = await Promise.all([
      ytSearch(q + ' audio'),
      fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`)
    ]);

    const lrcData = await lrcResponse.json();

    const videos = ytResult.videos.slice(0, 8).map(v => ({
      id: v.videoId, title: v.title, url: v.url, thumbnail: v.thumbnail, author: v.author.name, durationText: v.timestamp, seconds: v.seconds
    }));

    // Filtra apenas o que é relevante e separa por tipo
    let lyrics = Array.isArray(lrcData) ? lrcData.map((track: any) => ({
      id: track.id,
      trackName: track.trackName,
      artistName: track.artistName,
      duration: track.duration,
      syncedLyrics: track.syncedLyrics,
      plainLyrics: track.plainLyrics
    })).filter(t => t.syncedLyrics || t.plainLyrics) : [];

    // Reordena (priorizando sincronizadas que batem com o tempo do vídeo)
    if (videos.length > 0 && lyrics.length > 0) {
      const topYt = videos[0];
      lyrics.sort((a, b) => {
        let scoreA = a.syncedLyrics ? 100 : 0;
        let scoreB = b.syncedLyrics ? 100 : 0;
        if (Math.abs(a.duration - topYt.seconds) <= 5) scoreA += 50;
        if (Math.abs(b.duration - topYt.seconds) <= 5) scoreB += 50;
        return scoreB - scoreA;
      });
    }

    return NextResponse.json({ videos, lyrics: lyrics.slice(0, 8) });
  } catch (error) {
    return NextResponse.json({ error: 'Falha na busca' }, { status: 500 });
  }
}