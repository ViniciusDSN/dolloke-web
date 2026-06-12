import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import { PATHS } from '../_shared/config';

// Lock em memória para evitar processamento duplicado da mesma pasta
const processandoAgora = new Set<string>();

export async function POST(request: Request) {
  try {
    const { ytUrl, lyrics, titulo } = await request.json();

    if (!ytUrl || !titulo) {
      return NextResponse.json({ error: 'Faltam dados (URL ou Título)' }, { status: 400 });
    }

    const nomePastaSeguro = titulo.replace(/[^a-zA-Z0-9]/g, '_');
    const songDir = PATHS.songDir(nomePastaSeguro);

    // Previne chamada duplicada para a mesma música
    if (processandoAgora.has(nomePastaSeguro)) {
      console.log(`[Dolloke] Processamento de "${titulo}" já em andamento. Ignorando chamada duplicada.`);
      return NextResponse.json({ success: true, folder: nomePastaSeguro });
    }
    processandoAgora.add(nomePastaSeguro);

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
      // Libera o lock ao finalizar (sucesso ou erro)
      processandoAgora.delete(nomePastaSeguro);

      if (error) {
        console.error(`Falha no Python para "${titulo}". Código: ${error.code}. Veja: ${logPath}`);

        // Antes de gravar erro, verifica se o processamento completou com sucesso
        // (pode ter retornado código != 0 mas gerado os arquivos corretamente)
        try {
          const files = fs.existsSync(songDir)
            ? fs.readdirSync(songDir).map(f => f.toLowerCase())
            : [];
          const audioExts = ['.wav', '.mp3', '.flac'];
          const hasInstrumental = files.some(f => f.startsWith('instrumental') && audioExts.some(ext => f.endsWith(ext)));
          const hasVocal = files.some(f => f.startsWith('vocal') && audioExts.some(ext => f.endsWith(ext)));
          const hasNotas = files.includes('notas.json');

          if (hasInstrumental && hasVocal && hasNotas) {
            console.log(`Python retornou código ${error.code} para "${titulo}", mas os arquivos foram gerados com sucesso. Ignorando erro.`);
            return;
          }
        } catch { /* silêncio — prossegue para gravar o erro */ }

        try {
          if (!fs.existsSync(erroPath)) {
            fs.writeFileSync(erroPath, JSON.stringify({
              erro: `O processo Python falhou (código ${error.code}). Verifique se o Python e o venv estão configurados corretamente.`,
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