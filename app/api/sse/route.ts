import fs from 'fs';
import { PATHS } from '../_shared/config';
import { liveEmitter } from '../_shared/liveState';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const stream = new ReadableStream({
    start(controller) {
      let lastModified = 0;
      let lastContent = '';

      const sendState = () => {
        try {
          if (!fs.existsSync(PATHS.STATE_FILE)) return;

          const stats = fs.statSync(PATHS.STATE_FILE);
          if (stats.mtimeMs <= lastModified) return;

          const data = fs.readFileSync(PATHS.STATE_FILE, 'utf-8');
          if (data === lastContent) {
            lastModified = stats.mtimeMs;
            return;
          }

          try {
            const parsed = JSON.parse(data);
            const singleLine = JSON.stringify(parsed);
            lastModified = stats.mtimeMs;
            lastContent = data;
            controller.enqueue(new TextEncoder().encode(`data: ${singleLine}\n\n`));
          } catch { /* JSON inválido — ignora */ }
        } catch { /* Erro de IO — ignora */ }
      };

      sendState();

      // Monitoramento do arquivo de estado
      fs.watchFile(PATHS.STATE_FILE, { interval: 150 }, () => { sendState(); });
      const fallbackInterval = setInterval(sendState, 2000);

      // Notificação instantânea via EventEmitter (disparado pelo POST da fila)
      const handleStateChange = () => { sendState(); };
      liveEmitter.on('state-change', handleStateChange);

      // Ouvir atualizações de pitch em tempo real (em memória)
      const handlePitchUpdate = (data: { playerId: string; pitch: number; capturedAt?: number; serverReceivedAt?: number }) => {
        try {
          controller.enqueue(
            new TextEncoder().encode(`event: pitch-update\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch { /* Stream fechado/erro — ignora */ }
      };

      liveEmitter.on('pitch-update', handlePitchUpdate);

      req.signal.addEventListener('abort', () => {
        fs.unwatchFile(PATHS.STATE_FILE);
        clearInterval(fallbackInterval);
        liveEmitter.off('state-change', handleStateChange);
        liveEmitter.off('pitch-update', handlePitchUpdate);
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'X-Accel-Buffering': 'no',
    },
  });
}