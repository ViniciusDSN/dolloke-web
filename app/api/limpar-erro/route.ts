import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function POST(request: Request) {
  try {
    const { titulo } = await request.json();

    if (!titulo) {
      return NextResponse.json({ error: 'Título não especificado' }, { status: 400 });
    }

    const nomePastaSeguro = titulo.replace(/[^a-zA-Z0-9]/g, '_');
    const baseDir = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR`;
    const songDir = path.join(baseDir, 'biblioteca', nomePastaSeguro);
    const erroPath = path.join(songDir, 'erro.json');

    if (fs.existsSync(erroPath)) {
      fs.unlinkSync(erroPath);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: 'Erro ao limpar' }, { status: 500 });
  }
}
