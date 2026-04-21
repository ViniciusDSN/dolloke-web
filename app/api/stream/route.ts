import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder');
  const type = searchParams.get('type'); // Espera receber 'vocal', 'instrumental' ou 'capa'

  if (!folder || !type) return new NextResponse('Parâmetros ausentes', { status: 400 });

  const baseDir = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\biblioteca`;
  const folderPath = path.join(baseDir, folder);

  try {
    if (!fs.existsSync(folderPath)) return new NextResponse('Pasta não encontrada', { status: 404 });

    const files = fs.readdirSync(folderPath);
    // A MÁGICA: Procura qualquer arquivo que comece com o tipo (ex: vocal.mp3, vocal.wav)
    const targetFile = files.find(f => f.startsWith(type + '.'));

    if (!targetFile) return new NextResponse('Arquivo não encontrado', { status: 404 });

    const filePath = path.join(folderPath, targetFile);
    
    const stat = fs.statSync(filePath);
    const fileBuffer = fs.readFileSync(filePath);

    const ext = path.extname(filePath).toLowerCase();
    let contentType = 'application/octet-stream';
    if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
    if (ext === '.png') contentType = 'image/png';
    if (ext === '.webp') contentType = 'image/webp';
    if (ext === '.wav') contentType = 'audio/wav';
    if (ext === '.mp3') contentType = 'audio/mpeg';

    return new NextResponse(fileBuffer, { 
      headers: { 
        'Content-Type': contentType,
        'Content-Length': stat.size.toString(),
        'Accept-Ranges': 'bytes' // Crucial para não bugar no celular!
      } 
    });
  } catch (err) {
    return new NextResponse('Erro interno', { status: 500 });
  }
}