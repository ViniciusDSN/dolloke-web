import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

// O diretório base onde as músicas processadas são guardadas
const BASE_DIR = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\biblioteca`;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder');

  if (!folder) {
    return NextResponse.json({ error: 'Folder não especificado' }, { status: 400 });
  }

  const songDir = path.join(BASE_DIR, folder);

  try {
    // Se a pasta ainda nem existe, não está pronto
    if (!fs.existsSync(songDir)) {
      return NextResponse.json({ pronto: false });
    }

    // Lê todos os ficheiros dentro da pasta da música
    const files = fs.readdirSync(songDir).map(f => f.toLowerCase());
    
    // Verifica se os áudios já foram separados pelo UVR
    const hasInstrumental = files.some(f => f.startsWith('instrumental') && (f.endsWith('.wav') || f.endsWith('.mp3') || f.endsWith('.flac')));
    const hasVocal = files.some(f => f.startsWith('vocal') && (f.endsWith('.wav') || f.endsWith('.mp3') || f.endsWith('.flac')));
    
    // ==========================================
    // A NOVA REGRA DE SEGURANÇA
    // ==========================================
    // Verifica se o Python já gerou a matemática da pontuação
    const hasNotas = files.includes('notas.json');

    // A música SÓ está pronta quando os 3 ficheiros existirem
    const isReady = hasInstrumental && hasVocal && hasNotas;

    return NextResponse.json({ pronto: isReady });
  } catch (error) {
    // Em caso de erro de leitura do disco, assumimos que ainda não está pronto
    return NextResponse.json({ pronto: false });
  }
}