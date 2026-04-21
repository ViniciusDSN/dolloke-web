import { NextResponse } from 'next/server';
import ytSearch from 'yt-search';

export async function GET(request: Request) {
  // Pega o termo de busca da URL (ex: /api/youtube?q=evidencias)
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q');

  if (!query) {
    return NextResponse.json({ error: 'Termo de busca (q) é obrigatório' }, { status: 400 });
  }

  try {
    // Faz a busca no YouTube
    const result = await ytSearch(query);
    
    // Pegamos apenas os 5 primeiros vídeos para não pesar a interface
    const videos = result.videos.slice(0, 5).map(v => ({
      id: v.videoId,
      title: v.title,
      url: v.url,
      thumbnail: v.thumbnail,
      author: v.author.name,
      duration: v.timestamp
    }));

    return NextResponse.json(videos);
  } catch (error) {
    console.error("Erro ao buscar no YouTube:", error);
    return NextResponse.json({ error: 'Falha na busca' }, { status: 500 });
  }
}