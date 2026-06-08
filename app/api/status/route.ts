import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

// ==========================================
// MAGIA ANTI-CACHE: Obriga o Next.js a rodar o código
// toda vez em vez de entregar uma resposta velha da memória.
// ==========================================
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const BASE_DIR = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\biblioteca`;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder');

  if (!folder) {
    return NextResponse.json({ error: 'Folder não especificado' }, { status: 400 });
  }

  const songDir = path.join(BASE_DIR, folder);

  const noCacheHeaders = { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' };

  try {
    if (!fs.existsSync(songDir)) {
      return NextResponse.json({ pronto: false }, { headers: noCacheHeaders });
    }

    // Verificar se o processo falhou (erro.json gravado pelo Python)
    const erroPath = path.join(songDir, 'erro.json');
    if (fs.existsSync(erroPath)) {
      try {
        const erroData = JSON.parse(fs.readFileSync(erroPath, 'utf-8'));
        return NextResponse.json({ pronto: false, erro: erroData.erro || 'Erro desconhecido no processamento' }, { headers: noCacheHeaders });
      } catch {
        return NextResponse.json({ pronto: false, erro: 'Erro no processamento (detalhes indisponíveis)' }, { headers: noCacheHeaders });
      }
    }

    const files = fs.readdirSync(songDir).map(f => f.toLowerCase());
    
    const hasInstrumental = files.some(f => f.startsWith('instrumental') && (f.endsWith('.wav') || f.endsWith('.mp3') || f.endsWith('.flac')));
    const hasVocal = files.some(f => f.startsWith('vocal') && (f.endsWith('.wav') || f.endsWith('.mp3') || f.endsWith('.flac')));
    const hasNotas = files.includes('notas.json');

    const isReady = hasInstrumental && hasVocal && hasNotas;

    return NextResponse.json({ pronto: isReady }, { headers: noCacheHeaders });
  } catch (error) {
    return NextResponse.json({ pronto: false }, { headers: noCacheHeaders });
  }
}