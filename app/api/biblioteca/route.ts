import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const baseDir = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\biblioteca`;

  try {
    // 1. Se a pasta mãe não existir, cria ela e retorna vazio
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
      return NextResponse.json([]);
    }

    const pastas = fs.readdirSync(baseDir, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name);

    const biblioteca = pastas.map(pasta => {
      const pastaPath = path.join(baseDir, pasta);
      
      let arquivos: string[] = [];
      try { arquivos = fs.readdirSync(pastaPath); } 
      catch (e) { return null; }
      
      // Procura a capa
      const capa = arquivos.find(f => f.endsWith('.jpg') || f.endsWith('.webp') || f.endsWith('.png'));
      
      // Lê a letra (se existir)
      let letraText = "";
      const letraPath = path.join(pastaPath, 'letra.lrc');
      if (fs.existsSync(letraPath)) {
        letraText = fs.readFileSync(letraPath, 'utf-8');
      }

      // 2. VERIFICAÇÃO DE SEGURANÇA: Só aceita se os áudios existirem
      const hasCapa = arquivos.some(f => f.startsWith('capa.'));
      const hasInstrumental = arquivos.some(f => f.startsWith('instrumental.'));
      const hasVocal = arquivos.some(f => f.startsWith('vocal.'));

      if (!hasInstrumental || !hasVocal) return null; 

      return {
        id: pasta,
        titulo: pasta.replace(/_/g, ' '),
        thumbnailUrl: hasCapa ? `/api/stream?folder=${pasta}&type=capa` : null,
        instrumentalUrl: `/api/stream?folder=${pasta}&type=instrumental`,
        vocalsUrl: `/api/stream?folder=${pasta}&type=vocal`,
        lrcText: letraText
      };
    }).filter(item => item !== null); // Remove os nulos (pastas quebradas)

    return NextResponse.json(biblioteca);
  } catch (error) {
    console.error("Erro crítico na API da biblioteca:", error);
    return NextResponse.json({ error: "Erro ao ler biblioteca" }, { status: 500 });
  }
}