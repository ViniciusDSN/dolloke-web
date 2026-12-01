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
import { Capa, FundoCapa } from './Palco';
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
  const [v, setV] = useState(() => {
    try {
      const s = typeof localStorage !== 'undefined' ? localStorage.getItem(CHAVE_LATENCIA) : null;
      if (s !== null && Number.isFinite(Number(s))) return Number(s);
    } catch { /* sem armazenamento */ }
    return padrao;
  });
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
  const faseRef = useRef(fase);
  useEffect(() => {
    latRef.current = latencia;
    faseRef.current = fase;
  }, [latencia, fase]);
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
    if (fase !== 'resultado') return;
    const t = setTimeout(enviar, 0);
    return () => clearTimeout(t);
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
      <div className="min-h-screen relative overflow-hidden flex flex-col items-center justify-center gap-5 p-6 text-center text-white">
        <FundoCapa capaUrl={tocando.capaUrl} />
        <div className="relative z-10 flex flex-col items-center gap-5 w-full max-w-sm">
          <Avatar foto={foto} nome={jogador.nome} cor={noServidor?.cor} destaque={!!pronto} />
          <h3 className="font-display text-2xl font-extrabold">{jogador.nome}</h3>
          {!scoring ? (
            <p className="text-white/80 text-lg font-semibold">Valeu por cantar!</p>
          ) : pronto ? (
            <>
              <div className="bg-white/15 backdrop-blur-sm px-8 py-5 rounded-[1.75rem] w-full">
                <p className="text-sm font-semibold text-white/75 uppercase tracking-[0.2em] mb-1">Pontuação final</p>
                <p className="font-display text-6xl font-extrabold text-emerald-500 tabular-nums drop-shadow-[0_4px_0_rgba(40,8,80,0.45)]">{pts(noServidor?.score ?? 0)}</p>
                {noServidor?.pct != null && <p className="text-base text-white/85 font-semibold mt-1">{noServidor.pct}% das notas certas</p>}
              </div>
              <p className="bg-white/15 rounded-full px-5 py-2 font-semibold">Veja o pódio na TV!</p>
              {Math.abs(atrasoMedido) >= 0.1 && (
                <div className="bg-zinc-950/50 rounded-[1.5rem] p-4 text-left w-full">
                  <p className="text-sm text-white/80 leading-snug">
                    Sua voz chegou {Math.round(Math.abs(atrasoMedido) * 1000)} ms {atrasoMedido > 0 ? 'atrasada' : 'adiantada'}. A
                    pontuação já compensou; ajustar deixa o gráfico e o &quot;Perfeito!&quot; mais certos nas próximas.
                  </p>
                  <button
                    onClick={() => setLatencia(latencia + atrasoMedido * 1000)}
                    className="mt-3 w-full bg-white/15 hover:bg-white/25 text-white text-sm font-semibold py-3 rounded-full cursor-pointer"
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
                  <p className="text-red-300 text-base font-semibold flex items-center gap-1.5"><AlertCircle className="w-5 h-5" /> Não consegui enviar sua voz</p>
                  <button
                    onClick={() => {
                      enviouRef.current = false;
                      enviar();
                    }}
                    className="bg-emerald-500 text-zinc-950 px-7 py-3 rounded-full font-display font-extrabold text-lg cursor-pointer"
                  >
                    Tentar de novo
                  </button>
                </>
              ) : (
                <>
                  <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
                  <p className="text-white/85 text-lg font-semibold">Calculando sua pontuação...</p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // CANTANDO
  // ==========================================
  return (
    <div className="min-h-screen relative overflow-hidden text-white">
      <FundoCapa capaUrl={tocando.capaUrl} />
      <div
        className={`absolute inset-0 z-[1] transition-opacity duration-200 pointer-events-none ${acertando ? 'opacity-100' : 'opacity-0'}`}
        style={{ background: 'radial-gradient(circle at 50% 35%, rgba(255,230,0,0.28) 0%, transparent 65%)' }}
      />

      <div className="relative z-10 flex flex-col gap-4 p-4 pb-8 max-w-md mx-auto">
        {/* Música */}
        <div className="flex items-center gap-3">
          <Capa url={tocando.capaUrl} className="w-16 h-16 rounded-2xl -rotate-[4deg] border-4 border-white shrink-0" />
          <div className="min-w-0 flex-1">
            <span className="text-xs font-semibold text-white/75 uppercase tracking-[0.25em]">Tocando</span>
            <h2 className="font-display text-xl font-extrabold truncate leading-tight">{tocando.titulo}</h2>
            {tocando.artista && <p className="text-sm text-white/75 font-semibold truncate">{tocando.artista}</p>}
          </div>
        </div>

        {/* Cantor + placar */}
        <div className="flex flex-col items-center gap-3 mt-2">
          <div className="relative">
            <Avatar foto={foto} nome={jogador.nome} cor={noServidor?.cor} destaque={acertando} />
            {scoring && acertando && (
              <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 bg-emerald-500 text-zinc-950 text-sm font-display font-extrabold px-3.5 py-1 rounded-full shadow-lg flex items-center gap-1 whitespace-nowrap">
                Perfeito! <Flame className="w-4 h-4" />
              </div>
            )}
          </div>
          <h3 className="font-display text-xl font-extrabold mt-1">{jogador.nome}</h3>

          {scoring ? (
            <div className="bg-white/15 backdrop-blur-sm px-5 py-4 rounded-[1.75rem] flex flex-col items-center gap-2 w-full">
              <span className="text-xs font-semibold text-white/75 uppercase tracking-[0.2em]">Sua pontuação</span>
              <span className="font-display text-5xl font-extrabold text-emerald-500 leading-none tabular-nums drop-shadow-[0_4px_0_rgba(40,8,80,0.45)]">{pts(placar.score)}</span>
              <div className="w-full bg-zinc-950/50 h-2.5 rounded-full overflow-hidden mt-1">
                <div className="bg-emerald-500 h-full rounded-full transition-all duration-300" style={{ width: `${placar.pct}%` }} />
              </div>
              <div className="flex justify-between w-full text-sm font-semibold text-white/80 px-1">
                <span>{placar.pct}% das notas</span>
                <span>{status}</span>
              </div>
            </div>
          ) : (
            <p className="bg-white/15 rounded-full px-4 py-1.5 text-sm font-semibold">Pontuação desligada</p>
          )}
        </div>

        {/* Gráfico de afinação */}
        {scoring && notas.length > 0 && (
          <div className="h-36 rounded-[1.5rem] overflow-hidden bg-zinc-950/40">
            <GraficoAfinacaoView
              notas={notas}
              jogadores={[{ id: playerId, cor: noServidor?.cor || '#ffe600' }]}
              getPos={() => canal.posicao()}
              tocando={tocandoAgora}
              tolerancia={TOLERANCIA_SEMITONS[config.dificuldade] ?? 1}
              onGrafico={g => {
                graficoRef.current = g;
              }}
            />
          </div>
        )}

        {/* Estado do microfone */}
        {estadoMic === 'tocar_para_ligar' ? (
          <button
            onClick={() => continuarRef.current?.()}
            className="w-full py-4 rounded-full bg-emerald-500 text-zinc-950 font-display font-extrabold text-lg cursor-pointer shadow-[0_6px_0_rgba(0,0,0,0.25)]"
          >
            Toque para ligar o microfone
          </button>
        ) : (
          <div
            className={`w-full py-2.5 px-4 rounded-full flex items-center justify-center gap-2 text-sm font-semibold ${
              estadoMic === 'ativo' ? 'bg-emerald-500/20 text-emerald-300' : estadoMic === 'sem_permissao' ? 'bg-red-500/25 text-red-200' : 'bg-white/10 text-white/75'
            }`}
          >
            <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${estadoMic === 'ativo' ? 'bg-emerald-500 animate-pulse' : 'bg-white/40'}`} />
            <span className="text-center">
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

        {/* Controles */}
        <div className="bg-zinc-950/45 backdrop-blur-sm p-4 rounded-[1.75rem] flex flex-col gap-3">
          <div className="flex justify-between items-center px-1">
            <span className="text-xs font-semibold text-white/70 uppercase tracking-[0.2em]">Controles</span>
            {!tocandoAgora && !aguardandoInicio && (
              <span className="text-xs font-semibold bg-amber-500 text-zinc-950 px-2.5 py-0.5 rounded-full animate-pulse">Pausado</span>
            )}
          </div>

          <LinhaTempo duracao={tocando.duracao || 0} />

          <div className="flex gap-2">
            <button
              onClick={alternar}
              disabled={aguardandoInicio}
              className={`flex-1 py-3.5 rounded-full flex items-center justify-center gap-2 transition-all cursor-pointer font-semibold text-base active:scale-95 ${
                aguardandoInicio ? 'bg-white/10 text-white/50 cursor-not-allowed' : !tocandoAgora ? 'bg-emerald-500 text-zinc-950' : 'bg-white/15 text-white'
              }`}
            >
              {aguardandoInicio ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Começando...</>
              ) : !tocandoAgora ? (
                <><Play className="w-4 h-4 fill-current" /> Tocar</>
              ) : (
                <><Pause className="w-4 h-4 fill-current" /> Pausar</>
              )}
            </button>
            <button onClick={pular} className="flex-1 bg-red-500/85 text-white py-3.5 rounded-full flex items-center justify-center gap-2 cursor-pointer font-semibold text-base active:scale-95">
              <SkipForward className="w-4 h-4 fill-current" /> Pular
            </button>
          </div>

          <div className={`flex items-center gap-3 px-4 rounded-full h-12 ${config.vocalsEnabled ? 'bg-indigo-500/25' : 'bg-white/10'}`}>
            <label className="flex shrink-0 items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={config.vocalsEnabled} onChange={e => enviarCfg({ vocalsEnabled: e.target.checked })} className="w-4 h-4 accent-indigo-500" />
              <span className={`text-sm font-semibold ${config.vocalsEnabled ? 'text-indigo-300' : 'text-white/70'}`}>Guia</span>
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
            <span className="text-sm font-mono font-bold w-11 text-right text-white/80">{Math.round(volVoc * 100)}%</span>
          </div>

          <div className="flex items-center gap-3 bg-white/10 px-4 rounded-full h-12">
            <span className="text-sm font-semibold text-white/70">Geral</span>
            <input
              type="range" min="0" max="1" step="0.05" value={volGeral}
              onChange={e => setVol(v => ({ ...v, geral: parseFloat(e.currentTarget.value) }))}
              onPointerUp={e => {
                enviarCfg({ volumeGeral: parseFloat(e.currentTarget.value) });
                setTimeout(() => setVol(v => ({ ...v, geral: undefined })), 800);
              }}
              className="flex-1 h-1 accent-emerald-500"
            />
            <span className="text-sm font-mono font-bold text-white/80 w-11 text-right">{Math.round(volGeral * 100)}%</span>
          </div>

          <button onClick={() => setAjustes(a => !a)} className="flex items-center justify-center gap-1.5 text-sm font-semibold text-white/70 py-1 cursor-pointer">
            <SlidersHorizontal className="w-4 h-4" /> {ajustes ? 'Esconder ajustes' : 'Ajustes do microfone'}
          </button>
          {ajustes && (
            <div className="flex flex-col gap-2 bg-white/10 rounded-[1.25rem] p-4">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-white/70 shrink-0">Atraso</span>
                <input type="range" min="0" max="600" step="10" value={latencia} onChange={e => setLatencia(parseFloat(e.currentTarget.value))} className="flex-1 h-1 accent-amber-500" />
                <span className="text-sm font-mono font-bold text-white/80 w-16 text-right">{latencia} ms</span>
              </div>
              <p className="text-sm text-white/70 leading-snug">
                Só deste celular. Se o &quot;Perfeito!&quot; aparece depois de você cantar a nota, aumente. A pontuação final já corrige até 0,3 s sozinha.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Avatar({ foto, nome, cor, destaque }: { foto: string | null; nome: string; cor?: string; destaque: boolean }) {
  return (
    <div className={`rounded-full p-1.5 bg-white shadow-[0_8px_0_rgba(0,0,0,0.2)] transition-transform duration-200 ${destaque ? 'scale-110' : ''}`}>
      <div className="w-24 h-24 rounded-full overflow-hidden flex items-center justify-center" style={{ backgroundColor: cor || '#ffe600' }}>
        {foto ? (
          <img src={foto} className="w-full h-full object-cover" alt={nome} />
        ) : (
          <User className="w-10 h-10 text-zinc-950" />
        )}
      </div>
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
    <div className="flex items-center gap-3 px-1 h-10">
      <span ref={texto} className="text-sm font-semibold tabular-nums text-white/85 shrink-0">0:00 / 0:00</span>
      <div className="flex-1 relative flex items-center h-5">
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
        <div className="w-full bg-white/20 h-2.5 rounded-full overflow-hidden">
          <div ref={barra} className="h-full w-full bg-emerald-500 rounded-full origin-left" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}
