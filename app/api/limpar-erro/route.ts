import { NextResponse } from 'next/server';
import fs from 'fs';
import { PATHS } from '../_shared/config';

export async function POST(request: Request) {
  try {
    const { titulo } = await request.json();

    if (!titulo) {
      return NextResponse.json({ error: 'Título não especificado' }, { status: 400 });
    }

    const nomePastaSeguro = titulo.replace(/[^a-zA-Z0-9]/g, '_');
    const erroPath = PATHS.erroJson(nomePastaSeguro);

    if (fs.existsSync(erroPath)) {
      fs.unlinkSync(erroPath);
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Erro ao limpar' }, { status: 500 });
  }
}
