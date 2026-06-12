import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { PATHS } from '../_shared/config';

export async function GET() {
  try {
    if (!fs.existsSync(PATHS.BIBLIOTECA)) {
      return NextResponse.json([]);
    }

    const folders = fs.readdirSync(PATHS.BIBLIOTECA);
    const biblioteca = [];

    for (const folder of folders) {
      const folderPath = path.join(PATHS.BIBLIOTECA, folder);
      const stat = fs.statSync(folderPath);

      if (!stat.isDirectory()) continue;

      let info: any = {
        id: folder,
        titulo: folder.replace(/_/g, ' '),
        thumbnailUrl: null,
        lrcText: '',
        ytUrl: '',
      };

      // 1. Ler info.json
      const infoPath = path.join(folderPath, 'info.json');
      if (fs.existsSync(infoPath)) {
        try {
          const parsedInfo = JSON.parse(fs.readFileSync(infoPath, 'utf-8'));
          info = { ...info, ...parsedInfo };
          info.thumbnailUrl =
            parsedInfo.thumbnailUrl ||
            parsedInfo.thumbnail ||
            (parsedInfo.thumbnails?.length > 0 ? parsedInfo.thumbnails[0].url : null);
        } catch (e) {
          console.error(`Erro ao ler info.json da música ${folder}:`, e);
        }
      }

      // 2. Thumbnail local → Base64
      if (!info.thumbnailUrl) {
        const files = fs.readdirSync(folderPath);
        const img = files.find(f => /\.(jpg|jpeg|png|webp)$/i.test(f));

        if (img) {
          try {
            const imgPath = path.join(folderPath, img);
            const ext = path.extname(img).substring(1).toLowerCase();
            const mimeType = ext === 'jpg' ? 'jpeg' : ext;
            const base64 = fs.readFileSync(imgPath, { encoding: 'base64' });
            info.thumbnailUrl = `data:image/${mimeType};base64,${base64}`;
          } catch (err) {
            console.error(`Falha ao converter imagem para Base64 na pasta ${folder}`, err);
          }
        }
      }

      // 3. Procurar a letra
      if (!info.lrcText) {
        const files = fs.readdirSync(folderPath);
        const lrcFile = files.find(f => f.endsWith('.lrc') || f.endsWith('.txt'));
        if (lrcFile) {
          info.lrcText = fs.readFileSync(path.join(folderPath, lrcFile), 'utf-8');
        }
      }

      // 3.5 Ler leaderboard.json
      let leaderboard = [];
      const leaderboardPath = path.join(folderPath, 'leaderboard.json');
      if (fs.existsSync(leaderboardPath)) {
        try {
          leaderboard = JSON.parse(fs.readFileSync(leaderboardPath, 'utf-8'));
        } catch (e) {
          console.error(`Erro ao ler leaderboard de ${folder}:`, e);
        }
      }

      // 4. Montar objeto final
      biblioteca.push({
        ...info,
        status: 'pronto',
        instrumentalUrl: `/api/stream?folder=${encodeURIComponent(folder)}&type=instrumental`,
        vocalsUrl: `/api/stream?folder=${encodeURIComponent(folder)}&type=vocal`,
        createdAt: stat.birthtimeMs || stat.mtimeMs || 0,
        leaderboard,
      });
    }

    biblioteca.sort((a, b) => b.createdAt - a.createdAt);
    return NextResponse.json(biblioteca);
  } catch (error) {
    console.error('Erro geral ao ler biblioteca:', error);
    return NextResponse.json([]);
  }
}

export async function POST(request: Request) {
  try {
    const { action, id, titulo, leaderboard } = await request.json();
 
    if (!id) {
      return NextResponse.json({ error: 'ID da música é obrigatório' }, { status: 400 });
    }
 
    const folderPath = path.join(PATHS.BIBLIOTECA, id);
 
    if (!fs.existsSync(folderPath)) {
      return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    }
 
    if (action === 'DELETE') {
      fs.rmSync(folderPath, { recursive: true, force: true });
      return NextResponse.json({ success: true, message: 'Música deletada com sucesso' });
    }
 
    if (action === 'EDIT') {
      if (!titulo) {
        return NextResponse.json({ error: 'Título é obrigatório para edição' }, { status: 400 });
      }
 
      const infoPath = path.join(folderPath, 'info.json');
      let info: any = {};
 
      if (fs.existsSync(infoPath)) {
        try {
          info = JSON.parse(fs.readFileSync(infoPath, 'utf-8'));
        } catch { /* ignora erro de parse */ }
      }
 
      info.titulo = titulo;
      info.id = id;
 
      fs.writeFileSync(infoPath, JSON.stringify(info, null, 2), 'utf-8');
      return NextResponse.json({ success: true, info });
    }
 
    if (action === 'UPDATE_LEADERBOARD') {
      if (!Array.isArray(leaderboard)) {
        return NextResponse.json({ error: 'Leaderboard inválido' }, { status: 400 });
      }
      const leaderboardPath = path.join(folderPath, 'leaderboard.json');
      fs.writeFileSync(leaderboardPath, JSON.stringify(leaderboard, null, 2), 'utf-8');
      return NextResponse.json({ success: true, leaderboard });
    }
 
    return NextResponse.json({ error: 'Ação inválida' }, { status: 400 });
  } catch (error: any) {
    console.error('Erro na API de biblioteca:', error);
    return NextResponse.json({ error: error.message || 'Erro interno' }, { status: 500 });
  }
}