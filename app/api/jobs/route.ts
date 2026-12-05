import { NextResponse } from 'next/server';
import { cancelarJob, listarJobs, repetirJob } from '@/lib/server/jobs';
import { aparelhoValido } from '@/lib/server/safe';
import { jobPara } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const d = new URL(req.url).searchParams.get('d');
  const aparelho = aparelhoValido(d) ? d : null;
  return NextResponse.json(listarJobs().map(j => jobPara(j, aparelho)));
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, erro: 'JSON inválido' }, { status: 400 });
  }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!/^job[a-z0-9]{4,30}$/.test(id)) return NextResponse.json({ ok: false, erro: 'Job inválido' }, { status: 400 });
  if (body.action === 'CANCELAR') return NextResponse.json({ ok: cancelarJob(id) });
  if (body.action === 'REPETIR') return NextResponse.json({ ok: !!repetirJob(id) });
  return NextResponse.json({ ok: false, erro: 'Ação inválida' }, { status: 400 });
}
