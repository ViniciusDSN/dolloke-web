import fs from 'fs';
import { PATHS } from '../_shared/config';
import { liveEmitter } from '../_shared/liveState';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const stream = new ReadableStream({
    start(controller) {
      let lastContent = '';
      let debounceTimer: ReturnType<typeof setTimeout> | null = null;

      const sendState = () => {
        try {
          if (!fs.existsSync(PATHS.STATE_FILE)) return;

          const data = fs.readFileSync(PATHS.STATE_FILE, 'utf-8');
          if (data === lastContent) return;

          try {
            const parsed = JSON.parse(data);
            const singleLine = JSON.stringify(parsed);
            lastContent = data;
            controller.enqueue(new TextEncoder().encode(`data: ${singleLine}\n\n`));
          } catch { /* JSON inválido — ignora */ }
        } catch { /* Erro de IO — ignora */ }
      };

      // Envia o estado inicial imediatamente
      sendState();

      // Debounce: agrupa mudanças rápidas e envia no máximo 1x a cada 200ms
      const debouncedSend = () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(sendState, 200);
      };

      // fs.watch é event-based (muito mais leve que fs.watchFile com polling)
      let watcher: fs.FSWatcher | null = null;
      try {
        watcher = fs.watch(PATHS.STATE_FILE, { persistent: false }, () => {
          debouncedSend();
        });
      } catch {
        // Fallback se fs.watch não funcionar (ex: rede compartilhada)
      }

      // Fallback de polling longo como último recurso
      const fallbackInterval = setInterval(sendState, 5000);

      // Notificação instantânea via EventEmitter (disparado pelo POST da fila)
      const handleStateChange = () => { debouncedSend(); };
      liveEmitter.on('state-change', handleStateChange);

      req.signal.addEventListener('abort', () => {
        if (watcher) watcher.close();
        if (debounceTimer) clearTimeout(debounceTimer);
        clearInterval(fallbackInterval);
        liveEmitter.off('state-change', handleStateChange);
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