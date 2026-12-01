"use client";
import { useEffect, useRef } from 'react';
import type { Jogador, NotaAlvo, PitchFrame } from '@/lib/shared/types';
import { abrirMicrofone, atrasoEntrada, criarDetector, meiaJanela, type Detector } from '@/lib/client/afinacao';
import { analisarEstiloVoz, applyVoiceEffectsConfig, createMicEffectsChain } from '../utils/audio';
import type { MicEffectNodes } from '../types';

// ==========================================
// MICROFONES LIGADOS NO PC (modo PC)
// Um contexto de áudio de baixa latência só para os microfones:
//  - retorno na caixa (com efeitos) quando "mic ligado"
//  - afinação de cada cantor (por aparelho e, se for interface com 2 entradas, por canal L/R)
// ==========================================

interface Opcoes {
  ativo: boolean;
  jogadores: Jogador[];
  micEnabled: boolean;
  micVolume: number;
  efeitos: boolean;
  notas: NotaAlvo[];
  latenciaMs: number;
  /** posição da música que está saindo na caixa agora */
  getPos: () => number;
  tocando: () => boolean;
  onQuadro?: (playerId: string, t: number, m: number) => void;
}

interface Aparelho {
  stream: MediaStream;
  fonte: MediaStreamAudioSourceNode;
  ganho: GainNode;
  fx: MicEffectNodes;
}

export function useMicsLocais(o: Opcoes) {
  const trilhas = useRef<Map<string, PitchFrame[]>>(new Map());
  const ctxRef = useRef<AudioContext | null>(null);
  const aparelhos = useRef<Map<string, Aparelho>>(new Map());
  const opts = useRef(o);
  useEffect(() => {
    opts.current = o;
  });

  // volume / efeitos do retorno
  const aplicar = () => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const op = opts.current;
    const cfg = analisarEstiloVoz(op.notas);
    for (const a of aparelhos.current.values()) {
      a.ganho.gain.setTargetAtTime(op.micEnabled ? op.micVolume : 0, ctx.currentTime, 0.05);
      applyVoiceEffectsConfig(a.fx, cfg, op.efeitos, ctx.currentTime);
    }
  };

  const locais = o.jogadores.filter(j => j.deviceId);
  const chave = locais.map(j => `${j.id}:${j.deviceId}:${j.canal || 'mix'}`).join('|');

  useEffect(() => {
    if (!o.ativo || !locais.length) return;
    let vivo = true;
    const mapa = aparelhos.current;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC({ latencyHint: 'interactive' });
    ctxRef.current = ctx;
    const detectores: Detector[] = [];

    (async () => {
      const porAparelho = new Map<string, Jogador[]>();
      for (const j of locais) {
        const lista = porAparelho.get(j.deviceId!) ?? [];
        lista.push(j);
        porAparelho.set(j.deviceId!, lista);
      }
      for (const [deviceId, js] of porAparelho) {
        try {
          const estereo = js.some(j => j.canal === 'L' || j.canal === 'R');
          const stream = await abrirMicrofone(deviceId, estereo);
          if (!vivo) {
            stream.getTracks().forEach(t => t.stop());
            return;
          }
          const fonte = ctx.createMediaStreamSource(stream);
          const ganho = ctx.createGain();
          ganho.gain.value = 0;
          fonte.connect(ganho);
          const fx = createMicEffectsChain(ctx, ganho);
          aparelhos.current.set(deviceId, { stream, fonte, ganho, fx });
          const atraso = atrasoEntrada(stream) + meiaJanela(ctx);
          for (const j of js) {
            if (!trilhas.current.has(j.id)) trilhas.current.set(j.id, []);
            const det = await criarDetector(ctx, fonte, j.canal || 'mix', q => {
              const op = opts.current;
              if (!op.tocando() || !(q.m > 0)) return;
              const t = op.getPos() - atraso - op.latenciaMs / 1000;
              if (t < 0) return;
              trilhas.current.get(j.id)?.push([Math.round(t * 100) / 100, Math.round(q.m * 10) / 10]);
              op.onQuadro?.(j.id, t, q.m);
            });
            detectores.push(det);
          }
        } catch (e) {
          console.error('[Dolloke] microfone não abriu:', deviceId, e);
        }
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      aplicar();
    })();

    return () => {
      vivo = false;
      detectores.forEach(d => d.parar());
      for (const a of mapa.values()) a.stream.getTracks().forEach(t => t.stop());
      mapa.clear();
      if (ctx.state !== 'closed') ctx.close();
      ctxRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.ativo, chave]);

  useEffect(aplicar, [o.micEnabled, o.micVolume, o.efeitos, o.notas]);

  return {
    /** trilhas completas dos cantores locais (para enviar no fim) */
    trilhas: () => trilhas.current,
    limpar: () => trilhas.current.clear(),
  };
}
