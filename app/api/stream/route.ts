import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { PATHS } from '../_shared/config';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder');
  const type = searchParams.get('type');

  if (!folder || !type) return new NextResponse('Parâmetros ausentes', { status: 400 });

  const folderPath = PATHS.songDir(folder);

  try {
    if (!fs.existsSync(folderPath)) return new NextResponse('Pasta não encontrada', { status: 404 });

    const files = fs.readdirSync(folderPath);
    const targetFile = files.find(f => f.startsWith(type + '.'));

    if (!targetFile) return new NextResponse('Arquivo não encontrado', { status: 404 });

    const filePath = path.join(folderPath, targetFile);
    const stat = fs.statSync(filePath);
    const fileBuffer = fs.readFileSync(filePath);

    const ext = path.extname(filePath).toLowerCase();
    const contentTypes: Record<string, string> = {
      '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
      '.png': 'image/png', '.webp': 'image/webp',
      '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
    };

    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': contentTypes[ext] || 'application/octet-stream',
        'Content-Length': stat.size.toString(),
        'Accept-Ranges': 'bytes',
      },
    });
  } catch {
    return new NextResponse('Erro interno', { status: 500 });
  }
}