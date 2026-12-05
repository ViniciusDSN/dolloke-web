"use client";
import React, { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { AppConfig, FilaItem, Jogador, LetraData, NotaAlvo, Tocando } from '@/lib/shared/types';
import { obterMotor, type MotorAudio } from '@/lib/client/motorAudio';
import { api } from '@/lib/client/api';
import { aplicarAjuste, decidirAjusteAtraso } from '@/lib/client/atraso';
import { canal } from '@/lib/client/live';
import { agoraServidor } from '@/lib/client/relogio';
import type { GraficoAfinacao } from '@/lib/client/grafico';
import { ANCHOR_INTERVAL_MS, POST_SONG_DELAY_MS, ganhoNormalizacao } from '@/lib/shared/constants';
import { TOLERANCIA_SEMITONS } from '@/lib/shared/scoring';
import { formatTime } from '@/lib/shared/lyrics';
import LetraAoVivo from './LetraAoVivo';
import GraficoAfinacaoView from './GraficoAfinacao';
import { CabecalhoMusica, Cantores, FilaCard, FundoCapa, ProximaMusica } from './Palco';
import Podium from './Podium';
import { useMicsLocais } from '../hooks/useMicsLocais';

// ==========================================
// PALCO (TV / PC)
// Anfitrião (config.hostType === modo): toca o som, publica a "âncora"
// (ponto da música) para os celulares e fecha com o pódio.
// Espelho (outra tela aberta junto): sem som, segue a âncora e vira controle remoto.
// ==========================================

interface Props {
  tocando: Tocando;
  jogadores: Jogador[];
  modo: 'tv' | 'pc';
  config: AppConfig;
  fila: FilaItem[];
}

type Etapa = 'preparando' | 'contagem' | 'tocando' | 'calculando' | 'podio';

function useMotor(): MotorAudio {
  const motor = obterMotor(); // único na página
  const [, forcar] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const m = obterMotor();
    m.onEstado = forcar;
    return () => {
      if (m.onEstado === forcar) m.onEstado = null;
    };
  }, []);
  return motor;
}

// quantos palcos estão montados (o StrictMode monta, desmonta e monta de novo)
let palcosMontados = 0;

export default function KaraokePlayer({ tocando, jogadores, modo, config, fila }: Props) {
  const motor = useMotor();
  const isTV = modo === 'tv';
  const anfitriao = config.hostType === modo;
  const [etapa, setEtapa] = useState<Etapa>(tocando.fase === 'resultado' ? 'calculando' : 'preparando');
  const [contagem, setContagem] = useState(3);
  const [letra, setLetra] = useState<LetraData | null>(null);
  const [letraDe, setLetraDe] = useState<string | null>(null);
  // introdução longa: o cabeçalho (vinil + título) vai para o centro e volta ao canto antes da letra.
  // Só transform (posição/escala), que a TV faz na placa de vídeo sem redesenhar.
  const [introAtiva, setIntroAtiva] = useState(false);
  const cabecalhoRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = cabecalhoRef.current;
    if (!el) return;
    if (!introAtiva) {
      el.style.transform = '';
      return;
    }
    // mede onde ele fica no canto (sem transform) e calcula o caminho até o centro
    const transicao = el.style.transition;
    el.style.transition = 'none';
    el.style.transform = '';
    const r = el.getBoundingClientRect();
    void el.offsetWidth;
    el.style.transition = transicao;
    const escala = Math.min(1.7, (window.innerWidth * 0.9) / Math.max(1, r.width));
    const dx = window.innerWidth / 2 - (r.left + r.width / 2);
    const dy = window.innerHeight * 0.34 - (r.top + r.height / 2);
    el.style.transform = `translate(${dx}px, ${dy}px) scale(${escala})`;
  }, [introAtiva]);
  const letraCarregando = letraDe !== tocando.songId;
  const [notas, setNotas] = useState<NotaAlvo[]>([]);
  const [bloqueado, setBloqueado] = useState(false);
  const [micVolume, setMicVolume] = useState(1);
  const [local, setLocal] = useState<Partial<AppConfig>>({});
  const [podio, setPodio] = useState<Jogador[] | null>(null);
  const iniciouRef = useRef(false);
  const fimRef = useRef(false);
  const prazoRef = useRef(0);
  const graficoRef = useRef<GraficoAfinacao | null>(null);
  const anfitriaoRef = useRef(anfitriao);
  const jogadoresRef = useRef(jogadores);
  useEffect(() => {
    anfitriaoRef.current = anfitriao;
    jogadoresRef.current = jogadores;
  }, [anfitriao, jogadores]);
  const cfg = { ...config, ...local };
  const scoring = config.scoringEnabled;

  // posição da música: o anfitrião lê o próprio áudio; o espelho segue a âncora
  const getPos = useCallback(() => (anfitriao ? motor.posicaoOuvida() : canal.posicao()), [motor, anfitriao]);
  const tocandoAgora = anfitriao ? motor.tocando : tocando.isPlaying;

  const publicar = useCallback(() => {
    if (!anfitriaoRef.current) return;
    api
      .acao({
        action: 'ANCHOR',
        pos: Math.round(motor.posicaoOuvida() * 1000) / 1000,
        at: agoraServidor(),
        playing: motor.tocando,
        dur: motor.duracao ? Math.round(motor.duracao * 100) / 100 : undefined,
      })
      .catch(() => {});
  }, [motor]);

  // --- carregar a música (normalmente já veio pronta do lobby) ---
  useEffect(() => {
    if (!anfitriao) return;
    motor.carregar(tocando.instrumentalUrl, tocando.vocalUrl);
  }, [motor, anfitriao, tocando.instrumentalUrl, tocando.vocalUrl]);

  // virou espelho no meio (outra tela assumiu o som): cala este
  useEffect(() => {
    if (anfitriao) return;
    if (motor.tocando) motor.pausar();
    iniciouRef.current = false;
  }, [anfitriao, motor]);

  // saiu do palco: libera a memória do áudio
  useEffect(() => {
    palcosMontados++;
    return () => {
      palcosMontados--;
      setTimeout(() => {
        if (palcosMontados === 0) motor.descarregar();
      }, 60);
    };
  }, [motor]);

  // --- letra e gabarito ---
  const carregarLetra = useCallback(() => {
    return api.letra.obter(tocando.songId).then(l => setLetra(l)).catch(() => {});
  }, [tocando.songId]);

  useEffect(() => {
    let vivo = true;
    const song = tocando.songId;
    carregarLetra().finally(() => vivo && setLetraDe(song));
    api.notas(tocando.songId).then(n => vivo && setNotas(n)).catch(() => {});
    // ajuste de atraso da letra feito em outro aparelho chega na hora
    const off = canal.on('library', () => carregarLetra());
    return () => {
      vivo = false;
      off();
    };
  }, [tocando.songId, carregarLetra]);

  // --- volumes (com a normalização entre músicas) ---
  const ganhoNorm = cfg.normalizarVolume ? ganhoNormalizacao(tocando.lufs) : 1;
  useEffect(() => {
    motor.aplicarVolumes({
      geral: cfg.volumeGeral,
      inst: cfg.instVolume,
      voc: cfg.vocVolume,
      vocAtivo: cfg.vocalsEnabled,
      normalizacao: ganhoNorm,
    });
  }, [motor, cfg.volumeGeral, cfg.instVolume, cfg.vocVolume, cfg.vocalsEnabled, ganhoNorm]);

  // --- começar (ou retomar, se a página recarregou ou esta tela assumiu no meio) ---
  const comecar = useCallback(async () => {
    const ok = await motor.liberar();
    if (!ok) {
      setBloqueado(true);
      return;
    }
    setBloqueado(false);
    const a = canal.ancora ?? tocando.anchor;
    if (a.pos > 1 || a.playing) {
      const pos = a.playing ? a.pos + (agoraServidor() - a.at) / 1000 : a.pos;
      motor.irPara(pos);
      if (a.playing) motor.tocar(pos);
      setEtapa('tocando');
      publicar();
    } else {
      setContagem(3);
      setEtapa('contagem');
    }
  }, [motor, tocando.anchor, publicar]);

  useEffect(() => {
    if (!anfitriao || motor.estado !== 'pronto' || iniciouRef.current || tocando.fase !== 'cantando') return;
    iniciouRef.current = true;
    comecar();
  }, [anfitriao, motor.estado, tocando.fase, comecar]);

  // --- contagem 3, 2, 1, Cantar! ---
  useEffect(() => {
    if (etapa !== 'contagem') return;
    let n = 3;
    const timer = setInterval(() => {
      n -= 1;
      if (n >= 0) {
        setContagem(n);
        return;
      }
      clearInterval(timer);
      if (!anfitriaoRef.current) return;
      motor.tocar(0);
      publicar();
      setTimeout(publicar, 400); // segunda âncora já com o som saindo
      setEtapa('tocando');
    }, 1000);
    return () => clearInterval(timer);
  }, [etapa, motor, publicar]);

  // --- microfones ligados no PC ---
  const mics = useMicsLocais({
    ativo: anfitriao && modo === 'pc' && (etapa === 'contagem' || etapa === 'tocando'),
    jogadores,
    micEnabled: cfg.micEnabled,
    micVolume,
    efeitos: cfg.micEffectsEnabled,
    notas,
    latenciaMs: cfg.latencyPC,
    getPos,
    tocando: () => motor.tocando,
    onQuadro: (id, t, m) => graficoRef.current?.add(id, t, m),
  });

  // --- fim da música (só o anfitrião sabe quando o som acabou) ---
  const micsPcRef = useRef<string[]>([]); // cantores que usaram microfone do PC nesta música
  const terminar = useCallback(() => {
    if (fimRef.current || !anfitriaoRef.current) return;
    fimRef.current = true;
    publicar();
    api.acao({ action: 'END_SONG', filaId: tocando.filaId }).catch(() => {});
    if (scoring) {
      micsPcRef.current = [];
      for (const [id, frames] of mics.trilhas()) {
        if (!frames.length) continue;
        micsPcRef.current.push(id);
        api.enviarTrilha(id, frames).catch(() => {});
      }
    }
    prazoRef.current = Date.now() + 8000;
    setEtapa('calculando');
  }, [publicar, scoring, mics, tocando.filaId]);

  // --- atraso dos microfones do PC se ajusta sozinho (mesma regra do celular), uma vez por música ---
  const ajustouPcRef = useRef(false);
  useEffect(() => {
    if (etapa !== 'podio' || ajustouPcRef.current || !micsPcRef.current.length) return;
    ajustouPcRef.current = true;
    // o cantor do PC que mais acertou é a medida mais confiável
    const medidos = jogadoresRef.current
      .filter(j => micsPcRef.current.includes(j.id) && j.enviou && typeof j.atraso === 'number')
      .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
    const m = medidos[0];
    if (!m) return;
    const d = decidirAjusteAtraso(m.atraso ?? 0, m.pct ?? 0, 'dolloke_atraso_pendente_pc');
    if (d === null) return;
    const novo = aplicarAjuste(cfg.latencyPC, d);
    if (novo !== cfg.latencyPC) api.acao({ action: 'SET_CONFIG', latencyPC: novo }).catch(() => {});
  }, [etapa, cfg.latencyPC]);

  useEffect(() => {
    const m = obterMotor();
    m.onFim = terminar;
    return () => {
      if (m.onFim === terminar) m.onFim = null;
    };
  }, [terminar]);

  // o servidor passou para o resultado (o espelho fica sabendo por aqui)
  const etapaVista: Etapa = tocando.fase === 'resultado' && etapa !== 'podio' ? 'calculando' : etapa;

  // --- comandos vindos de outro aparelho (tocar/pausar, pular para um ponto) ---
  const desejadoRef = useRef(tocando.isPlaying);
  useEffect(() => {
    const quer = tocando.isPlaying;
    if (quer === desejadoRef.current) return;
    desejadoRef.current = quer;
    if (!anfitriao || etapa !== 'tocando' || motor.estado !== 'pronto') return;
    if (quer && !motor.tocando) motor.tocar();
    else if (!quer && motor.tocando) motor.pausar();
    publicar();
  }, [tocando.isPlaying, anfitriao, etapa, motor, publicar]);

  const seekRef = useRef(tocando.seek?.n ?? 0);
  useEffect(() => {
    const s = tocando.seek;
    if (!s || s.n === seekRef.current) return;
    seekRef.current = s.n;
    graficoRef.current?.limpar();
    if (!anfitriao || etapa !== 'tocando') return;
    motor.irPara(s.pos);
    publicar();
    setTimeout(publicar, 400);
  }, [tocando.seek, anfitriao, etapa, motor, publicar]);

  // âncora periódica (celular que entrou agora ou relógio que escorregou)
  useEffect(() => {
    if (!anfitriao || etapa !== 'tocando') return;
    const t = setInterval(() => {
      if (motor.tocando) publicar();
    }, ANCHOR_INTERVAL_MS);
    return () => clearInterval(t);
  }, [anfitriao, etapa, motor, publicar]);

  // --- resultado: espera as trilhas dos celulares (ou 8 s) ---
  const todosEnviaram = jogadores.length > 0 && jogadores.every(j => j.enviou);
  useEffect(() => {
    if (etapaVista !== 'calculando') return;
    if (!prazoRef.current) prazoRef.current = Date.now() + 8000;
    const espera = !scoring ? 0 : todosEnviaram ? 1200 : Math.max(0, prazoRef.current - Date.now());
    const t = setTimeout(() => {
      setPodio(jogadoresRef.current);
      setEtapa('podio');
    }, espera);
    return () => clearTimeout(t);
  }, [etapaVista, todosEnviaram, scoring]);

  useEffect(() => {
    if (etapa !== 'podio') return;
    const base = scoring ? Math.max(POST_SONG_DELAY_MS, 1500 + 2500 * jogadores.length + 7000) : 6000;
    // o espelho só fecha se o anfitrião sumiu (o servidor ignora FINISH de outra música)
    const espera = anfitriaoRef.current ? base : base + 6000;
    const t = setTimeout(() => api.acao({ action: 'FINISH', completed: true, filaId: tocando.filaId }).catch(() => {}), espera);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa]);

  // --- controles locais (no espelho viram pedidos ao anfitrião) ---
  const alternar = useCallback(() => {
    if (!anfitriao) {
      api.acao({ action: 'TOGGLE_PLAY' }).catch(() => {});
      return;
    }
    if (etapa !== 'tocando') return;
    motor.liberar();
    if (motor.tocando) motor.pausar();
    else motor.tocar();
    publicar();
  }, [anfitriao, etapa, motor, publicar]);

  const irPara = useCallback(
    (p: number) => {
      graficoRef.current?.limpar();
      if (!anfitriao) {
        api.acao({ action: 'SEEK', pos: p }).catch(() => {});
        return;
      }
      motor.irPara(p);
      publicar();
      setTimeout(publicar, 400);
    },
    [anfitriao, motor, publicar],
  );

  const salvarCfg = (patch: Partial<AppConfig>) => {
    setLocal(l => ({ ...l, ...patch }));
    api.acao({ action: 'SET_CONFIG', ...patch }).finally(() =>
      setTimeout(
        () =>
          setLocal(l => {
            const n = { ...l };
            for (const k of Object.keys(patch)) delete (n as Record<string, unknown>)[k];
            return n;
          }),
        800,
      ),
    );
  };

  const ajustarLetra = async (delta: number) => {
    const novo = Math.round(((letra?.offset || 0) + delta) * 100) / 100;
    setLetra(l => (l ? { ...l, offset: novo } : l));
    const r = await api.letra.atraso(tocando.songId, novo).catch(() => null);
    if (r?.letra) setLetra(r.letra);
  };

  // atalhos: M = microfone, espaço = tocar/pausar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        salvarCfg({ micEnabled: !cfg.micEnabled });
      } else if (e.key === ' ' && !isTV) {
        e.preventDefault();
        alternar();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ==========================================
  // TELAS DE FIM
  // ==========================================
  if (etapaVista === 'calculando' || etapaVista === 'podio') {
    if (!scoring) {
      return (
        <div className="h-full w-full relative flex flex-col items-center justify-center text-center fade-scale p-8 overflow-hidden">
          <FundoCapa capaUrl={tocando.capaUrl} />
          <div className="relative z-10">
            <h1 className="font-display text-4xl md:text-6xl font-extrabold text-white mb-4 drop-shadow-[0_4px_0_rgba(40,8,80,0.5)]">Show concluído!</h1>
            <p className="text-white/80 text-base md:text-xl font-semibold animate-pulse">Obrigado por cantar! Voltando em instantes...</p>
          </div>
          <ProximaMusica fila={fila} atraso={0.8} />
        </div>
      );
    }
    if (etapaVista === 'calculando') {
      return (
        <div className="h-full w-full flex flex-col items-center justify-center text-center relative overflow-hidden">
          <FundoCapa capaUrl={tocando.capaUrl} />
          <div className="relative z-10 flex flex-col items-center gap-6">
            <div className="w-20 h-20 border-[6px] border-white/25 border-t-emerald-500 rounded-full animate-spin" />
            <h1 className={`font-display font-extrabold text-white ${isTV ? 'text-4xl md:text-6xl' : 'text-3xl md:text-5xl'}`}>Somando os pontos...</h1>
            {jogadores.length > 0 && (
              <p className="bg-white/15 rounded-full px-5 py-2 text-white text-base md:text-lg font-semibold">
                {jogadores.filter(j => j.enviou).length} de {jogadores.length} cantores enviaram
              </p>
            )}
          </div>
        </div>
      );
    }
    const lista = jogadores.length ? jogadores : podio ?? [];
    return (
      <div className="h-full w-full flex items-center justify-center relative overflow-hidden">
        <FundoCapa capaUrl={tocando.capaUrl} />
        <div className="relative z-10 w-full h-full flex items-center justify-center">
          <Podium jogadores={lista} isTV={isTV} leaderboard={tocando.recordes} fila={fila} />
        </div>
        <ProximaMusica fila={fila} atraso={4} />
      </div>
    );
  }

  // ==========================================
  // PALCO
  // ==========================================
  const carregando = anfitriao && motor.estado !== 'pronto';
  const duracao = (anfitriao && motor.duracao) || tocando.duracao || 0;
  const mostrarGrafico = cfg.graficoAoVivo && scoring && notas.length > 0;

  return (
    <div className="h-full w-full relative overflow-hidden text-white">
      <FundoCapa capaUrl={tocando.capaUrl} />

      {carregando && (
        <div className="absolute inset-0 bg-zinc-950/85 z-[998] flex flex-col items-center justify-center gap-5">
          <div className="w-16 h-16 border-[6px] border-white/20 border-t-emerald-500 rounded-full animate-spin" />
          <p className="font-display text-white font-extrabold text-xl md:text-3xl">
            {motor.estado === 'erro' ? 'Não foi possível carregar a música' : 'Preparando a música'}
          </p>
          {motor.estado !== 'erro' && (
            <div className="w-72 h-3 bg-white/15 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full transition-[width] duration-300" style={{ width: `${Math.round(motor.progresso * 100)}%` }} />
            </div>
          )}
        </div>
      )}

      {bloqueado && !carregando && anfitriao && (
        <div className="absolute inset-0 bg-zinc-950/85 z-[999] flex flex-col items-center justify-center gap-6">
          <p className="text-white font-semibold text-lg md:text-2xl">O navegador precisa de um toque para liberar o som.</p>
          <button
            autoFocus
            onClick={() => comecar()}
            className="bg-emerald-500 text-zinc-950 px-12 py-5 rounded-full font-display font-extrabold text-2xl shadow-[0_8px_0_rgba(0,0,0,0.25)] hover:scale-105 active:translate-y-1 transition-transform cursor-pointer"
          >
            Ativar o som
          </button>
        </div>
      )}

      {etapa === 'contagem' && (
        <div className="absolute inset-0 bg-zinc-950/70 z-[997] flex flex-col items-center justify-center">
          <span className="font-semibold text-emerald-500 uppercase tracking-[0.4em] text-sm md:text-lg mb-6 animate-pulse">Prepare-se</span>
          <div className="w-[min(40vw,320px)] aspect-square rounded-full bg-white/15 flex items-center justify-center">
            <span
              key={contagem}
              className={`font-display font-extrabold countdown-step flex items-center justify-center ${
                contagem > 0 ? 'text-[min(20vw,170px)] text-white' : 'text-[min(8vw,64px)] text-emerald-500'
              }`}
            >
              {contagem > 0 ? contagem : 'Cantar!'}
            </span>
          </div>
        </div>
      )}

      {!anfitriao && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 bg-zinc-950/80 rounded-full pl-5 pr-1.5 py-1.5 shadow-xl">
          <span className="text-xs md:text-sm font-semibold text-white/80">Som saindo {config.hostType === 'tv' ? 'na TV' : 'no PC'}</span>
          <button
            onClick={() => api.acao({ action: 'SET_HOST_TYPE', type: modo })}
            className="text-xs md:text-sm font-semibold bg-emerald-500 text-zinc-950 px-4 py-1.5 rounded-full hover:scale-105 transition-transform cursor-pointer"
            title="Passa o som para esta tela"
          >
            Tocar aqui
          </button>
        </div>
      )}

      <div className="relative z-10 h-full w-full flex flex-col px-[4vw] pt-[3vh] pb-[2.5vh]">
        {/* topo: música + a seguir */}
        <div className="flex items-start justify-between gap-6 shrink-0">
          <div ref={cabecalhoRef} className="relative z-20 min-w-0 origin-center transition-transform duration-[900ms] ease-[cubic-bezier(0.65,0,0.35,1)] will-change-transform">
            <CabecalhoMusica titulo={tocando.titulo} artista={tocando.artista} capaUrl={tocando.capaUrl} vinil girando={tocandoAgora} surpresa={tocando.surpresa} />
          </div>
          <FilaCard fila={fila} className="hidden md:block shrink-0" />
        </div>

        {/* meio: cantores + gráfico (sem gráfico, a letra fica aqui, no centro da tela) */}
        <div className="flex-1 min-h-0 flex items-center gap-[2vw] py-[2vh]">
          <div className={`shrink-0 hidden md:block ${mostrarGrafico ? 'w-[clamp(150px,18vw,340px)]' : 'w-[clamp(120px,12vw,240px)]'}`}>
            <Cantores jogadores={jogadores} />
          </div>
          <div className="flex-1 min-w-0 h-full flex items-center justify-center">
            {!mostrarGrafico && (
              <LetraAoVivo letra={letra} getPos={getPos} tocando={tocandoAgora} isTV={isTV} duracao={duracao} carregando={letraCarregando} onIntro={setIntroAtiva} esconderPrevia={tocando.surpresa === 'oculta'} />
            )}
            {mostrarGrafico && (
              <div className="w-full h-[min(26vh,260px)]">
                <GraficoAfinacaoView
                  notas={notas}
                  jogadores={jogadores.map(j => ({ id: j.id, cor: j.cor }))}
                  getPos={getPos}
                  tocando={tocandoAgora}
                  leve={isTV}
                  tolerancia={TOLERANCIA_SEMITONS[cfg.dificuldade] ?? 1}
                  ouvirServidor
                  onGrafico={g => {
                    graficoRef.current = g;
                  }}
                />
              </div>
            )}
          </div>
          <div className={`shrink-0 hidden md:block ${mostrarGrafico ? 'w-[clamp(150px,18vw,340px)]' : 'w-[clamp(120px,12vw,240px)]'}`} />
        </div>

        {/* letra embaixo, quando o gráfico ocupa o meio */}
        {mostrarGrafico && (
          <div className="shrink-0 flex justify-center">
            <LetraAoVivo letra={letra} getPos={getPos} tocando={tocandoAgora} isTV={isTV} duracao={duracao} carregando={letraCarregando} onIntro={setIntroAtiva} />
          </div>
        )}

        {/* tempo / controles */}
        <div className="shrink-0 mt-[2vh]">
          {isTV ? (
            <BarraTempo getPos={getPos} duracao={duracao} />
          ) : (
            <div className="flex flex-wrap items-center gap-3 w-full bg-zinc-950/55 backdrop-blur-sm rounded-[1.6rem] p-2.5">
              <button
                onClick={alternar}
                className="w-11 h-11 bg-emerald-500 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shrink-0 cursor-pointer"
                title="Tocar / pausar (espaço)"
              >
                {tocandoAgora ? (
                  <svg className="w-5 h-5 text-zinc-950" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
                ) : (
                  <svg className="w-5 h-5 text-zinc-950 ml-0.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                )}
              </button>

              <BarraTempo getPos={getPos} duracao={duracao} onSeek={irPara} />

              <div className="flex items-center gap-2 flex-wrap">
                <Controle titulo="Geral">
                  <input type="range" min="0" max="1" step="0.01" value={cfg.volumeGeral}
                    onChange={e => setLocal(l => ({ ...l, volumeGeral: parseFloat(e.target.value) }))}
                    onPointerUp={e => salvarCfg({ volumeGeral: parseFloat((e.target as HTMLInputElement).value) })}
                    onKeyUp={e => salvarCfg({ volumeGeral: parseFloat((e.target as HTMLInputElement).value) })}
                    className="w-16 md:w-20 h-1 accent-emerald-500 cursor-pointer" />
                  <span className="text-xs font-mono font-bold text-white/80 w-9">{Math.round(cfg.volumeGeral * 100)}%</span>
                </Controle>

                <Controle titulo="Guia" ativo={cfg.vocalsEnabled} cor="indigo" onAlternar={() => salvarCfg({ vocalsEnabled: !cfg.vocalsEnabled })}>
                  <input type="range" min="0" max="1" step="0.01" value={cfg.vocVolume} disabled={!cfg.vocalsEnabled}
                    onChange={e => setLocal(l => ({ ...l, vocVolume: parseFloat(e.target.value) }))}
                    onPointerUp={e => salvarCfg({ vocVolume: parseFloat((e.target as HTMLInputElement).value) })}
                    onKeyUp={e => salvarCfg({ vocVolume: parseFloat((e.target as HTMLInputElement).value) })}
                    className={`w-14 md:w-16 h-1 ${cfg.vocalsEnabled ? 'accent-indigo-400 cursor-pointer' : 'opacity-30 pointer-events-none'}`} />
                </Controle>

                {anfitriao && modo === 'pc' && (
                  <Controle titulo="Mic" ativo={cfg.micEnabled} cor="amber" onAlternar={() => salvarCfg({ micEnabled: !cfg.micEnabled })} dica="Microfones do PC na caixa (tecla M)">
                    <input type="range" min="0" max="3" step="0.01" value={micVolume} disabled={!cfg.micEnabled}
                      onChange={e => setMicVolume(parseFloat(e.target.value))}
                      className={`w-14 md:w-16 h-1 ${cfg.micEnabled ? 'accent-amber-500 cursor-pointer' : 'opacity-30 pointer-events-none'}`} />
                  </Controle>
                )}

                {anfitriao && modo === 'pc' && (
                  <Controle titulo="Efeitos" ativo={cfg.micEffectsEnabled} cor="emerald" onAlternar={() => salvarCfg({ micEffectsEnabled: !cfg.micEffectsEnabled })} />
                )}

                {letra && letra.linhas.length > 0 && (
                  <Controle titulo="Letra" dica="Letra adiantada/atrasada? Ajuste aqui (fica salvo na música)">
                    <button onClick={() => ajustarLetra(-0.1)} className="text-white/80 hover:text-white text-sm font-bold px-1 cursor-pointer" title="Letra 0,1 s mais cedo">−</button>
                    <span className="text-xs font-mono font-bold text-white/80 w-11 text-center">{(letra.offset || 0) >= 0 ? '+' : ''}{(letra.offset || 0).toFixed(1)}s</span>
                    <button onClick={() => ajustarLetra(0.1)} className="text-white/80 hover:text-white text-sm font-bold px-1 cursor-pointer" title="Letra 0,1 s mais tarde">+</button>
                  </Controle>
                )}

                <button
                  onClick={() => api.acao({ action: 'FINISH', completed: false, filaId: tocando.filaId })}
                  className="h-10 px-4 rounded-full bg-red-500/90 hover:bg-red-500 text-white text-xs font-semibold uppercase tracking-wider cursor-pointer active:scale-95 transition"
                  title="Encerra a música atual"
                >
                  Encerrar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------
// Peças pequenas
// ------------------------------------------

const CORES: Record<string, string> = {
  indigo: 'bg-indigo-500/25 text-indigo-300',
  amber: 'bg-amber-500/25 text-amber-300',
  emerald: 'bg-emerald-500/20 text-emerald-300',
};

function Controle({
  titulo,
  ativo,
  cor = 'emerald',
  onAlternar,
  dica,
  children,
}: {
  titulo: string;
  ativo?: boolean;
  cor?: string;
  onAlternar?: () => void;
  dica?: string;
  children?: React.ReactNode;
}) {
  return (
    <div title={dica} className={`flex items-center gap-2 px-3.5 rounded-full h-10 ${onAlternar && ativo ? CORES[cor] : 'bg-white/10 text-white/70'}`}>
      {onAlternar ? (
        <button onClick={onAlternar} className="text-xs font-semibold uppercase tracking-wider cursor-pointer flex items-center gap-1.5">
          <span className={`w-3.5 h-3.5 rounded-full border-2 ${ativo ? 'bg-current border-current' : 'border-white/40'}`} />
          {titulo}
        </button>
      ) : (
        <span className="text-xs font-semibold uppercase tracking-wider">{titulo}</span>
      )}
      {children}
    </div>
  );
}

/** Tempo da música, atualizado direto no elemento (sem re-render) */
function BarraTempo({ getPos, duracao, onSeek }: { getPos: () => number; duracao: number; onSeek?: (p: number) => void }) {
  const barra = useRef<HTMLDivElement>(null);
  const atual = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const arrastando = useRef(false);

  useEffect(() => {
    const atualizar = () => {
      if (arrastando.current) return;
      const p = Math.min(getPos(), duracao || Infinity);
      if (barra.current) barra.current.style.transform = `scaleX(${duracao ? Math.min(1, p / duracao) : 0})`;
      if (atual.current) atual.current.textContent = formatTime(p);
      if (input.current) input.current.value = String(p);
    };
    atualizar();
    const t = setInterval(atualizar, 250);
    return () => clearInterval(t);
  }, [getPos, duracao]);

  return (
    <div className="flex-1 flex items-center gap-3 min-w-[150px] font-semibold text-white text-[clamp(0.8rem,1vw,1.2rem)]">
      <span ref={atual} className="shrink-0 tabular-nums w-12">0:00</span>
      <div className="flex-1 relative flex items-center h-4">
        {onSeek && (
          <input
            ref={input}
            type="range"
            min="0"
            max={duracao || 100}
            step="0.1"
            defaultValue={0}
            onPointerDown={() => {
              arrastando.current = true;
            }}
            onChange={e => {
              const v = parseFloat(e.target.value);
              if (barra.current) barra.current.style.transform = `scaleX(${duracao ? v / duracao : 0})`;
              if (atual.current) atual.current.textContent = formatTime(v);
            }}
            onPointerUp={e => {
              arrastando.current = false;
              onSeek(parseFloat((e.target as HTMLInputElement).value));
            }}
            className="absolute w-full h-full opacity-0 z-10 cursor-pointer"
          />
        )}
        <div className="w-full bg-white/25 h-[clamp(8px,0.75vw,14px)] rounded-full overflow-hidden">
          <div ref={barra} className="h-full w-full bg-emerald-500 rounded-full origin-left" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
      <span className="shrink-0 tabular-nums w-12 text-right">{formatTime(duracao)}</span>
    </div>
  );
}
