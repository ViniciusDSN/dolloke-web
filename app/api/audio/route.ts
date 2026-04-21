import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic'; // Garante que não use cache antigo

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type'); // 'instrumental' ou 'vocals'

  // O caminho absoluto de onde o UVR salva as músicas prontas
  const outputDir = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\output`;

  try {
    const files = fs.readdirSync(outputDir);
    
    // Procura por arquivos de áudio que contenham a palavra certa no nome
    const targetFiles = files.filter(f => {
      const isAudio = f.endsWith('.wav') || f.endsWith('.mp3');
      const isType = type === 'instrumental' 
        ? f.toLowerCase().includes('instrumental') 
        : (f.toLowerCase().includes('vocal') || f.toLowerCase().includes('vocals'));
      return isAudio && isType;
    });

    if (targetFiles.length === 0) {
      return new NextResponse('Arquivo não encontrado', { status: 404 });
    }

    // Ordena para pegar sempre a música MAIS RECENTE que o UVR gerou
    targetFiles.sort((a, b) => fs.statSync(path.join(outputDir, b)).mtimeMs - fs.statSync(path.join(outputDir, a)).mtimeMs);
    const latestFile = targetFiles[0];
    const filePath = path.join(outputDir, latestFile);

    // Lê o áudio e envia para o navegador
    const fileBuffer = fs.readFileSync(filePath);

    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': latestFile.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg',
        'Content-Length': fileBuffer.length.toString(),
        'Accept-Ranges': 'bytes',
      },
    });
  } catch (error) {
    console.error("Erro ao ler áudio:", error);
    return new NextResponse('Erro interno', { status: 500 });
  }
}