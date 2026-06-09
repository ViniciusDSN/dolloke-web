import { NextResponse } from 'next/server';
import fs from 'fs';
import { PATHS } from '../_shared/config';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder');

  if (!folder) return NextResponse.json([]);

  const jsonPath = PATHS.notasJson(folder);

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