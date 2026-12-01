import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { execFile } from 'node:child_process';
import { arquivoMidia, type TipoMidia } from '@/lib/server/library';
import { songIdValido } from '@/lib/server/safe';

// Áudio e capa das músicas, com suporte a Range (pular na música) e cache.

const TIPOS: TipoMidia[] = ['instrumental', 'vocal', 'capa'];
const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

// miniaturas sendo geradas agora (dois pedidos juntos não rodam o ffmpeg duas vezes)
const gerando = new Map<string, Promise<boolean>>();

/** capa.jpg -> capa_p.jpg (320 px); devolve o arquivo pequeno ou null se não deu */
async function miniatura(arq: { file: string; mtime: number }): Promise<{ file: string; mtime: number; size: number } | null> {
  const destino = path.join(path.dirname(arq.file), 'capa_p.jpg');
  const ler = () => {
    try {
      const st = fs.statSync(destino);
      return st.mtimeMs >= arq.mtime ? { file: destino, mtime: Math.floor(st.mtimeMs), size: st.size } : null;
    } catch {
      return null;
    }
  };
  const pronto = ler();
  if (pronto) return pronto;
  let p = gerando.get(destino);
  if (!p) {
    p = new Promise<boolean>(res => {
      execFile(
        'ffmpeg',
        ['-hide_banner', '-nostdin', '-y', '-v', 'error', '-i', arq.file, '-vf', 'scale=320:-2', '-q:v', '4', destino],
        { timeout: 20000, windowsHide: true },
        err => res(!err),
      );
    }).finally(() => gerando.delete(destino));
    gerando.set(destino, p);
  }
  return (await p) ? ler() : null;
}

export async function GET(request: Request, ctx: { params: Promise<{ song: string; tipo: string }> }) {
  const { song, tipo } = await ctx.params;
  if (!songIdValido(song) || !TIPOS.includes(tipo as TipoMidia)) {
    return new Response('Não encontrado', { status: 404 });
  }
  let arq = arquivoMidia(song, tipo as TipoMidia);
  if (!arq) return new Response('Não encontrado', { status: 404 });
  if (tipo === 'capa' && new URL(request.url).searchParams.get('p') === '1') {
    arq = (await miniatura(arq)) ?? arq;
  }

  const etag = `"${arq.size.toString(36)}-${arq.mtime.toString(36)}"`;
  const versionado = new URL(request.url).searchParams.has('v');
  const base: Record<string, string> = {
    'Content-Type': MIME[path.extname(arq.file).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    ETag: etag,
    'Last-Modified': new Date(arq.mtime).toUTCString(),
    'Cache-Control': versionado ? 'public, max-age=31536000, immutable' : 'no-cache',
  };

  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: base });
  }

  const range = request.headers.get('range');
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    if (m) {
      let start = m[1] ? parseInt(m[1], 10) : NaN;
      let end = m[2] ? parseInt(m[2], 10) : NaN;
      if (Number.isNaN(start)) {
        // "bytes=-500" = últimos 500 bytes
        start = Math.max(0, arq.size - (Number.isNaN(end) ? 0 : end));
        end = arq.size - 1;
      } else if (Number.isNaN(end) || end >= arq.size) {
        end = arq.size - 1;
      }
      if (start >= arq.size || start > end) {
        return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${arq.size}` } });
      }
      const stream = Readable.toWeb(fs.createReadStream(arq.file, { start, end })) as ReadableStream;
      return new Response(stream, {
        status: 206,
        headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${arq.size}`, 'Content-Length': String(end - start + 1) },
      });
    }
  }

  const stream = Readable.toWeb(fs.createReadStream(arq.file)) as ReadableStream;
  return new Response(stream, { status: 200, headers: { ...base, 'Content-Length': String(arq.size) } });
}
