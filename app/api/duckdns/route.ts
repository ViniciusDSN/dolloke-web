import { NextResponse } from 'next/server';
import { dispararDuckdns, dominioValido, limparDominio, removerDuckdns, salvarDuckdns, statusDuckdns, tokenValido } from '@/lib/server/duckdns';

// Endereço seguro (DuckDNS): GET = situação (sem o token); POST = salvar domínio/token e gerar o certificado
export const dynamic = 'force-dynamic';

export async function GET() {
  // emUso: o servidor que está rodando já usa o certificado do DuckDNS (senão, precisa reiniciar)
  return NextResponse.json({ ...statusDuckdns(), emUso: process.env.DOLLOKE_DUCK_ATIVO === '1' }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.acao === 'remover') {
    removerDuckdns();
    return NextResponse.json({ ok: true, status: statusDuckdns() });
  }
  if (body.acao === 'renovar') {
    if (!statusDuckdns().configurado) return NextResponse.json({ ok: false, erro: 'Configure o domínio primeiro.' }, { status: 400 });
    dispararDuckdns();
    return NextResponse.json({ ok: true });
  }
  const dominio = limparDominio(String(body.dominio ?? ''));
  const token = String(body.token ?? '').trim();
  if (!dominioValido(dominio)) return NextResponse.json({ ok: false, erro: 'Nome do domínio inválido (só letras, números e hífen).' }, { status: 400 });
  if (!tokenValido(token)) return NextResponse.json({ ok: false, erro: 'Token inválido: copie o token que aparece no topo do site do DuckDNS.' }, { status: 400 });
  if (body.aceito !== true) return NextResponse.json({ ok: false, erro: 'É preciso aceitar os termos do Let\'s Encrypt.' }, { status: 400 });
  salvarDuckdns(dominio, token);
  dispararDuckdns();
  return NextResponse.json({ ok: true });
}
