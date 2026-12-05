import { hub } from '@/lib/server/events';
import { estadoPara, jobPara, registrarTela } from '@/lib/server/store';
import { aparelhoValido } from '@/lib/server/safe';
import type { JobInfo } from '@/lib/shared/types';
import { garantirWorker, listarJobs } from '@/lib/server/jobs';

// Canal ao vivo (Server-Sent Events). Cada tipo de evento vai separado para o
// aparelho só reagir ao que interessa: a afinação ao vivo não redesenha a fila etc.

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  garantirWorker();
  const enc = new TextEncoder();
  let fechar: () => void = () => {};
  // TV/PC avisam quem são: um pedido do celular escolhe uma tela que está aberta para tocar o som
  const params = new URL(req.url).searchParams;
  const modo = params.get('modo');
  // aparelho: cada um vê a própria música surpresa; as dos outros chegam escondidas
  const d = params.get('d');
  const aparelho = aparelhoValido(d) ? d : null;
  let fechado = false;

  const stream = new ReadableStream({
    start(controller) {
      const enviar = (evento: string, dados: unknown) => {
        try {
          controller.enqueue(enc.encode(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`));
        } catch {
          fechar();
        }
      };

      registrarTela(modo, 1);
      enviar('state', estadoPara(aparelho));
      enviar('jobs', listarJobs().map(j => jobPara(j, aparelho)));

      const onState = () => enviar('state', estadoPara(aparelho));
      const onAnchor = (a: unknown) => enviar('anchor', a);
      const onPitch = (p: unknown) => enviar('pitch', p);
      const onJob = (j: JobInfo) => enviar('job', jobPara(j, aparelho));
      const onLibrary = () => enviar('library', {});
      const onHistory = () => enviar('history', {});
      hub.on('state', onState);
      hub.on('anchor', onAnchor);
      hub.on('pitch', onPitch);
      hub.on('job', onJob);
      hub.on('library', onLibrary);
      hub.on('history', onHistory);

      // comentário a cada 15 s mantém a conexão viva em proxies/túneis
      const ping = setInterval(() => {
        try {
          controller.enqueue(enc.encode(': ping\n\n'));
        } catch {
          fechar();
        }
      }, 15000);

      fechar = () => {
        if (fechado) return;
        fechado = true;
        registrarTela(modo, -1);
        clearInterval(ping);
        hub.off('state', onState);
        hub.off('anchor', onAnchor);
        hub.off('pitch', onPitch);
        hub.off('job', onJob);
        hub.off('library', onLibrary);
        hub.off('history', onHistory);
        try {
          controller.close();
        } catch { /* já fechado */ }
      };
      req.signal.addEventListener('abort', () => fechar());
    },
    cancel() {
      fechar();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
