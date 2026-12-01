import { EventEmitter } from 'events';

// EventEmitter global para notificações instantâneas de estado (state-change).
// Usado pelo SSE para acordar conexões quando o estado muda.
class LiveEmitter extends EventEmitter {}

const globalForLive = global as unknown as {
  liveEmitter: LiveEmitter | undefined;
};

export const liveEmitter = globalForLive.liveEmitter ?? new LiveEmitter();
liveEmitter.setMaxListeners(100);

if (process.env.NODE_ENV !== 'production') {
  globalForLive.liveEmitter = liveEmitter;
}
