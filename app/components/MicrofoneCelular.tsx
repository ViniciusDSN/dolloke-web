"use client";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AppConfig, Jogador, MobilePlayer, NotaAlvo, PitchFrame, Tocando } from '@/lib/shared/types';
import { api } from '@/lib/client/api';
import { canal } from '@/lib/client/live';
import { abrirMicrofone, atrasoEntrada, criarDetector, meiaJanela, type Detector } from '@/lib/client/afinacao';
import { PontuacaoAoVivo, TOLERANCIA_SEMITONS, primeiraNotaAte } from '@/lib/shared/scoring';
import { LIVE_SEND_INTERVAL_MS } from '@/lib/shared/constants';
import { formatTime } from '@/lib/shared/lyrics';
import type { GraficoAfinacao } from '@/lib/client/grafico';
import GraficoAfinacaoView from './GraficoAfinacao';
import { AlertCircle, Flame, Loader2, Pause, Play, SkipForward, SlidersHorizontal, User } from 'lucide-react';

// ==========================================
// CELULAR DO CANTOR
// O som sai das caixas (microfones de mesa); o celular só escuta para pontuar.
// Tempo da música = âncora publicada pela TV/PC + relógio do servidor.
// ==========================================

interface Props {
  tocando: Tocando;
  jogador: MobilePlayer;
  /** o mesmo cantor como o servidor vê (pontuação final, atraso medido) */
  noServidor?: Jogador;
  config: AppConfig;
}

const CHAVE_LATENCIA = 'dolloke_latencia_celular';
const pts = (n: number) => Math.round(n).toLocaleString('pt-BR');

/** Atraso do microfone deste aparelho (ms), guardado no próprio celular */
function useLatencia(padrao: number): [number, (v: number) => void] {
  const [v, setV] = useState(padrao);
  useEffect(() => {
    try {
      const s = localStorage.getItem(CHAVE_LATENCIA);
      if (s !== null && Number.isFinite(Number(s))) setV(Number(s));
    } catch { /* sem armazenamento */ }
  }, []);
  const salvar = useCallback((n: number) => {
    const x = Math.max(0, Math.min(600, Math.round(n)));
    setV(x);
    try {
      localStorage.setItem(CHAVE_LATENCIA, String(x));
    } catch { /* sem armazenamento */ }
  }, []);
  return [v, salvar];
}

/** Mantém a tela acesa enquanto canta */
function useTelaAcesa(ativo: boolean) {
  useEffect(() => {
    if (!ativo || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let trava: WakeLockSentinel | null = null;
    let vivo = true;
    const pedir = async () => {
      if (document.visibilityState !== 'visible' || trava) return;
      try {
        const t = await navigator.wakeLock.request('screen');
        if (!vivo) {
          t.release().catch(() => {});
          return;
        }
        trava = t;
        t.addEventListener('release', () => {
          if (trava === t) trava = null;
        });
      } catch { /* sem permissão */ }
    };
    pedir();
    const onVis = () => {
      if (document.visibilityState === 'visible') pedir();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      vivo = false;
      document.removeEventListener('visibilitychange', onVis);
      trava?.release().catch(() => {});
      trava = null;
    };
  }, [ativo]);
}

type EstadoMic = 'desligado' | 'ligando' | 'ativo' | 'sem_permissao' | 'tocar_para_ligar';

export default function MicrofoneCelular({ tocando, jogador, noServidor, config }: Props) {
  const scoring = config.scoringEnabled;
  const fase = tocando.fase;
  const playerId = jogador.id;

  const [notas, setNotas] = useState<NotaAlvo[]>([]);
  const [latencia, setLatencia] = useLatencia(config.latencyCelular);
  const [estadoMic, setEstadoMic] = useState<EstadoMic>('desligado');
  const [placar, setPlacar] = useState({ score: 0, pct: 0 });
  const [acertando, setAcertando] = useState(false);
  const [status, setStatus] = useState('');
  const [ajustes, setAjustes] = useState(false);
  const [envio, setEnvio] = useState<'nada' | 'enviando' | 'enviado' | 'falhou'>('nada');
  const [vol, setVol] = useState<{ geral?: number; voc?: number }>({});

  const trilhaRef = useRef<PitchFrame[]>([]);
  const pendentesRef = useRef<PitchFrame[]>([]);
  const pontRef = useRef<PontuacaoAoVivo | null>(null);
  const ultimoAcertoRef = useRef(0);
  const graficoRef = useRef<GraficoAfinacao | null>(null);
  const latRef = useRef(latencia);
  latRef.current = latencia;
  const faseRef = useRef(fase);
  faseRef.current = fase;
  const notasRef = useRef<NotaAlvo[]>([]);
  const enviouRef = useRef(false);

  // --- gabarito ---
  useEffect(() => {
    let vivo = true;
    api.notas(tocando.songId).then(n => {
      if (!vivo) return;
      notasRef.current = n;
      setNotas(n);
    });
    return () => {
      vivo = false;
    };
  }, [tocando.songId]);

  useEffect(() => {
    pontRef.current = new PontuacaoAoVivo(notas, config.dificuldade);
    // trilha já gravada (página não recarregou): recalcula com o gabarito novo
    for (const [t, m] of trilhaRef.current) pontRef.current.add(t, m);
  }, [notas, config.dificuldade]);

  // --- microfone + detector (fica ligado a música inteira; na pausa só não grava) ---
  const cantando = scoring && fase === 'cantando';
  const continuarRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!cantando) return;
    let vivo = true;
    let stream: MediaStream | null = null;
    let det: Detector | null = null;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC({ latencyHint: 'interactive' });
    // resume() pode ficar pendente para sempre sem um toque: espera no máximo 1 s
    const tentarLigar = () =>
      Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 1000))]).then(() => ctx.state === 'running');

    const montar = async () => {
      if (!vivo || !stream) return;
      const fonte = ctx.createMediaStreamSource(stream);
      const atraso = atrasoEntrada(stream) + meiaJanela(ctx);
      det = await criarDetector(ctx, fonte, 'mix', q => {
        if (faseRef.current !== 'cantando' || !canal.tocandoAgora()) return;
        const t = canal.posicao() - atraso - latRef.current / 1000;
        if (t < 0) return;
        const r = pontRef.current?.add(t, q.m) ?? null;
        if (!(q.m > 0)) return;
        const f: PitchFrame = [Math.round(t * 100) / 100, Math.round(q.m * 10) / 10];
        trilhaRef.current.push(f);
        pendentesRef.current.push(f);
        graficoRef.current?.add(playerId, t, q.m);
        if (r === true) ultimoAcertoRef.current = performance.now();
      });
      if (!vivo) {
        det.parar();
        return;
      }
      setEstadoMic('ativo');
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setEstadoMic('sem_permissao');
        return;
      }
      setEstadoMic('ligando');
      try {
        stream = await abrirMicrofone();
      } catch {
        if (vivo) setEstadoMic('sem_permissao');
        return;
      }
      if (!vivo) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      if (!(await tentarLigar())) {
        if (!vivo) return;
        // o botão chama resume() dentro do toque (exigência do iPhone)
        continuarRef.current = () => {
          tentarLigar().then(ok => {
            if (ok && vivo) {
              continuarRef.current = null;
              montar();
            }
          });
        };
        setEstadoMic('tocar_para_ligar');
        return;
      }
      await montar();
    })();

    return () => {
      vivo = false;
      continuarRef.current = null;
      det?.parar();
      stream?.getTracks().forEach(t => t.stop());
      if (ctx.state !== 'closed') ctx.close().catch(() => {});
      setEstadoMic('desligado');
    };
  }, [cantando, playerId]);

  useTelaAcesa(fase === 'cantando');

  // --- placar na tela + afinação ao vivo para a TV (4x por segundo) ---
  useEffect(() => {
    if (fase !== 'cantando') return;
    const t = setInterval(() => {
      const pos = canal.posicao();
      const p = pontRef.current;
      if (p) {
        const score = p.scoreAte(pos);
        const pct = p.pctAte(pos);
        setPlacar(a => (a.score === score && a.pct === pct ? a : { score, pct }));
        if (config.graficoAoVivo && pendentesRef.current.length) {
          api.aoVivo(playerId, pendentesRef.current, score);
        }
      }
      pendentesRef.current = [];
      setAcertando(performance.now() - ultimoAcertoRef.current < 350);
      const ns = notasRef.current;
      let txt = '';
      if (!canal.tocandoAgora()) txt = pos < 1 ? 'Prepare-se...' : 'Pausado';
      else if (ns.length) {
        const prox = ns[primeiraNotaAte(ns, pos)];
        txt = !prox ? 'Fim da letra' : prox.s - pos > 4 ? 'Pausa instrumental' : 'Cante!';
      }
      setStatus(txt);
    }, LIVE_SEND_INTERVAL_MS);
    return () => clearInterval(t);
  }, [fase, playerId, config.graficoAoVivo]);

  // --- fim da música: manda a trilha inteira (o servidor calcula a nota final) ---
  const enviar = useCallback(async () => {
    if (enviouRef.current || !scoring) return;
    enviouRef.current = true;
    setEnvio('enviando');
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      try {
        const r = await api.enviarTrilha(playerId, trilhaRef.current);
        if (r.ok) {
          setEnvio('enviado');
          return;
        }
        if (r.erro && /não está na partida|Sem música/.test(r.erro)) break;
      } catch { /* rede */ }
      await new Promise(res => setTimeout(res, 800 * (tentativa + 1)));
    }
    setEnvio('falhou');
  }, [playerId, scoring]);

  useEffect(() => {
    if (fase === 'resultado') enviar();
  }, [fase, enviar]);

  // --- controles ---
  const tocandoAgora = tocando.isPlaying;
  const aguardandoInicio = fase === 'cantando' && !tocandoAgora && tocando.anchor.pos < 0.5;
  const alternar = () => api.acao({ action: 'TOGGLE_PLAY' }).catch(() => {});
  const pular = () => {
    if (confirm('Pular esta música?')) api.acao({ action: 'FINISH', completed: false, filaId: tocando.filaId }).catch(() => {});
  };
  const enviarCfg = (patch: Partial<AppConfig>) => api.acao({ action: 'SET_CONFIG', ...patch }).catch(() => {});
  const volGeral = vol.geral ?? config.volumeGeral;
  const volVoc = vol.voc ?? config.vocVolume;

  const foto = noServidor?.fotoUrl ?? jogador.foto;
  const atrasoMedido = noServidor?.atraso ?? 0;

  // ==========================================
  // RESULTADO
  // ==========================================
  if (fase === 'resultado') {
    const pronto = noServidor?.enviou;
    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center gap-5 p-6 text-center font-sans">
        <Avatar foto={foto} nome={jogador.nome} destaque={!!pronto} />
        <h3 className="text-base font-black text-white">{jogador.nome}</h3>
        {!scoring ? (
          <p className="text-zinc-400 text-sm font-bold">Valeu por cantar!</p>
        ) : pronto ? (
          <>
            <div className="bg-zinc-900/60 border border-zinc-800 px-6 py-4 rounded-2xl">
              <p className="text-[9px] font-black text-zinc-500 uppercase tracking-widest mb-1">Pontuação final</p>
              <p className="text-4xl font-black text-emerald-400 tracking-tight">{pts(noServidor?.score ?? 0)}</p>
              {noServidor?.pct != null && <p className="text-xs text-zinc-400 font-bold mt-1">{noServidor.pct}% das notas certas</p>}
            </div>
            <p className="text-zinc-500 text-xs font-bold uppercase tracking-widest">Veja o pódio na TV!</p>
            {Math.abs(atrasoMedido) >= 0.1 && (
              <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-3 max-w-xs text-left">
                <p className="text-[11px] text-zinc-400 leading-snug">
                  Sua voz chegou {Math.round(Math.abs(atrasoMedido) * 1000)} ms {atrasoMedido > 0 ? 'atrasada' : 'adiantada'}. A
                  pontuação já compensou; ajustar deixa o gráfico e o &quot;Perfeito!&quot; mais certos nas próximas.
                </p>
                <button
                  onClick={() => setLatencia(latencia + atrasoMedido * 1000)}
                  className="mt-2 w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-black uppercase tracking-wider py-2 rounded-xl cursor-pointer"
                >
                  Ajustar este celular ({latencia} → {Math.max(0, Math.min(600, Math.round(latencia + atrasoMedido * 1000)))} ms)
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center gap-3">
            {envio === 'falhou' ? (
              <>
                <p className="text-red-400 text-sm font-bold flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> Não consegui enviar sua voz</p>
                <button
                  onClick={() => {
                    enviouRef.current = false;
                    enviar();
                  }}
                  className="bg-emerald-500 text-black px-5 py-2.5 rounded-full font-black text-xs uppercase tracking-wider cursor-pointer"
                >
                  Tentar de novo
                </button>
              </>
            ) : (
              <>
                <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
                <p className="text-zinc-400 text-sm font-bold">Calculando sua pontuação...</p>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // CANTANDO
  // ==========================================
  return (
    <div className="min-h-screen bg-[#09090b] flex flex-col justify-start gap-4 p-4 overflow-y-auto font-sans relative">
      <div
        className={`absolute inset-0 transition-opacity duration-200 pointer-events-none ${acertando ? 'opacity-100' : 'opacity-0'}`}
        style={{ background: 'radial-gradient(circle at center, rgba(16,185,129,0.22) 0%, transparent 70%)' }}
      />

      {/* Música */}
      <div className="relative z-10 flex items-center gap-3 bg-zinc-900/60 border border-zinc-800 p-3 rounded-2xl">
        <div className="w-14 h-14 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 shrink-0">
          {tocando.capaUrl ? (
            <img src={tocando.capaUrl} className="w-full h-full object-cover" alt="Capa" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-zinc-600 font-black text-[8px] tracking-wider">DOLLOKE</div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-[8px] font-black text-emerald-500 uppercase tracking-[0.3em]">Tocando</span>
          <h2 className="text-sm font-black text-white truncate">{tocando.titulo}</h2>
          {tocando.artista && <p className="text-[11px] text-zinc-500 font-bold truncate">{tocando.artista}</p>}
        </div>
      </div>

      {/* Cantor + placar */}
      <div className="relative z-10 flex flex-col items-center gap-3">
        <div className="relative">
          <Avatar foto={foto} nome={jogador.nome} destaque={acertando} />
          {scoring && acertando && (
            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-emerald-500 text-black text-[8px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full shadow-lg flex items-center gap-0.5 whitespace-nowrap">
              Perfeito! <Flame className="w-2.5 h-2.5" />
            </div>
          )}
        </div>
        <h3 className="text-sm font-black text-white tracking-tight leading-none">{jogador.nome}</h3>

        {scoring ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 px-4 py-2.5 rounded-2xl flex flex-col items-center gap-1.5 w-full max-w-[240px]">
            <span className="text-[8px] font-black text-zinc-500 uppercase tracking-widest leading-none">Sua pontuação</span>
            <span className="text-2xl font-black text-emerald-400 leading-none tracking-tighter">{pts(placar.score)}</span>
            <div className="w-full bg-zinc-950 h-1 rounded-full overflow-hidden">
              <div className="bg-emerald-400 h-full rounded-full transition-all duration-300" style={{ width: `${placar.pct}%` }} />
            </div>
            <div className="flex justify-between w-full text-[9px] font-bold text-zinc-500 px-1 leading-none">
              <span>{placar.pct}% das notas</span>
              <span className="text-zinc-400">{status}</span>
            </div>
          </div>
        ) : (
          <p className="text-[10px] text-zinc-500 font-bold tracking-wider uppercase">Pontuação desligada</p>
        )}
      </div>

      {/* Gráfico de afinação */}
      {scoring && notas.length > 0 && (
        <div className="relative z-10 h-32 rounded-2xl overflow-hidden border border-zinc-800 bg-[#0b0b0e]">
          <GraficoAfinacaoView
            notas={notas}
            jogadores={[{ id: playerId, cor: noServidor?.cor || '#10b981' }]}
            getPos={() => canal.posicao()}
            tocando={tocandoAgora}
            tolerancia={TOLERANCIA_SEMITONS[config.dificuldade] ?? 1}
            onGrafico={g => {
              graficoRef.current = g;
            }}
          />
        </div>
      )}

      {/* Controles */}
      <div className="relative z-10 bg-zinc-900/60 border border-zinc-800/80 p-3.5 rounded-2xl flex flex-col gap-2.5">
        <div className="flex justify-between items-center px-1">
          <span className="text-[8px] font-black text-zinc-500 uppercase tracking-widest">Controles</span>
          {!tocandoAgora && !aguardandoInicio && (
            <span className="text-[8px] font-black bg-amber-500/10 border border-amber-500/20 text-amber-500 px-1.5 py-0.5 rounded-md animate-pulse">PAUSADO</span>
          )}
        </div>

        <LinhaTempo duracao={tocando.duracao || 0} />

        <div className="flex gap-2">
          <button
            onClick={alternar}
            disabled={aguardandoInicio}
            className={`flex-1 py-3 px-3 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer font-black text-[10px] uppercase tracking-wider active:scale-95 ${
              aguardandoInicio
                ? 'bg-zinc-900 text-zinc-600 border border-zinc-800/50 opacity-50 cursor-not-allowed'
                : !tocandoAgora
                  ? 'bg-emerald-500 text-black'
                  : 'bg-zinc-950 border border-zinc-800 text-zinc-300'
            }`}
          >
            {aguardandoInicio ? (
              <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Começando...</>
            ) : !tocandoAgora ? (
              <><Play className="w-3.5 h-3.5 fill-current" /> Tocar</>
            ) : (
              <><Pause className="w-3.5 h-3.5 fill-current" /> Pausar</>
            )}
          </button>
          <button
            onClick={pular}
            className="flex-1 bg-red-500/10 border border-red-500/20 text-red-400 py-3 px-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer font-black text-[10px] uppercase tracking-wider active:scale-95"
          >
            <SkipForward className="w-3.5 h-3.5 fill-current" /> Pular
          </button>
        </div>

        <div className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border h-10 ${config.vocalsEnabled ? 'bg-indigo-950/20 border-indigo-900/40' : 'bg-zinc-950 border-zinc-800'}`}>
          <label className="flex shrink-0 items-center gap-2 cursor-pointer select-none">
            <input type="checkbox" checked={config.vocalsEnabled} onChange={e => enviarCfg({ vocalsEnabled: e.target.checked })} className="w-4 h-4 accent-indigo-500" />
            <span className={`text-[9px] font-black uppercase tracking-wider ${config.vocalsEnabled ? 'text-indigo-400' : 'text-zinc-500'}`}>Guia</span>
          </label>
          <input
            type="range" min="0" max="1" step="0.05" disabled={!config.vocalsEnabled} value={volVoc}
            onChange={e => setVol(v => ({ ...v, voc: parseFloat(e.currentTarget.value) }))}
            onPointerUp={e => {
              enviarCfg({ vocVolume: parseFloat(e.currentTarget.value) });
              setTimeout(() => setVol(v => ({ ...v, voc: undefined })), 800);
            }}
            className={`flex-1 h-1 ${config.vocalsEnabled ? 'accent-indigo-400' : 'opacity-30 pointer-events-none'}`}
          />
          <span className="text-[9px] font-mono font-bold w-8 text-zinc-400">{Math.round(volVoc * 100)}%</span>
        </div>

        <div className="flex items-center gap-2.5 bg-zinc-950 px-3 py-2 rounded-xl border border-zinc-800 h-10">
          <span className="text-[9px] font-black text-zinc-500 uppercase tracking-wider">Geral</span>
          <input
            type="range" min="0" max="1" step="0.05" value={volGeral}
            onChange={e => setVol(v => ({ ...v, geral: parseFloat(e.currentTarget.value) }))}
            onPointerUp={e => {
              enviarCfg({ volumeGeral: parseFloat(e.currentTarget.value) });
              setTimeout(() => setVol(v => ({ ...v, geral: undefined })), 800);
            }}
            className="flex-1 h-1 accent-emerald-500"
          />
          <span className="text-[9px] font-mono font-bold text-zinc-300 w-8">{Math.round(volGeral * 100)}%</span>
        </div>

        <button
          onClick={() => setAjustes(a => !a)}
          className="flex items-center justify-center gap-1.5 text-[9px] font-black uppercase tracking-wider text-zinc-500 py-1 cursor-pointer"
        >
          <SlidersHorizontal className="w-3 h-3" /> {ajustes ? 'Esconder ajustes' : 'Ajustes do microfone'}
        </button>
        {ajustes && (
          <div className="flex flex-col gap-1.5 bg-zinc-950 border border-zinc-800 rounded-xl p-3">
            <div className="flex items-center gap-2.5">
              <span className="text-[9px] font-black text-zinc-500 uppercase tracking-wider shrink-0">Atraso</span>
              <input
                type="range" min="0" max="600" step="10" value={latencia}
                onChange={e => setLatencia(parseFloat(e.currentTarget.value))}
                className="flex-1 h-1 accent-amber-500"
              />
              <span className="text-[9px] font-mono font-bold text-zinc-300 w-12 text-right">{latencia} ms</span>
            </div>
            <p className="text-[10px] text-zinc-500 leading-snug">
              Só deste celular. Se o &quot;Perfeito!&quot; aparece depois de você cantar a nota, aumente. A pontuação final já corrige até 0,3 s sozinha.
            </p>
          </div>
        )}
      </div>

      {/* Estado do microfone */}
      <div className="relative z-10">
        {estadoMic === 'tocar_para_ligar' ? (
          <button
            onClick={() => continuarRef.current?.()}
            className="w-full py-3 rounded-full bg-emerald-500 text-black font-black text-[10px] uppercase tracking-widest cursor-pointer"
          >
            Toque para ligar o microfone
          </button>
        ) : (
          <div
            className={`w-full py-2.5 rounded-full flex items-center justify-center gap-2 ${
              estadoMic === 'ativo'
                ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                : estadoMic === 'sem_permissao'
                  ? 'bg-red-500/10 border border-red-500/30 text-red-400'
                  : 'bg-zinc-900/50 border border-zinc-800 text-zinc-500'
            }`}
          >
            <div className={`w-1.5 h-1.5 rounded-full ${estadoMic === 'ativo' ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-600'}`} />
            <span className="font-bold text-[8px] tracking-widest uppercase">
              {!scoring
                ? 'Pontuação desligada'
                : estadoMic === 'ativo'
                  ? 'Microfone ouvindo'
                  : estadoMic === 'ligando'
                    ? 'Ligando o microfone...'
                    : estadoMic === 'sem_permissao'
                      ? 'Sem acesso ao microfone (precisa de HTTPS e permissão)'
                      : 'Microfone desligado'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function Avatar({ foto, nome, destaque }: { foto: string | null; nome: string; destaque: boolean }) {
  return (
    <div className={`w-20 h-20 rounded-full border-4 overflow-hidden bg-zinc-900 transition-all duration-200 ${destaque ? 'border-emerald-400 scale-105' : 'border-zinc-800'}`}>
      {foto ? (
        <img src={foto} className="w-full h-full object-cover" alt={nome} />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <User className="w-8 h-8 text-zinc-500" />
        </div>
      )}
    </div>
  );
}

/** Linha do tempo (segue a âncora; arrastar pede para a TV/PC pular) */
function LinhaTempo({ duracao }: { duracao: number }) {
  const barra = useRef<HTMLDivElement>(null);
  const texto = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const arrastando = useRef(false);

  useEffect(() => {
    const atualizar = () => {
      if (arrastando.current) return;
      const p = Math.min(canal.posicao(), duracao || Infinity);
      if (barra.current) barra.current.style.transform = `scaleX(${duracao ? Math.min(1, p / duracao) : 0})`;
      if (texto.current) texto.current.textContent = `${formatTime(p)} / ${formatTime(duracao)}`;
      if (input.current) input.current.value = String(p);
    };
    atualizar();
    const t = setInterval(atualizar, 250);
    return () => clearInterval(t);
  }, [duracao]);

  const soltar = (v: number) => {
    arrastando.current = false;
    api.acao({ action: 'SEEK', pos: v }).catch(() => {});
  };

  return (
    <div className="flex items-center gap-2.5 bg-zinc-950 px-2.5 py-1.5 rounded-xl border border-zinc-800/80 h-10">
      <span ref={texto} className="text-[9px] font-mono font-bold text-zinc-400 shrink-0">0:00 / 0:00</span>
      <div className="flex-1 relative flex items-center h-4">
        <input
          ref={input}
          type="range"
          min="0"
          max={duracao || 100}
          step="0.5"
          defaultValue={0}
          onPointerDown={() => {
            arrastando.current = true;
          }}
          onChange={e => {
            const v = parseFloat(e.currentTarget.value);
            if (barra.current) barra.current.style.transform = `scaleX(${duracao ? v / duracao : 0})`;
            if (texto.current) texto.current.textContent = `${formatTime(v)} / ${formatTime(duracao)}`;
          }}
          onPointerUp={e => soltar(parseFloat(e.currentTarget.value))}
          className="absolute w-full h-full opacity-0 z-10 cursor-pointer"
        />
        <div className="w-full bg-zinc-800 h-1 rounded-full overflow-hidden">
          <div ref={barra} className="h-full w-full bg-emerald-500 rounded-full origin-left" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}
