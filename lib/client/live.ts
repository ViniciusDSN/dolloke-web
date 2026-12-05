'use client';
// ==========================================
// CANAL AO VIVO (uma conexão SSE por aparelho)
// state  -> estado enxuto (fila, música, cantores, config): re-renderiza a tela
// anchor -> ponto da música (sem re-render; quem precisa lê na hora)
// pitch  -> afinação ao vivo dos celulares (só o gráfico usa)
// job/jobs/library/history -> processamento e listas
// ==========================================

import { useSyncExternalStore } from 'react';
import type { JobInfo, LiveState, PlaybackAnchor } from '../shared/types';
import { agoraServidor, manterRelogio } from './relogio';
import { idAparelho } from './aparelho';

type Ouvinte = (dados: unknown) => void;

export interface PacoteAfinacao {
  p: string;
  f: [number, number][];
  s?: number;
}

interface Snapshot {
  state: LiveState | null;
  jobs: JobInfo[];
  conectado: boolean;
}

class CanalAoVivo {
  private es: EventSource | null = null;
  private ouvintes = new Map<string, Set<Ouvinte>>();
  private assinantes = new Set<() => void>();
  private poll: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private iniciado = false;
  private jobsMap = new Map<string, JobInfo>();
  snap: Snapshot = { state: null, jobs: [], conectado: false };
  ancora: PlaybackAnchor | null = null;
  private modo = '';

  iniciar() {
    if (this.iniciado || typeof window === 'undefined') return;
    this.iniciado = true;
    manterRelogio();
    this.conectar();
  }

  private publicar(patch: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...patch };
    for (const fn of this.assinantes) fn();
  }

  private emitir(evento: string, dados: unknown) {
    const set = this.ouvintes.get(evento);
    if (set) for (const fn of set) fn(dados);
  }

  private filaIdAncora: string | null = null;

  private aplicarEstado(st: LiveState) {
    const t = st.tocando;
    if (!t) {
      this.ancora = null;
      this.filaIdAncora = null;
    } else if (t.filaId !== this.filaIdAncora || !this.ancora || t.anchor.at >= this.ancora.at) {
      this.ancora = t.anchor;
      this.filaIdAncora = t.filaId;
    }
    this.publicar({ state: st });
    this.emitir('state', st);
  }

  private conectar() {
    this.es?.close();
    // d = aparelho: o servidor manda as músicas surpresa dos outros escondidas
    const q = new URLSearchParams({ d: idAparelho() });
    if (this.modo) q.set('modo', this.modo);
    const es = new EventSource(`/api/sse?${q}`);
    this.es = es;
    es.onopen = () => {
      this.publicar({ conectado: true });
      if (this.poll) {
        clearInterval(this.poll);
        this.poll = null;
      }
    };
    const json = (fn: (d: never) => void) => (ev: MessageEvent) => {
      try {
        fn(JSON.parse(ev.data) as never);
      } catch { /* ignora pacote ruim */ }
    };
    es.addEventListener('state', json((st: LiveState) => this.aplicarEstado(st)));
    es.addEventListener('anchor', json((a: PlaybackAnchor) => {
      this.ancora = a;
      this.emitir('anchor', a);
    }));
    es.addEventListener('pitch', json((p: PacoteAfinacao) => this.emitir('pitch', p)));
    es.addEventListener('jobs', json((lista: JobInfo[]) => {
      this.jobsMap = new Map(lista.map(j => [j.id, j]));
      this.publicar({ jobs: lista });
    }));
    es.addEventListener('job', json((j: JobInfo) => {
      this.jobsMap.set(j.id, j);
      this.publicar({ jobs: [...this.jobsMap.values()].sort((a, b) => (a.id < b.id ? 1 : -1)) });
      this.emitir('job', j);
    }));
    es.addEventListener('library', () => this.emitir('library', null));
    es.addEventListener('history', () => this.emitir('history', null));
    es.onerror = () => {
      es.close();
      if (this.es === es) this.es = null;
      this.publicar({ conectado: false });
      // enquanto o canal está fora, pega o estado de 3 em 3 s
      if (!this.poll) {
        this.poll = setInterval(async () => {
          try {
            this.aplicarEstado(await (await fetch(`/api/fila?d=${idAparelho()}`)).json());
          } catch { /* servidor fora */ }
        }, 3000);
      }
      if (this.retry) clearTimeout(this.retry);
      this.retry = setTimeout(() => this.conectar(), 2000);
    };
  }

  /** TV/PC se identificam no canal (o servidor sabe quais telas estão abertas) */
  definirModo(modo: string) {
    if (modo === this.modo) return;
    this.modo = modo;
    if (this.iniciado) this.conectar();
  }

  on(evento: string, fn: Ouvinte): () => void {
    this.iniciar();
    let set = this.ouvintes.get(evento);
    if (!set) {
      set = new Set();
      this.ouvintes.set(evento, set);
    }
    set.add(fn);
    return () => set!.delete(fn);
  }

  assinar = (fn: () => void) => {
    this.iniciar();
    this.assinantes.add(fn);
    return () => this.assinantes.delete(fn);
  };

  /** Posição atual da música (s) segundo a âncora da TV/PC */
  posicao(): number {
    const a = this.ancora;
    if (!a) return 0;
    return a.playing ? a.pos + (agoraServidor() - a.at) / 1000 : a.pos;
  }

  tocandoAgora(): boolean {
    return !!this.ancora?.playing;
  }
}

const g = globalThis as unknown as { __dollokeCanal?: CanalAoVivo };
export const canal: CanalAoVivo = g.__dollokeCanal ?? (g.__dollokeCanal = new CanalAoVivo());

const SNAP_SERVIDOR: Snapshot = { state: null, jobs: [], conectado: false };

/** Estado ao vivo para a tela (re-renderiza só quando o estado/jobs mudam) */
export function useLive(): Snapshot {
  return useSyncExternalStore(canal.assinar, () => canal.snap, () => SNAP_SERVIDOR);
}
