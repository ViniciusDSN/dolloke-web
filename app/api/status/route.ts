import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder');

  console.log(`\n[API STATUS] 🔍 Polling recebido para a pasta: "${folder}"`);

  if (!folder) {
    console.log("[API STATUS] ❌ Erro: Nenhuma pasta foi enviada na URL.");
    return NextResponse.json({ pronto: false });
  }

  const songDir = path.join(String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\biblioteca`, folder);

  try {
    if (!fs.existsSync(songDir)) {
      console.log(`[API STATUS] ⚠️ A pasta "${songDir}" ainda não existe no Windows.`);
      return NextResponse.json({ pronto: false });
    }

    const arquivos = fs.readdirSync(songDir);
    console.log(`[API STATUS] 📁 Arquivos encontrados agora dentro da pasta:`, arquivos);

    const hasVocal = arquivos.some(f => f.startsWith('vocal.'));
    const hasInst = arquivos.some(f => f.startsWith('instrumental.'));

    console.log(`[API STATUS] 🎤 Tem vocal? ${hasVocal} | 🎸 Tem instrumental? ${hasInst}`);

    if (hasVocal && hasInst) {
      console.log("[API STATUS] ✅ Tudo pronto! Avisando o Frontend que pode tocar.");
      return NextResponse.json({ pronto: true });
    }
    
    return NextResponse.json({ pronto: false });
  } catch (error) {
    console.error("[API STATUS] ❌ Erro fatal ao tentar ler a pasta:", error);
    return NextResponse.json({ pronto: false });
  }
}