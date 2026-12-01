// ==========================================
// RELÓGIO DO SERVIDOR
// Todos os aparelhos calculam "em que ponto da música estamos" a partir da
// âncora publicada pela TV/PC. Para isso cada um precisa saber a hora do servidor.
// ==========================================

let deslocamento = 0; // servidor - local (ms)
let melhorRtt = Infinity;
let ultimaSync = 0;
let emAndamento: Promise<void> | null = null;

async function medir(): Promise<{ off: number; rtt: number } | null> {
  const t0 = performance.now();
  try {
    const r = await fetch('/api/time', { cache: 'no-store' });
    const { now } = (await r.json()) as { now: number };
    const t1 = performance.now();
    const rtt = t1 - t0;
    // hora local no meio da ida e volta
    const local = Date.now() - (t1 - (t0 + t1) / 2);
    return { off: now - local, rtt };
  } catch {
    return null;
  }
}

/** Faz algumas medições e fica com a de menor tempo de ida e volta */
export function sincronizarRelogio(amostras = 6): Promise<void> {
  if (emAndamento) return emAndamento;
  emAndamento = (async () => {
    let melhor: { off: number; rtt: number } | null = null;
    for (let i = 0; i < amostras; i++) {
      const m = await medir();
      if (m && (!melhor || m.rtt < melhor.rtt)) melhor = m;
    }
    if (melhor) {
      // aceita medição nova se for boa, ou se a antiga já está velha
      if (melhor.rtt <= melhorRtt * 1.5 || Date.now() - ultimaSync > 120000) {
        deslocamento = melhor.off;
        melhorRtt = melhor.rtt;
        ultimaSync = Date.now();
      }
    }
  })().finally(() => {
    emAndamento = null;
  });
  return emAndamento;
}

/** Hora do servidor (ms) */
export function agoraServidor(): number {
  return Date.now() + deslocamento;
}

export function precisaoRelogio(): number {
  return melhorRtt / 2;
}

let timer: ReturnType<typeof setInterval> | null = null;
/** Mantém o relógio acertado (a cada 60 s) */
export function manterRelogio(): () => void {
  sincronizarRelogio();
  if (!timer) timer = setInterval(() => sincronizarRelogio(4), 60000);
  return () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
}
