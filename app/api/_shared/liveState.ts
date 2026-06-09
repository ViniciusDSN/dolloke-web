import { EventEmitter } from 'events';

// EventEmitter global cached em memória no servidor Node.js
// para distribuir atualizações de pitch dos celulares para a TV sem salvar em disco.
class LiveEmitter extends EventEmitter {}

const globalForLive = global as unknown as {
  liveEmitter: LiveEmitter | undefined;
  livePitches: Record<string, number> | undefined;
};

export const liveEmitter = globalForLive.liveEmitter ?? new LiveEmitter();
liveEmitter.setMaxListeners(100);

export const livePitches = globalForLive.livePitches ?? {};

if (process.env.NODE_ENV !== 'production') {
  globalForLive.liveEmitter = liveEmitter;
  globalForLive.livePitches = livePitches;
}
