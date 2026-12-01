"use client";
import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { AppConfig, FilaItem, Jogador, LetraData, NotaAlvo, Tocando } from '@/lib/shared/types';
import { obterMotor, type MotorAudio } from '@/lib/client/motorAudio';
import { api } from '@/lib/client/api';
import { canal } from '@/lib/client/live';
import { agoraServidor } from '@/lib/client/relogio';
import type { GraficoAfinacao } from '@/lib/client/grafico';
import { ANCHOR_INTERVAL_MS, POST_SONG_DELAY_MS, ganhoNormalizacao } from '@/lib/shared/constants';
import { TOLERANCIA_SEMITONS } from '@/lib/shared/scoring';
import { formatTime } from '@/lib/shared/lyrics';
import LetraAoVivo from './LetraAoVivo';
import GraficoAfinacaoView from './GraficoAfinacao';
import LeftSidebar from './LeftSidebar';
import RightSidebar from './RightSidebar';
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
  const [motor] = useState(() => obterMotor());
  const [, forcar] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    motor.onEstado = forcar;
    return () => {
      if (motor.onEstado === forcar) motor.onEstado = null;
    };
  }, [motor]);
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
  const [letraCarregando, setLetraCarregando] = useState(true);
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
  anfitriaoRef.current = anfitriao;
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
    setLetraCarregando(true);
    carregarLetra().finally(() => vivo && setLetraCarregando(false));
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
    setContagem(n);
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
  const terminar = useCallback(() => {
    if (fimRef.current || !anfitriaoRef.current) return;
    fimRef.current = true;
    publicar();
    api.acao({ action: 'END_SONG', filaId: tocando.filaId }).catch(() => {});
    if (scoring) {
      for (const [id, frames] of mics.trilhas()) if (frames.length) api.enviarTrilha(id, frames).catch(() => {});
    }
    prazoRef.current = Date.now() + 8000;
    setEtapa('calculando');
  }, [publicar, scoring, mics, tocando.filaId]);

  useEffect(() => {
    motor.onFim = terminar;
    return () => {
      if (motor.onFim === terminar) motor.onFim = null;
    };
  }, [motor, terminar]);

  // o servidor passou para o resultado (o espelho fica sabendo por aqui)
  useEffect(() => {
    if (tocando.fase !== 'resultado') return;
    if (etapa === 'calculando' || etapa === 'podio') return;
    if (!prazoRef.current) prazoRef.current = Date.now() + 8000;
    setEtapa('calculando');
  }, [tocando.fase, etapa]);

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
    if (etapa !== 'calculando') return;
    if (!prazoRef.current) prazoRef.current = Date.now() + 8000;
    const espera = !scoring ? 0 : todosEnviaram ? 1200 : Math.max(0, prazoRef.current - Date.now());
    const t = setTimeout(() => setEtapa('podio'), espera);
    return () => clearTimeout(t);
  }, [etapa, todosEnviaram, scoring]);

  useEffect(() => {
    if (etapa !== 'podio') return;
    setPodio(jogadores);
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
  if (etapa === 'calculando' || etapa === 'podio') {
    if (!scoring) {
      return (
        <div className="h-full w-full bg-black flex flex-col items-center justify-center font-sans text-center fade-scale p-8">
          <h1 className="text-3xl md:text-5xl font-black text-white mb-4">Show Concluído!</h1>
          <p className="text-zinc-400 text-sm md:text-base font-bold uppercase tracking-widest animate-pulse">
            Obrigado por cantar! Voltando em instantes...
          </p>
        </div>
      );
    }
    if (etapa === 'calculando') {
      return (
        <div className="h-full w-full bg-black flex flex-col items-center justify-center font-sans text-center relative overflow-hidden">
          <div className="relative z-10 flex flex-col items-center gap-6">
            <div className="w-16 h-16 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
            <h1 className={`font-black text-white uppercase tracking-[0.2em] ${isTV ? 'text-2xl md:text-4xl' : 'text-xl md:text-3xl'}`}>
              Calculando Pontuações
            </h1>
            {jogadores.length > 0 && (
              <p className="text-zinc-500 text-xs md:text-sm font-bold uppercase tracking-widest">
                {jogadores.filter(j => j.enviou).length} de {jogadores.length} cantores enviaram
              </p>
            )}
          </div>
        </div>
      );
    }
    const lista = jogadores.length ? jogadores : podio ?? [];
    return (
      <div className="h-full w-full bg-black flex items-center justify-center font-sans">
        <Podium jogadores={lista} isTV={isTV} leaderboard={tocando.recordes} fila={fila} />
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
    <div className="h-full w-full bg-black flex gap-4 p-4 overflow-hidden font-sans relative">
      {carregando && (
        <div className="absolute inset-0 bg-black/90 z-[998] flex flex-col items-center justify-center gap-4">
          <div className="w-14 h-14 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
          <p className="text-white font-black uppercase tracking-widest text-sm md:text-base">
            {motor.estado === 'erro' ? 'Não foi possível carregar a música' : 'Preparando a música'}
          </p>
          {motor.estado !== 'erro' && (
            <div className="w-64 h-2 bg-zinc-800 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full transition-[width] duration-300" style={{ width: `${Math.round(motor.progresso * 100)}%` }} />
            </div>
          )}
        </div>
      )}

      {bloqueado && !carregando && anfitriao && (
        <div className="absolute inset-0 bg-black/90 z-[999] flex flex-col items-center justify-center gap-5">
          <p className="text-zinc-300 font-bold text-base md:text-lg">O navegador precisa de um toque para liberar o som.</p>
          <button
            autoFocus
            onClick={() => comecar()}
            className="bg-emerald-500 text-black px-10 py-5 rounded-full font-black text-xl hover:scale-105 transition-transform cursor-pointer"
          >
            ATIVAR O SOM
          </button>
        </div>
      )}

      {etapa === 'contagem' && (
        <div className="absolute inset-0 bg-black/85 z-[997] flex flex-col items-center justify-center">
          <div className="text-center flex flex-col items-center gap-4">
            <span className="text-[10px] md:text-xs font-black text-emerald-500 uppercase tracking-[0.4em] animate-pulse">Prepare-se</span>
            <div className="w-40 h-40 rounded-full border border-zinc-800/80 bg-zinc-900/40 flex items-center justify-center">
              <span
                key={contagem}
                className={`font-black text-white font-mono countdown-step flex items-center justify-center ${
                  contagem > 0 ? 'text-7xl' : 'text-2xl md:text-3xl text-emerald-400 uppercase tracking-widest'
                }`}
              >
                {contagem > 0 ? contagem : 'Cantar!'}
              </span>
            </div>
          </div>
        </div>
      )}

      {!anfitriao && (
        <div className="absolute top-6 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 bg-zinc-900/95 border border-zinc-700 rounded-full pl-4 pr-1.5 py-1.5 shadow-xl">
          <span className="text-[10px] md:text-xs font-black uppercase tracking-widest text-zinc-400">
            Som saindo {config.hostType === 'tv' ? 'na TV' : 'no PC'}
          </span>
          <button
            onClick={() => api.acao({ action: 'SET_HOST_TYPE', type: modo })}
            className="text-[10px] md:text-xs font-black uppercase tracking-wider bg-emerald-500 text-black px-3 py-1.5 rounded-full hover:scale-105 transition-transform cursor-pointer"
            title="Passa o som para esta tela"
          >
            Tocar aqui
          </button>
        </div>
      )}

      <LeftSidebar
        jogadores={jogadores}
        modo={modo}
        onEncerrar={() => api.acao({ action: 'FINISH', completed: false, filaId: tocando.filaId })}
        isTV={isTV}
      />

      <div className="flex-1 flex flex-col gap-4 min-w-0 h-full">
        <div className={`flex-1 min-h-0 bg-zinc-950 border border-zinc-800 rounded-3xl flex flex-col relative overflow-hidden justify-center items-center ${isTV ? 'p-4' : 'p-6 md:p-8'}`}>
          <div
            className="flex-1 relative z-10 flex flex-col items-center justify-center w-full overflow-hidden"
            style={{
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
              maskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
            }}
          >
            <LetraAoVivo
              letra={letra}
              getPos={getPos}
              tocando={tocandoAgora}
              isTV={isTV}
              duracao={duracao}
              carregando={letraCarregando}
            />
          </div>
        </div>

        {mostrarGrafico && (
          <div className={`shrink-0 rounded-3xl overflow-hidden border border-zinc-800 bg-[#0b0b0e] ${isTV ? 'h-[17vh]' : 'h-36 md:h-40'}`}>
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

        <div className="bg-zinc-900/95 border border-zinc-800 rounded-3xl flex shrink-0 p-4 md:p-5 items-center justify-between gap-4">
          {isTV ? (
            <BarraTempo getPos={getPos} duracao={duracao} />
          ) : (
            <div className="flex flex-wrap items-center gap-3 w-full justify-between">
              <button
                onClick={alternar}
                className="w-10 h-10 bg-white rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shrink-0 cursor-pointer"
                title="Tocar / pausar (espaço)"
              >
                {tocandoAgora ? (
                  <svg className="w-4 h-4 text-black" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
                ) : (
                  <svg className="w-4 h-4 text-black ml-0.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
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
                  <span className="text-[10px] font-mono font-bold text-zinc-300 w-8">{Math.round(cfg.volumeGeral * 100)}%</span>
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
                    <button onClick={() => ajustarLetra(-0.1)} className="text-zinc-300 hover:text-white text-xs font-black px-1 cursor-pointer" title="Letra 0,1 s mais cedo">−</button>
                    <span className="text-[10px] font-mono font-bold text-zinc-300 w-10 text-center">{(letra.offset || 0) >= 0 ? '+' : ''}{(letra.offset || 0).toFixed(1)}s</span>
                    <button onClick={() => ajustarLetra(0.1)} className="text-zinc-300 hover:text-white text-xs font-black px-1 cursor-pointer" title="Letra 0,1 s mais tarde">+</button>
                  </Controle>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <RightSidebar fila={fila} tocando={tocando} isPlaying={tocandoAgora} isTV={isTV} />
    </div>
  );
}

// ------------------------------------------
// Peças pequenas
// ------------------------------------------

const CORES: Record<string, string> = {
  indigo: 'bg-indigo-950/30 border-indigo-900/50 text-indigo-300',
  amber: 'bg-amber-950/30 border-amber-900/50 text-amber-300',
  emerald: 'bg-emerald-950/30 border-emerald-900/50 text-emerald-300',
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
    <div
      title={dica}
      className={`flex items-center gap-2 px-3 py-2 rounded-xl border h-9 ${onAlternar && ativo ? CORES[cor] : 'bg-zinc-950 border-zinc-800 text-zinc-500'}`}
    >
      {onAlternar ? (
        <button onClick={onAlternar} className="text-[10px] font-black uppercase tracking-wider cursor-pointer flex items-center gap-1.5">
          <span className={`w-3 h-3 rounded-[4px] border ${ativo ? 'bg-current border-current' : 'border-zinc-600'}`} />
          {titulo}
        </button>
      ) : (
        <span className="text-[10px] font-black uppercase tracking-wider">{titulo}</span>
      )}
      {children}
    </div>
  );
}

/** Tempo da música, atualizado direto no elemento (sem re-render) */
function BarraTempo({ getPos, duracao, onSeek }: { getPos: () => number; duracao: number; onSeek?: (p: number) => void }) {
  const barra = useRef<HTMLDivElement>(null);
  const texto = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const arrastando = useRef(false);

  useEffect(() => {
    const atualizar = () => {
      if (arrastando.current) return;
      const p = Math.min(getPos(), duracao || Infinity);
      if (barra.current) barra.current.style.transform = `scaleX(${duracao ? Math.min(1, p / duracao) : 0})`;
      if (texto.current) texto.current.textContent = `${formatTime(p)} / ${formatTime(duracao)}`;
      if (input.current) input.current.value = String(p);
    };
    atualizar();
    const t = setInterval(atualizar, 250);
    return () => clearInterval(t);
  }, [getPos, duracao]);

  return (
    <div className="flex-1 flex items-center gap-3 min-w-[150px] bg-zinc-950 px-3 py-2 rounded-xl border border-zinc-800 h-9">
      <span ref={texto} className="text-[10px] md:text-xs font-mono font-bold text-zinc-400 shrink-0">0:00 / 0:00</span>
      <div className="flex-1 relative flex items-center h-3">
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
              if (texto.current) texto.current.textContent = `${formatTime(v)} / ${formatTime(duracao)}`;
            }}
            onPointerUp={e => {
              arrastando.current = false;
              onSeek(parseFloat((e.target as HTMLInputElement).value));
            }}
            className="absolute w-full h-full opacity-0 z-10 cursor-pointer"
          />
        )}
        <div className="w-full bg-zinc-800 h-1 rounded-full overflow-hidden">
          <div ref={barra} className="h-full w-full bg-emerald-500 rounded-full origin-left" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}
