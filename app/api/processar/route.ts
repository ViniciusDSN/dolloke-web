import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import { PATHS } from '../_shared/config';

export async function POST(request: Request) {
  try {
    const { ytUrl, lyrics, titulo } = await request.json();

    if (!ytUrl || !titulo) {
      return NextResponse.json({ error: 'Faltam dados (URL ou Título)' }, { status: 400 });
    }

    const nomePastaSeguro = titulo.replace(/[^a-zA-Z0-9]/g, '_');
    const songDir = PATHS.songDir(nomePastaSeguro);

    if (!fs.existsSync(songDir)) fs.mkdirSync(songDir, { recursive: true });

    if (lyrics) {
      fs.writeFileSync(path.join(songDir, 'letra.lrc'), lyrics, 'utf-8');
    }

    // Limpa erro anterior (para permitir retry)
    const erroPath = PATHS.erroJson(nomePastaSeguro);
    if (fs.existsSync(erroPath)) fs.unlinkSync(erroPath);

    const logPath = path.join(songDir, 'python_debug.txt');

    // Escapa a URL com ^ para o cmd.exe não interpretar & como operador
    const urlSegura = ytUrl.replace(/&/g, '^&');
    const comando = `set "PATH=${PATHS.VENV_SCRIPTS};%PATH%" && "${PATHS.PYTHON_EXE}" "${PATHS.PYTHON_SCRIPT}" "${urlSegura}" "${songDir}" > "${logPath}" 2>&1`;

    exec(comando, { shell: 'cmd.exe' }, (error) => {
      if (error) {
        console.error(`Falha no Python para "${titulo}". Código: ${error.code}. Veja: ${logPath}`);
        try {
          if (!fs.existsSync(erroPath)) {
            fs.writeFileSync(erroPath, JSON.stringify({
              erro: `O processo Python falhou antes de iniciar (código ${error.code}). Verifique se o Python e o venv estão configurados corretamente.`,
              timestamp: new Date().toISOString(),
            }), 'utf-8');
          }
        } catch { /* silêncio */ }
      }
    });

    return NextResponse.json({ success: true, folder: nomePastaSeguro });
  } catch {
    return NextResponse.json({ error: 'Erro no servidor' }, { status: 500 });
  }
}