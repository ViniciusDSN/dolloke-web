import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

// O diretório base onde as músicas processadas são guardadas
const BASE_DIR = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\biblioteca`;

export async function GET() {
  try {
    if (!fs.existsSync(BASE_DIR)) {
      return NextResponse.json([]);
    }

    const folders = fs.readdirSync(BASE_DIR);
    const biblioteca = [];

    for (const folder of folders) {
      const folderPath = path.join(BASE_DIR, folder);
      const stat = fs.statSync(folderPath);

      if (stat.isDirectory()) {
        let info: any = {
          id: folder,
          titulo: folder.replace(/_/g, ' '), // Remove os underscores do nome da pasta para ficar bonito
          thumbnailUrl: null,
          lrcText: '',
          ytUrl: ''
        };

        // 1. Tenta ler o info.json
        const infoPath = path.join(folderPath, 'info.json');
        if (fs.existsSync(infoPath)) {
          try {
            const infoData = fs.readFileSync(infoPath, 'utf-8');
            const parsedInfo = JSON.parse(infoData);
            info = { ...info, ...parsedInfo };
            info.thumbnailUrl = parsedInfo.thumbnailUrl || parsedInfo.thumbnail || (parsedInfo.thumbnails && parsedInfo.thumbnails.length > 0 ? parsedInfo.thumbnails[0].url : null);
          } catch (e) {
            console.error(`Erro ao ler info.json da música ${folder}:`, e);
          }
        }

        // 2. A MÁGICA DO BASE64: Se não tem link da web, pega a imagem local e converte!
        if (!info.thumbnailUrl) {
           const files = fs.readdirSync(folderPath);
           const img = files.find(f => f.toLowerCase().endsWith('.jpg') || f.toLowerCase().endsWith('.jpeg') || f.toLowerCase().endsWith('.png') || f.toLowerCase().endsWith('.webp'));
           
           if (img) {
              try {
                const imgPath = path.join(folderPath, img);
                const ext = path.extname(img).substring(1).toLowerCase();
                const mimeType = ext === 'jpg' ? 'jpeg' : ext;
                
                // Lê a imagem fisicamente e transforma-a num código de dados nativo do HTML
                const base64 = fs.readFileSync(imgPath, { encoding: 'base64' });
                info.thumbnailUrl = `data:image/${mimeType};base64,${base64}`;
              } catch (err) {
                console.error(`Falha ao converter imagem para Base64 na pasta ${folder}`, err);
              }
           }
        }

        // 3. Procura a letra
        if (!info.lrcText) {
          const files = fs.readdirSync(folderPath);
          const lrcFile = files.find(f => f.endsWith('.lrc') || f.endsWith('.txt'));
          if (lrcFile) {
             info.lrcText = fs.readFileSync(path.join(folderPath, lrcFile), 'utf-8');
          }
        }

        // 4. Constrói o objeto final
        biblioteca.push({
          ...info,
          status: 'pronto',
          instrumentalUrl: `/api/stream?folder=${encodeURIComponent(folder)}&type=instrumental`,
          vocalsUrl: `/api/stream?folder=${encodeURIComponent(folder)}&type=vocal`,
          createdAt: stat.birthtimeMs || stat.mtimeMs || 0
        });
      }
    }

    // Ordenação Padrão (Mais recentes no topo)
    biblioteca.sort((a, b) => b.createdAt - a.createdAt);

    return NextResponse.json(biblioteca);
  } catch (error) {
    console.error("Erro geral ao ler biblioteca:", error);
    return NextResponse.json([]);
  }
}