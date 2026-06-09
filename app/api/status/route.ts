import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { PATHS } from '../_shared/config';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_CACHE_HEADERS = { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' };

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder');

  if (!folder) {
    return NextResponse.json({ error: 'Folder não especificado' }, { status: 400 });
  }

  const songDir = PATHS.songDir(folder);

  try {
    if (!fs.existsSync(songDir)) {
      return NextResponse.json({ pronto: false }, { headers: NO_CACHE_HEADERS });
    }

    // Verificar erro
    const erroPath = PATHS.erroJson(folder);
    if (fs.existsSync(erroPath)) {
      try {
        const erroData = JSON.parse(fs.readFileSync(erroPath, 'utf-8'));
        return NextResponse.json(
          { pronto: false, erro: erroData.erro || 'Erro desconhecido no processamento' },
          { headers: NO_CACHE_HEADERS },
        );
      } catch {
        return NextResponse.json(
          { pronto: false, erro: 'Erro no processamento (detalhes indisponíveis)' },
          { headers: NO_CACHE_HEADERS },
        );
      }
    }

    const files = fs.readdirSync(songDir).map(f => f.toLowerCase());
    const audioExts = ['.wav', '.mp3', '.flac'];

    const hasInstrumental = files.some(f => f.startsWith('instrumental') && audioExts.some(ext => f.endsWith(ext)));
    const hasVocal = files.some(f => f.startsWith('vocal') && audioExts.some(ext => f.endsWith(ext)));
    const hasNotas = files.includes('notas.json');

    return NextResponse.json({ pronto: hasInstrumental && hasVocal && hasNotas }, { headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json({ pronto: false }, { headers: NO_CACHE_HEADERS });
  }
}