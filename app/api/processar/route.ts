import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';

export async function POST(request: Request) {
  try {
    const { ytUrl, lyrics, titulo } = await request.json();

    if (!ytUrl || !titulo) {
      return NextResponse.json({ error: 'Faltam dados (URL ou Título)' }, { status: 400 });
    }

    const nomePastaSeguro = titulo.replace(/[^a-zA-Z0-9]/g, '_');
    const baseDir = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR`;
    const songDir = path.join(baseDir, 'biblioteca', nomePastaSeguro);

    if (!fs.existsSync(songDir)) fs.mkdirSync(songDir, { recursive: true });

    if (lyrics) {
      fs.writeFileSync(path.join(songDir, 'letra.lrc'), lyrics, 'utf-8');
    }

    const pythonScriptPath = path.join(baseDir, 'main.py');
    // CORREÇÃO APLICADA AQUI: .venv (com ponto)
    const pythonExe = path.join(baseDir, '.venv', 'Scripts', 'python.exe'); 
    
    // ONDE A MÁGICA DO LOG ACONTECE
    const logPath = path.join(baseDir, 'python_debug.txt');
    const comando = `"${pythonExe}" "${pythonScriptPath}" "${ytUrl}" "${songDir}" > "${logPath}" 2>&1`;

    // Roda em segundo plano
    exec(comando, (error) => {
      if (error) console.error("Falha no Python. Veja o python_debug.txt");
    });

    return NextResponse.json({ success: true, folder: nomePastaSeguro });
  } catch (error) {
    return NextResponse.json({ error: 'Erro no servidor' }, { status: 500 });
  }
}