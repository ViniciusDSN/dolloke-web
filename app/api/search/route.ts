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
      id: v.videoId, 
      title: v.title, 
      url: v.url, 
      thumbnail: v.thumbnail, 
      author: v.author.name, 
      durationText: v.timestamp, 
      seconds: v.seconds // Usaremos os segundos para comparar com a letra!
    }));

    let lyrics = Array.isArray(lrcData) ? lrcData.filter((track: any) => track.syncedLyrics) : [];

    // === O MOTOR DE INTELIGÊNCIA "LRC MAIS PROVÁVEL" ===
    if (videos.length > 0 && lyrics.length > 0) {
      const topYt = videos[0]; // Assume que o 1º vídeo do YT é o correto
      const ytStr = (topYt.title + " " + topYt.author).toLowerCase();

      lyrics.sort((a, b) => {
        let scoreA = 0;
        let scoreB = 0;

        // 1. Duração exata ou parecida (Margem de 5 segundos) -> A prova de ouro do Karaokê!
        if (Math.abs(a.duration - topYt.seconds) <= 5) scoreA += 50;
        if (Math.abs(b.duration - topYt.seconds) <= 5) scoreB += 50;

        // 2. O Artista do LRC foi citado no título ou no canal do vídeo?
        if (ytStr.includes(a.artistName.toLowerCase())) scoreA += 30;
        if (ytStr.includes(b.artistName.toLowerCase())) scoreB += 30;

        // 3. O nome da música bate perfeitamente com o que o usuário digitou?
        if (a.trackName.toLowerCase().includes(q.toLowerCase())) scoreA += 10;
        if (b.trackName.toLowerCase().includes(q.toLowerCase())) scoreB += 10;

        return scoreB - scoreA; // Reordena do maior para o menor
      });
    }

    // Pega apenas os 8 melhores após a reordenação
    lyrics = lyrics.slice(0, 8);

    return NextResponse.json({ videos, lyrics });
  } catch (error) {
    console.error("Erro na busca:", error);
    return NextResponse.json({ error: 'Falha na busca' }, { status: 500 });
  }
}