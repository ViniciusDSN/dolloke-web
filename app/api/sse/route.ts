import fs from 'fs';

export const dynamic = 'force-dynamic';

const stateFile = String.raw`C:\Users\drdro\OneDrive\Documentos\UVR\estado_fila.json`;

export async function GET(req: Request) {
  const stream = new ReadableStream({
    start(controller) {
      let lastModified = 0;

      const checkAndSendState = () => {
        try {
          if (fs.existsSync(stateFile)) {
            const stats = fs.statSync(stateFile);
            
            if (stats.mtimeMs > lastModified) {
              const data = fs.readFileSync(stateFile, 'utf-8');
              
              try {
                // 1. Testa se o JSON é válido
                const parsedData = JSON.parse(data);
                // 2. Transforma em uma linha só (sem os \n que quebram o SSE)
                const singleLineData = JSON.stringify(parsedData);
                
                lastModified = stats.mtimeMs;
                // 3. Envia com segurança
                controller.enqueue(new TextEncoder().encode(`data: ${singleLineData}\n\n`));
              } catch (parseError) {
                // Se o arquivo estiver sendo gravado naquele milissegundo, ele ignora silenciosamente
              }
            }
          }
        } catch (e) {}
      };

      checkAndSendState();
      const intervalId = setInterval(checkAndSendState, 500);

      req.signal.addEventListener('abort', () => {
        clearInterval(intervalId);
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