import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from '@/lib/server/paths';
import { playerIdValido } from '@/lib/server/safe';

// Foto do cantor (arquivo pequeno, em vez de base64 dentro do estado)
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!playerIdValido(id)) return new Response('Não encontrado', { status: 404 });
  for (const [ext, mime] of [['jpeg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp']] as const) {
    const file = path.join(PATHS.FOTOS, `${id}.${ext}`);
    try {
      const buf = fs.readFileSync(file);
      return new Response(new Uint8Array(buf), {
        headers: { 'Content-Type': mime, 'Cache-Control': 'public, max-age=31536000, immutable' },
      });
    } catch { /* tenta a próxima */ }
  }
  return new Response('Não encontrado', { status: 404 });
}
