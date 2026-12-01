import { hub } from '@/lib/server/events';
import { playerIdValido } from '@/lib/server/safe';
import { getState } from '@/lib/server/store';

// Afinação ao vivo: o celular manda um pacotinho a cada ~250 ms e o servidor
// repassa na hora para a TV desenhar o gráfico. Nada é gravado.

const ultimo = new Map<string, number>();

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  const id = body.p;
  if (!playerIdValido(id)) return new Response(null, { status: 400 });
  const agora = Date.now();
  if (agora - (ultimo.get(id) ?? 0) < 40) return new Response(null, { status: 204 }); // limite de taxa
  ultimo.set(id, agora);

  const st = getState();
  if (!st.tocando || !st.jogadores.some(j => j.id === id)) return new Response(null, { status: 204 });

  const f = Array.isArray(body.f) ? (body.f as unknown[]).slice(0, 64) : [];
  const frames: [number, number][] = [];
  for (const q of f) {
    if (Array.isArray(q) && typeof q[0] === 'number' && typeof q[1] === 'number') frames.push([q[0], q[1]]);
  }
  hub.emit('pitch', { p: id, f: frames, s: typeof body.s === 'number' ? Math.round(body.s) : undefined });
  return new Response(null, { status: 204 });
}
