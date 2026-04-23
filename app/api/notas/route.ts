import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder');
  
  if (!folder) return NextResponse.json([]);

  // Ajuste este caminho se a sua pasta for diferente
  const baseDir = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR`;
  const jsonPath = path.join(baseDir, 'biblioteca', folder, 'notas.json');

  if (fs.existsSync(jsonPath)) {
    try {
      const data = fs.readFileSync(jsonPath, 'utf-8');
      return NextResponse.json(JSON.parse(data));
    } catch {
      return NextResponse.json([]);
    }
  }
  
  return NextResponse.json([]);
}