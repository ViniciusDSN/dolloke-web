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

    // Limpa erro anterior se existir (para permitir retry)
    const erroPath = path.join(songDir, 'erro.json');
    if (fs.existsSync(erroPath)) fs.unlinkSync(erroPath);

    const pythonScriptPath = path.join(baseDir, 'main.py');
    const pythonExe = path.join(baseDir, '.venv', 'Scripts', 'python.exe'); 
    const venvScriptsDir = path.join(baseDir, '.venv', 'Scripts');
    
    // Log POR MÚSICA (dentro da pasta da música) em vez de um log global que é sobrescrito
    const logPath = path.join(songDir, 'python_debug.txt');

    // Escapa a URL com ^ para o cmd.exe não interpretar & como operador
    const urlSegura = ytUrl.replace(/&/g, '^&');
    const comando = `set "PATH=${venvScriptsDir};%PATH%" && "${pythonExe}" "${pythonScriptPath}" "${urlSegura}" "${songDir}" > "${logPath}" 2>&1`;

    // Roda em segundo plano
    exec(comando, { shell: 'cmd.exe' }, (error) => {
      if (error) {
        console.error(`Falha no Python para "${titulo}". Código: ${error.code}. Veja: ${logPath}`);
        // Grava erro.json do lado do Node.js caso o Python nem tenha executado
        try {
          if (!fs.existsSync(erroPath)) {
            fs.writeFileSync(erroPath, JSON.stringify({
              erro: `O processo Python falhou antes de iniciar (código ${error.code}). Verifique se o Python e o venv estão configurados corretamente.`,
              timestamp: new Date().toISOString()
            }), 'utf-8');
          }
        } catch {}
      }
    });

    return NextResponse.json({ success: true, folder: nomePastaSeguro });
  } catch (error) {
    return NextResponse.json({ error: 'Erro no servidor' }, { status: 500 });
  }
}