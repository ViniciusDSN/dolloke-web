import fs from 'fs';

export const dynamic = 'force-dynamic';

const stateFile = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\estado_fila.json`;

export async function GET(req: Request) {
  const stream = new ReadableStream({
    start(controller) {
      let lastModified = 0;
      let lastContent = '';

      const sendState = () => {
        try {
          if (!fs.existsSync(stateFile)) return;

          const stats = fs.statSync(stateFile);

          // Só lê se o arquivo realmente mudou
          if (stats.mtimeMs <= lastModified) return;

          const data = fs.readFileSync(stateFile, 'utf-8');

          // Evita reenviar conteúdo idêntico (race condition de mtime)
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
          } catch {
            // JSON inválido (arquivo sendo escrito neste momento) — ignora
          }
        } catch {
          // Erro de IO — ignora silenciosamente
        }
      };

      // Envio imediato do estado atual
      sendState();

      // Usa fs.watchFile como trigger principal (detecta mudanças reais)
      // com fallback de polling a cada 2s para garantir robustez
      const watcher = fs.watchFile(stateFile, { interval: 300 }, () => {
        sendState();
      });

      // Fallback: polling lento para caso o watchFile falhe em algum edge case
      const fallbackInterval = setInterval(sendState, 2000);

      req.signal.addEventListener('abort', () => {
        fs.unwatchFile(stateFile);
        clearInterval(fallbackInterval);
      });
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'X-Accel-Buffering': 'no'
    },
  });
}