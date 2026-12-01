import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { enfileirarReprocessamento } from '@/lib/server/jobs';
import { lerInfo, obterMusica, salvarInfo } from '@/lib/server/library';
import { numeroEntre, songDir, songIdValido } from '@/lib/server/safe';
import { ehLrcSincronizado, parseLrc } from '@/lib/shared/lyrics';
import type { LetraData, LetraLinha } from '@/lib/shared/types';

// Letra da música para exibir:
//   letra.json = alinhada palavra por palavra (gerada pelo motor a partir da voz separada)
//   letra.lrc  = sincronizada por linha (lrclib / manual)
//   letra.txt  = só o texto
// POST: ajustar atraso, salvar letra nova (editor de sincronia) ou pedir alinhamento.

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ song: string }> };

function lerTexto(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf-8');
  } catch {
    return null;
  }
}

function montarLetra(id: string, dir: string): LetraData {
  const info = lerInfo(id);
  const offset = typeof info.lyricsOffset === 'number' ? info.lyricsOffset : 0;
  const verificacao = info.letra?.verificacao;

  const json = lerTexto(path.join(dir, 'letra.json'));
  if (json) {
    try {
      const d = JSON.parse(json) as { linhas?: LetraLinha[]; fonte?: LetraData['fonte']; verificacao?: LetraData['verificacao'] };
      if (Array.isArray(d.linhas) && d.linhas.length) {
        return {
          linhas: d.linhas,
          fonte: d.fonte ?? info.letra?.fonte ?? 'desconhecida',
          porPalavra: d.linhas.some(l => Array.isArray(l.words) && l.words.length > 0),
          offset,
          verificacao: d.verificacao ?? verificacao,
        };
      }
    } catch { /* cai para o LRC */ }
  }

  for (const nome of ['letra.lrc', 'letra.txt']) {
    const txt = lerTexto(path.join(dir, nome));
    if (!txt || !txt.trim()) continue;
    if (ehLrcSincronizado(txt)) {
      const linhas = parseLrc(txt);
      return {
        linhas,
        fonte: info.letra?.fonte ?? 'lrclib',
        porPalavra: linhas.some(l => l.words?.length),
        offset,
        verificacao,
      };
    }
    return { linhas: [], textoPlano: txt.trim(), fonte: info.letra?.fonte ?? 'lrclib', porPalavra: false, offset, verificacao };
  }
  return { linhas: [], fonte: 'desconhecida', porPalavra: false, offset };
}

export async function GET(_req: Request, ctx: Ctx) {
  const { song } = await ctx.params;
  const dir = songIdValido(song) ? songDir(song) : null;
  if (!dir || !fs.existsSync(dir)) return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
  return NextResponse.json(montarLetra(song, dir), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request, ctx: Ctx) {
  const { song } = await ctx.params;
  const dir = songIdValido(song) ? songDir(song) : null;
  const musica = dir && fs.existsSync(dir) ? obterMusica(song) : null;
  if (!dir || !musica) return NextResponse.json({ ok: false, erro: 'Música não encontrada' }, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, erro: 'JSON inválido' }, { status: 400 });
  }

  try {
    switch (body.action) {
      case 'OFFSET': {
        const offset = numeroEntre(body.offset, -15, 15);
        if (offset === null) return NextResponse.json({ ok: false, erro: 'Atraso inválido' }, { status: 400 });
        salvarInfo(song, { lyricsOffset: Math.round(offset * 100) / 100 });
        return NextResponse.json({ ok: true, letra: montarLetra(song, dir) });
      }

      case 'SALVAR': {
        // letra nova (colada ou feita no editor de sincronia): tempos absolutos, zera o atraso
        const lrc = typeof body.lrc === 'string' ? body.lrc : '';
        if (!lrc.trim() || lrc.length > 200_000) return NextResponse.json({ ok: false, erro: 'Letra vazia' }, { status: 400 });
        const tmp = path.join(dir, 'letra.lrc.tmp');
        fs.writeFileSync(tmp, lrc, 'utf-8');
        fs.renameSync(tmp, path.join(dir, 'letra.lrc'));
        // o alinhamento por palavra antigo não vale mais para o texto novo
        const json = path.join(dir, 'letra.json');
        if (fs.existsSync(json)) fs.renameSync(json, path.join(dir, 'letra.antiga.json'));
        salvarInfo(song, { lyricsOffset: 0, letra: { fonte: 'manual', porPalavra: false } });
        let jobId: string | undefined;
        // com tempo por linha: alinha as palavras dentro de cada linha; sem tempo: o Whisper acha onde cada linha cai
        if (body.alinhar === true) jobId = enfileirarReprocessamento(song, musica.titulo, ['letra']).id;
        return NextResponse.json({ ok: true, jobId, letra: montarLetra(song, dir) });
      }

      case 'ALINHAR': {
        const job = enfileirarReprocessamento(song, musica.titulo, ['letra']);
        return NextResponse.json({ ok: true, jobId: job.id });
      }
    }
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e instanceof Error ? e.message : 'Erro interno' }, { status: 500 });
  }
  return NextResponse.json({ ok: false, erro: 'Ação inválida' }, { status: 400 });
}
