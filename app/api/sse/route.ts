import fs from 'fs';
import { PATHS } from '../_shared/config';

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

      fs.watchFile(PATHS.STATE_FILE, { interval: 300 }, () => { sendState(); });
      const fallbackInterval = setInterval(sendState, 2000);

      req.signal.addEventListener('abort', () => {
        fs.unwatchFile(PATHS.STATE_FILE);
        clearInterval(fallbackInterval);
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