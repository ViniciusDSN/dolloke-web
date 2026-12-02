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
import { useDoisToques } from '../hooks/useDoisToques';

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

/**
 * Quanto corrigir o atraso do microfone (s), ou null para não mexer.
 * A pontuação final já compensa até 0,3 s; isso só deixa o "Perfeito!" e o gráfico na hora certa.
 * Para não ficar mexendo à toa: só confia com 25%+ das notas; 0,2 s+ corrige na hora;
 * entre 0,1 e 0,2 s espera a música seguinte confirmar o mesmo lado (e usa a média das duas).
 */
const CHAVE_ATRASO_PENDENTE = 'dolloke_atraso_pendente';
function decidirAjusteAtraso(medido: number, pct: number): number | null {
  if (pct < 25) return null;
  let pendente: number | null = null;
  try {
    const s = localStorage.getItem(CHAVE_ATRASO_PENDENTE);
    pendente = s !== null && Number.isFinite(Number(s)) ? Number(s) : null;
    localStorage.removeItem(CHAVE_ATRASO_PENDENTE);
  } catch { /* sem armazenamento */ }
  const a = Math.abs(medido);
  if (a >= 0.2) return medido;
  if (a < 0.1) return null;
  if (pendente !== null && Math.abs(pendente) >= 0.1 && Math.sign(pendente) === Math.sign(medido)) return (medido + pendente) / 2;
  try {
    localStorage.setItem(CHAVE_ATRASO_PENDENTE, String(medido));
  } catch { /* sem armazenamento */ }
  return null;
}

// trilha da música atual guardada no aparelho (uma só; a de outra música é apagada)
const CHAVE_TRILHA = 'dolloke_trilha_';
function lerTrilha(chave: string): PitchFrame[] {
  try {
    const s = localStorage.getItem(chave);
    const v = s ? JSON.parse(s) : null;
    return Array.isArray(v) ? (v as PitchFrame[]) : [];
  } catch {
    return [];
  }
}
function guardarTrilha(chave: string, trilha: PitchFrame[] | null) {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(CHAVE_TRILHA) && k !== chave) localStorage.removeItem(k);
    }
    if (trilha) localStorage.setItem(chave, JSON.stringify(trilha));
    else localStorage.removeItem(chave);
  } catch { /* sem espaço ou sem armazenamento: segue sem guardar */ }
}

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
  // pontos/gráfico durante a música: chave global (vale para a TV e todos os celulares, ninguém vê antes)
  const aoVivo = scoring && config.graficoAoVivo;
  const fase = tocando.fase;
  const playerId = jogador.id;

  const [notas, setNotas] = useState<NotaAlvo[]>([]);
  const [latencia, setLatencia] = useLatencia(config.latencyCelular);
  const [estadoMic, setEstadoMic] = useState<EstadoMic>('desligado');
  const [placar, setPlacar] = useState({ score: 0, pct: 0 });
  const [acertando, setAcertando] = useState(false);
  const [status, setStatus] = useState('');
  const [envio, setEnvio] = useState<'nada' | 'enviando' | 'enviado' | 'falhou'>('nada');
  const [vol, setVol] = useState<{ geral?: number; voc?: number }>({});

  // a voz gravada fica guardada no aparelho: se a página recarregar sem querer, a pontuação continua
  const chaveTrilha = `${CHAVE_TRILHA}${tocando.filaId}_${playerId}`;
  const [trilhaSalva] = useState(() => lerTrilha(chaveTrilha));
  const trilhaRef = useRef<PitchFrame[]>(trilhaSalva);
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

  // guarda a voz no aparelho a cada 3 s (e ao sair da página), para sobreviver a um recarregar
  useEffect(() => {
    if (fase !== 'cantando' || !scoring) return;
    let tamanho = trilhaRef.current.length;
    const salvar = () => {
      if (trilhaRef.current.length === tamanho) return;
      tamanho = trilhaRef.current.length;
      guardarTrilha(chaveTrilha, trilhaRef.current);
    };
    const t = setInterval(salvar, 3000);
    window.addEventListener('pagehide', salvar);
    return () => {
      clearInterval(t);
      window.removeEventListener('pagehide', salvar);
      salvar();
    };
  }, [fase, scoring, chaveTrilha]);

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
          guardarTrilha(chaveTrilha, null);
          return;
        }
        if (r.erro && /não está na partida|Sem música/.test(r.erro)) break;
      } catch { /* rede */ }
      await new Promise(res => setTimeout(res, 800 * (tentativa + 1)));
    }
    setEnvio('falhou');
  }, [playerId, scoring, chaveTrilha]);

  useEffect(() => {
    if (fase !== 'resultado') return;
    const t = setTimeout(enviar, 0);
    return () => clearTimeout(t);
  }, [fase, enviar]);

  // --- controles ---
  const tocandoAgora = tocando.isPlaying;
  const aguardandoInicio = fase === 'cantando' && !tocandoAgora && tocando.anchor.pos < 0.5;
  const alternar = () => api.acao({ action: 'TOGGLE_PLAY' }).catch(() => {});
  // dois toques para pular: evita pular sem querer com o celular na mão
  const pular = useDoisToques(() => {
    api.acao({ action: 'FINISH', completed: false, filaId: tocando.filaId }).catch(() => {});
  });
  const enviarCfg = (patch: Partial<AppConfig>) => api.acao({ action: 'SET_CONFIG', ...patch }).catch(() => {});
  const volGeral = vol.geral ?? config.volumeGeral;
  const volVoc = vol.voc ?? config.vocVolume;

  const foto = noServidor?.fotoUrl ?? jogador.foto;
  const atrasoMedido = noServidor?.atraso ?? 0;

  // --- atraso do microfone se ajusta sozinho, uma vez por música e só quando precisa ---
  const ajustouRef = useRef(false);
  const [ajusteFeito, setAjusteFeito] = useState<number | null>(null);
  const enviou = !!noServidor?.enviou;
  const pctFinal = noServidor?.pct ?? 0;
  useEffect(() => {
    if (fase !== 'resultado' || !enviou || !scoring || ajustouRef.current) return;
    ajustouRef.current = true;
    const t = setTimeout(() => {
      const d = decidirAjusteAtraso(atrasoMedido, pctFinal);
      if (d === null) return;
      const novo = Math.max(0, Math.min(600, Math.round((latencia + d * 1000) / 10) * 10));
      if (novo === latencia) return;
      setLatencia(novo);
      setAjusteFeito(novo - latencia);
    }, 0);
    return () => clearTimeout(t);
  }, [fase, enviou, scoring, atrasoMedido, pctFinal, latencia, setLatencia]);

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
              {ajusteFeito !== null && (
                <p className="text-sm text-white/70 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-4 h-4 shrink-0" /> Microfone deste celular ajustado sozinho ({ajusteFeito > 0 ? '+' : ''}
                  {ajusteFeito} ms)
                </p>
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
    // altura da tela inteira (dvh = sem as barras do navegador): o gráfico estica/encolhe para
    // tudo caber sem rolar
    <div className="min-h-dvh relative overflow-hidden text-white">
      <FundoCapa capaUrl={tocando.capaUrl} />
      <div
        className={`absolute inset-0 z-[1] transition-opacity duration-200 pointer-events-none ${aoVivo && acertando ? 'opacity-100' : 'opacity-0'}`}
        style={{ background: 'radial-gradient(circle at 50% 35%, rgba(255,230,0,0.28) 0%, transparent 65%)' }}
      />

      <div className="relative z-10 flex flex-col gap-3 p-3 min-h-dvh max-w-md mx-auto">
        {/* Música */}
        <div className="flex items-center gap-3">
          <Capa url={tocando.capaUrl} className="w-12 h-12 rounded-xl -rotate-[4deg] border-[3px] border-white shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-extrabold truncate leading-tight">{tocando.titulo}</h2>
            {tocando.artista && <p className="text-sm text-white/75 font-semibold truncate">{tocando.artista}</p>}
          </div>
        </div>

        {/* Cantor + placar numa faixa só */}
        <div className="bg-white/15 backdrop-blur-sm p-3 rounded-[1.5rem] flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <Avatar foto={foto} nome={jogador.nome} cor={noServidor?.cor} destaque={aoVivo && acertando} pequeno />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-base font-extrabold truncate leading-tight">{jogador.nome}</h3>
              {aoVivo ? (
                <span className="font-display text-4xl font-extrabold text-emerald-500 leading-none tabular-nums drop-shadow-[0_3px_0_rgba(40,8,80,0.45)]">{pts(placar.score)}</span>
              ) : (
                <p className="text-sm font-semibold text-white/75 mt-0.5">{scoring ? `Pontos só no fim da música${status ? ` · ${status}` : ''}` : 'Pontuação desligada'}</p>
              )}
            </div>
            {aoVivo && (
              <div className="flex flex-col items-end gap-1 shrink-0 text-sm font-semibold text-white/80">
                {acertando ? (
                  <span className="bg-emerald-500 text-zinc-950 font-display font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1">
                    Perfeito! <Flame className="w-3.5 h-3.5" />
                  </span>
                ) : (
                  <span>{status}</span>
                )}
                <span>{placar.pct}% das notas</span>
              </div>
            )}
          </div>
          {aoVivo && (
            <div className="w-full bg-zinc-950/50 h-2 rounded-full overflow-hidden">
              <div className="bg-emerald-500 h-full rounded-full transition-all duration-300" style={{ width: `${placar.pct}%` }} />
            </div>
          )}
        </div>

        {/* Gráfico de afinação: ocupa o espaço que sobrar */}
        {aoVivo && notas.length > 0 ? (
          <div className="flex-1 min-h-24 rounded-[1.5rem] overflow-hidden bg-zinc-950/40">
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
        ) : (
          <div className="flex-1" />
        )}

        {/* Estado do microfone (com a pontuação desligada não há o que mostrar) */}
        {!scoring ? null : estadoMic === 'tocar_para_ligar' ? (
          <button
            onClick={() => continuarRef.current?.()}
            className="w-full py-4 rounded-full bg-emerald-500 text-zinc-950 font-display font-extrabold text-lg cursor-pointer shadow-[0_6px_0_rgba(0,0,0,0.25)]"
          >
            Toque para ligar o microfone
          </button>
        ) : (
          <div
            className={`w-full py-2 px-4 rounded-full flex items-center justify-center gap-2 text-sm font-semibold ${
              estadoMic === 'ativo' ? 'bg-emerald-500/20 text-emerald-300' : estadoMic === 'sem_permissao' ? 'bg-red-500/25 text-red-200' : 'bg-white/10 text-white/75'
            }`}
          >
            <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${estadoMic === 'ativo' ? 'bg-emerald-500 animate-pulse' : 'bg-white/40'}`} />
            <span className="text-center">
              {estadoMic === 'ativo'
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
        <div className="bg-zinc-950/45 backdrop-blur-sm p-3 rounded-[1.5rem] flex flex-col gap-2">
          <LinhaTempo duracao={tocando.duracao || 0} />

          <div className="flex gap-2">
            <button
              onClick={alternar}
              disabled={aguardandoInicio}
              className={`flex-1 py-3 rounded-full flex items-center justify-center gap-2 transition-all cursor-pointer font-semibold text-base active:scale-95 ${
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
            <button
              onClick={pular.tocar}
              className={`flex-1 py-3 rounded-full flex items-center justify-center gap-2 cursor-pointer font-semibold active:scale-95 transition-colors ${
                pular.armado ? 'bg-red-500 text-white text-sm ring-2 ring-white/70' : 'bg-red-500/60 text-white text-base'
              }`}
            >
              <SkipForward className="w-4 h-4 fill-current shrink-0" /> {pular.armado ? 'Toque de novo' : 'Pular'}
            </button>
          </div>

          <div className={`flex items-center gap-3 px-4 rounded-full h-11 ${config.vocalsEnabled ? 'bg-indigo-500/25' : 'bg-white/10'}`}>
            <label className="flex shrink-0 items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={config.vocalsEnabled} onChange={e => enviarCfg({ vocalsEnabled: e.target.checked })} className="w-4 h-4 accent-indigo-500" />
              <span className={`text-sm font-semibold ${config.vocalsEnabled ? 'text-indigo-300' : 'text-white/70'}`}>Guia</span>
            </label>
            <input
              type="range" min="0" max="1" step="0.05" disabled={!config.vocalsEnabled} value={volVoc}
              onChange={e => {
                const voc = parseFloat(e.currentTarget.value); // lido antes: o evento some dentro do setState
                setVol(v => ({ ...v, voc }));
              }}
              onPointerUp={e => {
                enviarCfg({ vocVolume: parseFloat(e.currentTarget.value) });
                setTimeout(() => setVol(v => ({ ...v, voc: undefined })), 800);
              }}
              className={`flex-1 h-1 ${config.vocalsEnabled ? 'accent-indigo-400' : 'opacity-30 pointer-events-none'}`}
            />
            <span className="text-sm font-mono font-bold w-11 text-right text-white/80">{Math.round(volVoc * 100)}%</span>
          </div>

          <div className="flex items-center gap-3 bg-white/10 px-4 rounded-full h-11">
            <span className="text-sm font-semibold text-white/70">Geral</span>
            <input
              type="range" min="0" max="1" step="0.05" value={volGeral}
              onChange={e => {
                const geral = parseFloat(e.currentTarget.value);
                setVol(v => ({ ...v, geral }));
              }}
              onPointerUp={e => {
                enviarCfg({ volumeGeral: parseFloat(e.currentTarget.value) });
                setTimeout(() => setVol(v => ({ ...v, geral: undefined })), 800);
              }}
              className="flex-1 h-1 accent-emerald-500"
            />
            <span className="text-sm font-mono font-bold text-white/80 w-11 text-right">{Math.round(volGeral * 100)}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Avatar({ foto, nome, cor, destaque, pequeno = false }: { foto: string | null; nome: string; cor?: string; destaque: boolean; pequeno?: boolean }) {
  return (
    <div className={`rounded-full bg-white transition-transform duration-200 ${pequeno ? 'p-1 shadow-[0_4px_0_rgba(0,0,0,0.2)]' : 'p-1.5 shadow-[0_8px_0_rgba(0,0,0,0.2)]'} ${destaque ? 'scale-110' : ''}`}>
      <div className={`${pequeno ? 'w-14 h-14' : 'w-24 h-24'} rounded-full overflow-hidden flex items-center justify-center`} style={{ backgroundColor: cor || '#ffe600' }}>
        {foto ? (
          <img src={foto} className="w-full h-full object-cover" alt={nome} />
        ) : (
          <User className={`${pequeno ? 'w-6 h-6' : 'w-10 h-10'} text-zinc-950`} />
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
    <div className="flex items-center gap-3 px-1 h-8">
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
