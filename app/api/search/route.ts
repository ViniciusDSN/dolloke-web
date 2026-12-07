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

/**
 * Busca com o filtro "Músicas" do YouTube Music: devolve as faixas dos canais "Artista - Topic",
 * que são só o áudio do álbum (sem introdução/fim de clipe). Se falhar, a busca segue sem elas.
 */
async function buscarMusicas(q: string): Promise<YtResult[]> {
  const r = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', 'User-Agent': 'Mozilla/5.0' },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241127.01.00', hl: 'pt', gl: 'BR' } },
      query: q,
      params: 'EgWKAQIIAWoKEAkQBRAKEAMQBA==', // filtro "Músicas"
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) return [];
  // JSON interno do YouTube Music, sem tipos publicados: acessado com "?." campo a campo
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Json = Record<string, any>;
  const itens: Json[] = [];
  const andar = (o: unknown) => {
    if (!o || typeof o !== 'object') return;
    const x = o as Json;
    if (x.musicResponsiveListItemRenderer) itens.push(x.musicResponsiveListItemRenderer);
    else for (const v of Object.values(x)) andar(v);
  };
  andar(await r.json());

  const saida: YtResult[] = [];
  for (const it of itens.slice(0, 6)) {
    const runs = (i: number): { text: string }[] =>
      it.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
    const id: string | undefined = it.playlistItemData?.videoId;
    const titulo = runs(0).map(x => x.text).join('').trim();
    // "Artista • Álbum • 3:44"
    const partes = runs(1).map(x => x.text).join('').split(' • ').map(s => s.trim());
    const durationText = partes.at(-1) || '';
    if (!id || !titulo || !/^\d+(:\d{2}){1,2}$/.test(durationText)) continue;
    const seconds = durationText.split(':').reduce((acc, n) => acc * 60 + Number(n), 0);
    const capas: { url: string }[] = it.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
    const capa = capas.at(-1)?.url?.replace(/=w\d+-h\d+/, '=w544-h544'); // capa do álbum, quadrada
    saida.push({
      id,
      title: titulo,
      url: `https://www.youtube.com/watch?v=${id}`,
      thumbnail: capa || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      author: `${partes[0]} - Topic`,
      durationText,
      seconds,
      audio: true,
    });
  }
  return saida;
}

function buscarLetras(q: string): Promise<unknown> {
  return fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(8000),
  }).then(r => (r.ok ? r.json() : []));
}

function lerLetras(v: unknown): LrcResult[] {
  if (!Array.isArray(v)) return [];
  return (v as Record<string, unknown>[])
    .map(t => ({
      id: Number(t.id),
      trackName: String(t.trackName ?? ''),
      artistName: String(t.artistName ?? ''),
      duration: Number(t.duration) || 0,
      syncedLyrics: typeof t.syncedLyrics === 'string' ? t.syncedLyrics : null,
      plainLyrics: typeof t.plainLyrics === 'string' ? t.plainLyrics : null,
    }))
    .filter(t => t.syncedLyrics || t.plainLyrics);
}

/** "Artista - Música (Official Video) [4K]" vira "Artista Música" para o lrclib */
function limparTitulo(s: string): string {
  return s
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(official|oficial|video|v[ií]deo|clipe|audio|[áa]udio|lyrics?|letra|hd|4k|visualizer|ft\.?|feat\.?)\b/gi, ' ')
    .replace(/[-–|•"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 200);
  if (!q) return NextResponse.json({ error: 'Termo vazio' }, { status: 400 });
  const busca = palavras(q);

  // a busca do YouTube às vezes falha ou volta vazia: tenta mais uma vez antes de desistir
  const buscarYt = async () => {
    try {
      const r = await ytSearch(q + ' audio');
      if (r.videos.length) return r;
    } catch {}
    return ytSearch(q + ' audio');
  };

  const [yt, lrc, musicas] = await Promise.allSettled([
    buscarYt(),
    buscarLetras(q),
    buscarMusicas(q),
  ]);

  // faixas só de áudio que batem com a busca (e não são ao vivo/remix/etc., a menos que pedido):
  // vão para o topo, à frente do clipe oficial
  const audios =
    musicas.status === 'fulfilled'
      ? musicas.value
          .filter(m => cobertura(busca, `${m.title} ${m.author}`) >= 0.6 && cobertura(busca, m.title) > 0)
          .filter(m => !RUIM.some(r => r.re.test(m.title) && !r.re.test(q)))
          // a mesma faixa costuma vir duas vezes (single e álbum): fica a primeira
          .filter((m, i, l) => l.findIndex(o => normalizar(o.title + o.author) === normalizar(m.title + m.author)) === i)
          .slice(0, 3)
      : [];
  if (musicas.status === 'rejected') console.warn('[search] YouTube Music falhou:', musicas.reason);

  let videos: YtResult[] = [];
  if (yt.status === 'fulfilled' || audios.length) {
    const doYt = yt.status === 'fulfilled' ? yt.value.videos.slice(0, 15) : [];
    const ids = new Set(audios.map(a => a.id));
    videos = [...audios, ...doYt.filter(v => !ids.has(v.videoId)).map(v => ({
      id: v.videoId,
      title: v.title,
      url: v.url,
      thumbnail: v.thumbnail || v.image || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      author: v.author.name,
      durationText: v.timestamp,
      seconds: v.seconds,
    }))];
    const pontos = new Map(videos.map(v => [v.id, pontuarVideo(v, busca, q) + (v.audio ? 80 : 0)]));
    videos.sort((a, b) => (pontos.get(b.id) ?? 0) - (pontos.get(a.id) ?? 0));
    videos = videos.slice(0, 8);
  }

  let lyrics: LrcResult[] = lrc.status === 'fulfilled' ? lerLetras(lrc.value) : [];

  // o lrclib só acha com o nome certinho; o YouTube aguenta erro de digitação.
  // Com poucas letras, busca de novo sem acento e com o nome que o YouTube corrigiu.
  if (lyrics.length < 3) {
    const tentativas = new Set<string>();
    const semAcento = normalizar(q);
    if (semAcento && semAcento !== q.toLowerCase()) tentativas.add(semAcento);
    const m = musicas.status === 'fulfilled' ? musicas.value[0] : undefined;
    if (m) tentativas.add(limparTitulo(`${m.title} ${m.author.replace(/ - Topic$/, '')}`));
    if (videos[0]) tentativas.add(limparTitulo(videos[0].title));
    tentativas.delete(q);
    tentativas.delete('');
    const extras = await Promise.allSettled([...tentativas].slice(0, 3).map(buscarLetras));
    const vistos = new Set(lyrics.map(l => l.id));
    for (const r of extras) {
      if (r.status !== 'fulfilled') continue;
      for (const l of lerLetras(r.value)) {
        if (vistos.has(l.id)) continue;
        vistos.add(l.id);
        lyrics.push(l);
      }
    }
  }

  if (lyrics.length) {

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

  if (yt.status === 'rejected') console.warn('[search] YouTube falhou:', yt.reason);
  if (yt.status === 'rejected' && lrc.status === 'rejected' && !audios.length) {
    return NextResponse.json({ error: 'Falha na busca' }, { status: 502 });
  }
  return NextResponse.json({ videos, lyrics });
}
