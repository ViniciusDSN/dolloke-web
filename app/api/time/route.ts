// Relógio do servidor: celulares e TV medem a diferença do próprio relógio
// para saber exatamente em que ponto a música está.
export const dynamic = 'force-dynamic';

export async function GET() {
  return new Response(JSON.stringify({ now: Date.now() }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
