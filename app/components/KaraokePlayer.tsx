"use client";
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  autoCorrelate,
  checkPitchMatch,
  parseLRC,
  formatTime,
  createReverbImpulseResponse,
  analisarEstiloVoz,
  createMicEffectsChain,
  applyVoiceEffectsConfig,
} from '../utils/audio';
import type { Jogador, NotaGabarito, LrcLine, FilaItem, AppConfig, MicEffectNodes, LivePitchTimelineBuffer } from '../types';
import {
  TOLERANCIA_DIFICULDADE,
  SCORE_SEND_INTERVAL_MS,
  VISUAL_UPDATE_INTERVAL_MS,
  POST_SONG_DELAY_MS,
  MAX_AUDIO_DRIFT_S,
  SERVER_SYNC_INTERVAL_S,
  COMBO_RESET_DELAY_MS,
} from '../constants';
import { api } from '../utils/api';
import PitchVisualizer from './PitchVisualizer';
import LeftSidebar from './LeftSidebar';
import { Mic } from 'lucide-react';
import RightSidebar from './RightSidebar';
import Podium from './Podium';

// ==========================================
// KARAOKE PLAYER — REFATORADO
// ==========================================

interface KaraokePlayerProps {
  lrcText: string;
  instrumentalUrl: string;
  vocalsUrl: string;
  thumbnailUrl?: string;
  onFinish: () => void;
  jogadores: Jogador[];
  modo: string;
  tocando: FilaItem;
  config?: AppConfig;
  livePitchesRef: React.RefObject<Record<string, number>>;
  livePitchEventsRef?: React.RefObject<Record<string, LivePitchTimelineBuffer>>;
  fila: FilaItem[];
}

export default function KaraokePlayer({
  lrcText,
  instrumentalUrl,
  vocalsUrl,
  thumbnailUrl,
  onFinish,
  jogadores = [],
  modo = 'pc',
  tocando,
  config,
  livePitchesRef,
  livePitchEventsRef,
  fila = [],
}: KaraokePlayerProps) {
  const [lyrics, setLyrics] = useState<LrcLine[]>([]);
  const [currentLineIndex, setCurrentLineIndex] = useState(-1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFinished, setIsFinished] = useState(false);

  const [masterVolume, setMasterVolume] = useState(1.0);
  const [instVolume, setInstVolume] = useState(1.0);
  const [vocVolume, setVocVolume] = useState(0.5);
  const [vocalsEnabled, setVocalsEnabled] = useState(false);
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);
  const [micVolume, setMicVolume] = useState(1.0);
  const [micEffectsEnabled, setMicEffectsEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [isCounting, setIsCounting] = useState(true);

  const instRef = useRef<HTMLAudioElement>(null);
  const vocRef = useRef<HTMLAudioElement>(null);
  const lastSyncRef = useRef<number>(0);
  const plainLyricsContainerRef = useRef<HTMLDivElement>(null);

  // Flag para distinguir play/pause remoto (SSE) vs local (usuário clicou).
  // Quando true, os handlers onPlay/onPause NÃO sincronizam de volta com o servidor,
  // quebrando o loop de feedback: SSE→play→sync→SSE→play→...
  const isRemoteActionRef = useRef(false);

  const [visualScores, setVisualScores] = useState<Record<string, number>>({});
  const [maxScore, setMaxScore] = useState(0);
  const [comboCounters, setComboCounters] = useState<Record<string, { count: number; key: number }>>({});
  const comboTimersRef = useRef<Record<string, NodeJS.Timeout>>({});

  const jogadoresRef = useRef<Jogador[]>(jogadores);
  const notasGabaritoRef = useRef<NotaGabarito[]>([]);

  const audioContextRef = useRef<AudioContext | null>(null);
  const analysersRef = useRef<Map<string, AnalyserNode>>(new Map());
  const micGainsRef = useRef<Map<string, GainNode>>(new Map());
  const streamsRef = useRef<MediaStream[]>([]);
  const gameLoopRef = useRef<number>(0);
  const pontosPendentesRef = useRef<Record<string, number>>({});
  const notasAlcancadasRef = useRef<Record<string, Set<number>>>({});
  const micEffectsRef = useRef<Map<string, MicEffectNodes>>(new Map());
  const floatArraysRef = useRef<Record<string, any>>({});

  const isTV = modo === 'tv';

  // Cores persistentes para os cantores (deve bater com o visualizador)
  const PALETA_CORES = [
    '#ff6b00', // Laranja Elétrico
    '#ff007f', // Magenta Neon
    '#39ff14', // Verde Limão
    '#00f0ff', // Ciano Glacial
    '#ffb800', // Amarelo Ouro
    '#b026ff', // Roxo Neon
  ];

  const getPlayerColor = (playerId: string, index: number) => {
    const player = jogadores.find(p => p.id === playerId);
    if (player?.color) return player.color;
    return PALETA_CORES[index % PALETA_CORES.length];
  };

  // --- Carregar letra e gabarito ---
  useEffect(() => {
    if (lrcText) setLyrics(parseLRC(lrcText));
    const match = instrumentalUrl.match(/folder=([^&]+)/);
    if (match) {
      api.notas.get(match[1])
        .then(data => { notasGabaritoRef.current = data; setMaxScore(data.length); })
        .catch(() => console.log('Música sem gabarito.'));
    }
  }, [lrcText, instrumentalUrl]);

  // --- Sincronizar referência de jogadores ---
  useEffect(() => {
    jogadoresRef.current = jogadores;
    jogadores.forEach(j => {
      if (!pontosPendentesRef.current[j.id]) pontosPendentesRef.current[j.id] = 0;
      if (!notasAlcancadasRef.current[j.id]) notasAlcancadasRef.current[j.id] = new Set();
    });
  }, [jogadores]);

  // --- Atualização visual dos scores ---
  useEffect(() => {
    const updateVisuals = () => {
      const scores: Record<string, number> = {};
      jogadoresRef.current.forEach(j => { scores[j.id] = j.score; });
      setVisualScores(scores);
    };
    updateVisuals();
    const interval = setInterval(updateVisuals, VISUAL_UPDATE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  // --- Timer de fim de música ---
  useEffect(() => {
    if (isFinished) {
      const timer = setTimeout(onFinish, POST_SONG_DELAY_MS);
      return () => clearTimeout(timer);
    }
  }, [isFinished, onFinish]);

  useEffect(() => {
    if (!livePitchEventsRef?.current) return;

    const interval = setInterval(() => {
      if (!instRef.current || tocando?.isPlaying === false) return;

      const current = instRef.current.currentTime;
      const lowerBound = current - 0.35;
      const upperBound = current + 0.04;
      const eventsByPlayer = livePitchEventsRef.current;

      for (const playerId of Object.keys(eventsByPlayer)) {
        const buffer = eventsByPlayer[playerId];
        if (!buffer || buffer.head >= buffer.events.length) continue;

        const events = buffer.events;
        while (buffer.head < events.length && events[buffer.head].time < lowerBound) {
          buffer.head += 1;
        }

        if (buffer.head > 32 && buffer.head > (events.length >> 1)) {
          buffer.events = events.slice(buffer.head);
          buffer.head = 0;
        }

        let selectedPitch: number | undefined;
        let selectedDistance = Number.POSITIVE_INFINITY;
        for (let i = buffer.head; i < buffer.events.length; i++) {
          const event = buffer.events[i];
          if (event.time > upperBound) break;
          const distance = Math.abs(event.time - current);
          if (distance <= selectedDistance) {
            selectedDistance = distance;
            selectedPitch = event.pitch;
          }
        }

        if (selectedPitch !== undefined) {
          const prev = livePitchesRef.current[playerId];
          if (typeof prev === 'number' && prev > 0 && selectedPitch > 0) {
            livePitchesRef.current[playerId] = prev * 0.68 + selectedPitch * 0.32;
          } else {
            livePitchesRef.current[playerId] = selectedPitch;
          }
        }
      }
    }, 16);

    return () => clearInterval(interval);
  }, [livePitchEventsRef, livePitchesRef, tocando?.isPlaying]);

  // --- Sistema unificado de microfones (PC) ---
  useEffect(() => {
    if (modo !== 'pc' || !isPlaying) {
      if (gameLoopRef.current) cancelAnimationFrame(gameLoopRef.current);
      gameLoopRef.current = 0;
      analysersRef.current.clear();
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close();
      }
      audioContextRef.current = null;
      streamsRef.current.forEach(s => s.getTracks().forEach(t => t.stop()));
      streamsRef.current = [];
      return;
    }

    const playersLocais = jogadoresRef.current.filter(j => j.deviceId);
    if (playersLocais.length === 0) return;

    // latencyHint: 0 força o menor delay de hardware possível no navegador
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)({
      latencyHint: 0
    });
    audioContextRef.current = ctx;
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    const setupPromises = playersLocais.map(async (player) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { 
            deviceId: { exact: player.deviceId }, 
            echoCancellation: false, 
            noiseSuppression: false, 
            autoGainControl: false
          },
        });
        streamsRef.current.push(stream);

        const source = ctx.createMediaStreamSource(stream);
        const micGain = ctx.createGain();
        // Inicializar com ganho zero se o microfone estiver desativado para evitar vazamento
        micGain.gain.value = micEnabledRef.current ? micVolumeRef.current : 0;
        source.connect(micGain);
        micGainsRef.current.set(player.id, micGain);

        // Cadeia de efeitos modularizada
        const fxChain = createMicEffectsChain(ctx, micGain);
        micEffectsRef.current.set(player.id, fxChain);

        const analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
        source.connect(analyser);
        analysersRef.current.set(player.id, analyser);
      } catch (err) {
        console.error(`Erro ao capturar microfone de ${player.nome}:`, err);
      }
    });

    Promise.all(setupPromises).then(() => {
      // Forçar atualização do ganho inicial do microfone após setup completo para garantir sincronia do volume
      micGainsRef.current.forEach(gainNode => {
        const targetVol = micEnabledRef.current ? micVolumeRef.current : 0;
        gainNode.gain.setValueAtTime(targetVol, ctx.currentTime);
      });

      const gameLoop = () => {
        if (!instRef.current || !audioContextRef.current) return;
        const currTime = instRef.current.currentTime;

        analysersRef.current.forEach((analyser, playerId) => {
          // Reutiliza o Float32Array para evitar pausar a execução com Garbage Collection
          let dataArray = floatArraysRef.current[playerId];
          if (!dataArray || dataArray.length !== analyser.fftSize) {
            dataArray = new Float32Array(analyser.fftSize);
            floatArraysRef.current[playerId] = dataArray;
          }
          analyser.getFloatTimeDomainData(dataArray as any);
          const pitch = autoCorrelate(dataArray, ctx.sampleRate);

          if (livePitchesRef && livePitchesRef.current) {
            livePitchesRef.current[playerId] = pitch;
          }

          if (pitch === -1) return;

          const expectedIndex = notasGabaritoRef.current.findIndex(n => Math.abs(n.t - currTime) < 0.1);
          if (expectedIndex === -1) return;

          const expected = notasGabaritoRef.current[expectedIndex];
          if (checkPitchMatch(pitch, expected.f, TOLERANCIA_DIFICULDADE)) {
            if (!notasAlcancadasRef.current[playerId]?.has(expectedIndex)) {
              notasAlcancadasRef.current[playerId]?.add(expectedIndex);
              pontosPendentesRef.current[playerId] = (pontosPendentesRef.current[playerId] || 0) + 1;

              setComboCounters(prev => ({
                ...prev,
                [playerId]: { count: (prev[playerId]?.count || 0) + 1, key: Date.now() },
              }));
              if (comboTimersRef.current[playerId]) clearTimeout(comboTimersRef.current[playerId]);
              comboTimersRef.current[playerId] = setTimeout(() => {
                setComboCounters(prev => { const next = { ...prev }; delete next[playerId]; return next; });
              }, COMBO_RESET_DELAY_MS);
            }
          }
        });
        gameLoopRef.current = requestAnimationFrame(gameLoop);
      };
      gameLoopRef.current = requestAnimationFrame(gameLoop);
    });

    return () => {
      if (gameLoopRef.current) cancelAnimationFrame(gameLoopRef.current);
      gameLoopRef.current = 0;
      analysersRef.current.clear();
      micGainsRef.current.clear();
      micEffectsRef.current.clear();
      if (ctx.state !== 'closed') ctx.close();
      audioContextRef.current = null;
      streamsRef.current.forEach(s => s.getTracks().forEach(t => t.stop()));
      streamsRef.current = [];
    };
  }, [isPlaying, modo]);

  // --- Envio de pontos em lote ---
  useEffect(() => {
    if (modo !== 'pc') return;
    const interval = setInterval(() => {
      Object.keys(pontosPendentesRef.current).forEach(playerId => {
        const points = pontosPendentesRef.current[playerId];
        if (points > 0) {
          api.fila.send({ action: 'ADD_SCORE', points, playerId });
          pontosPendentesRef.current[playerId] = 0;
        }
      });
    }, SCORE_SEND_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [modo]);

  // --- Comando remoto play/pause (modo TV e PC) ---
  // NOTA: Não incluir `isPlaying` nas deps para evitar loop de feedback.
  // Usamos ref para ler o estado atual sem depender dele.
  const isPlayingRef = useRef(isPlaying);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);

  const micEnabledRef = useRef(micEnabled);
  useEffect(() => { micEnabledRef.current = micEnabled; }, [micEnabled]);

  const micVolumeRef = useRef(micVolume);
  useEffect(() => { micVolumeRef.current = micVolume; }, [micVolume]);

  useEffect(() => {
    if (!tocando) return;
    if (isCounting) return;

    const wantPlay = tocando.isPlaying === true;
    const locallyPlaying = isPlayingRef.current;

    if (wantPlay && !locallyPlaying) {
      // Servidor quer tocar, mas localmente está pausado
      isRemoteActionRef.current = true;
      setIsPlaying(true);
      if (instRef.current) {
        if (vocRef.current) vocRef.current.currentTime = instRef.current.currentTime;
        const playPromise = instRef.current.play();
        if (playPromise) {
          playPromise
            .then(() => { vocRef.current?.play().catch(() => {}); })
            .catch(() => { /* AbortError — ignorar silenciosamente */ })
            .finally(() => { isRemoteActionRef.current = false; });
        } else {
          isRemoteActionRef.current = false;
        }
      } else {
        isRemoteActionRef.current = false;
      }
    } else if (!wantPlay && locallyPlaying) {
      // Servidor quer pausar, mas localmente está tocando
      isRemoteActionRef.current = true;
      instRef.current?.pause();
      vocRef.current?.pause();
      setIsPlaying(false);
      // pause() é síncrono, pode liberar flag imediatamente
      isRemoteActionRef.current = false;
    }
  }, [tocando?.isPlaying]);
 
  // --- Sincronização de volume externo ---
  useEffect(() => {
    if (config && !isDraggingVolume) {
      if (config.volumeGeral !== undefined && config.volumeGeral !== masterVolume) setMasterVolume(config.volumeGeral);
      if (config.instVolume !== undefined && config.instVolume !== instVolume) setInstVolume(config.instVolume);
      if (config.vocVolume !== undefined && config.vocVolume !== vocVolume) setVocVolume(config.vocVolume);
      if (config.vocalsEnabled !== undefined && config.vocalsEnabled !== vocalsEnabled) setVocalsEnabled(config.vocalsEnabled);
      if (config.micEffectsEnabled !== undefined && config.micEffectsEnabled !== micEffectsEnabled) setMicEffectsEnabled(config.micEffectsEnabled);
      if (config.micEnabled !== undefined && config.micEnabled !== micEnabled) setMicEnabled(config.micEnabled);
    }
  }, [config, isDraggingVolume, micEnabled]);
 
  // --- Aplicar volumes nos elementos de áudio ---
  useEffect(() => {
    if (instRef.current) instRef.current.volume = instVolume * masterVolume;
    if (vocRef.current) vocRef.current.volume = vocalsEnabled ? (vocVolume * masterVolume) : 0;
  }, [instVolume, vocVolume, masterVolume, vocalsEnabled]);
 
  // --- Atualizar ganho do mic ---
  useEffect(() => {
    micGainsRef.current.forEach(gainNode => {
      if (audioContextRef.current) {
        const targetVol = micEnabled ? micVolume : 0;
        gainNode.gain.setTargetAtTime(targetVol, audioContextRef.current.currentTime, 0.05);
      }
    });
  }, [micVolume, micEnabled]);

  // --- Atualizar cadeia de efeitos ---
  useEffect(() => {
    if (!audioContextRef.current) return;
    const cfg = analisarEstiloVoz(notasGabaritoRef.current);
    micEffectsRef.current.forEach(fx => {
      applyVoiceEffectsConfig(fx, cfg, micEffectsEnabled, audioContextRef.current!.currentTime);
    });
  }, [micEffectsEnabled, maxScore]);

  // --- Funções de controle ---
  const syncWithServer = useCallback((playingState: boolean, time: number) => {
    api.fila.send({ action: 'SYNC_TIME', time, isPlaying: playingState }).catch(() => {});
    lastSyncRef.current = time;
  }, []);

  // --- Contagem regressiva ---
  useEffect(() => {
    if (!isCounting) return;
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev === 1) {
          return 0; // Mostrar "Cantar! 🎤"
        } else if (prev === 0) {
          clearInterval(timer);
          setIsCounting(false);
          setIsPlaying(true);
          if (instRef.current) {
            instRef.current.play().catch(err => console.log('Erro de reprodução inicial:', err));
            if (vocRef.current) {
              vocRef.current.currentTime = 0;
              vocRef.current.play().catch(() => {});
            }
            syncWithServer(true, 0);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isCounting, modo, syncWithServer]);

  // --- Atalho de teclado (M para silenciar microfone) ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
        return;
      }
      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setMicEnabled(prev => {
          const next = !prev;
          api.fila.send({ action: 'SET_CONFIG', micEnabled: next }).catch(() => {});
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // --- Rolagem automática proporcional para letras sem sincronia ---
  useEffect(() => {
    const container = plainLyricsContainerRef.current;
    if (container && duration > 0 && lyrics.length > 0 && lyrics[0].isPlain) {
      const scrollHeight = container.scrollHeight;
      const clientHeight = container.clientHeight;
      const scrollableDistance = scrollHeight - clientHeight;
      if (scrollableDistance > 0) {
        const ratio = currentTime / duration;
        container.scrollTop = ratio * scrollableDistance;
      }
    }
  }, [currentTime, duration, lyrics]);

  const handlePlayEvent = () => {
    setIsPlaying(true);
    if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }
    // Só sincroniza com servidor se foi ação LOCAL (usuário clicou play no PC).
    // Se foi ação remota (SSE), não sincronizar — senão cria loop de feedback.
    if (!isRemoteActionRef.current && instRef.current) {
      syncWithServer(true, instRef.current.currentTime);
      if (vocRef.current) { vocRef.current.currentTime = instRef.current.currentTime; vocRef.current.play().catch(() => {}); }
    }
  };

  const handlePauseEvent = () => {
    setIsPlaying(false);
    // Só sincroniza com servidor se foi ação LOCAL.
    if (!isRemoteActionRef.current && instRef.current) {
      syncWithServer(false, instRef.current.currentTime);
      vocRef.current?.pause();
    }
  };

  const handleSeekedEvent = () => {
    if (instRef.current) {
      syncWithServer(!instRef.current.paused, instRef.current.currentTime);
      if (vocRef.current) vocRef.current.currentTime = instRef.current.currentTime;
    }
  };

  const togglePlay = () => {
    if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }
    if (instRef.current?.paused) {
      if (vocRef.current) vocRef.current.currentTime = instRef.current.currentTime;
      instRef.current.play(); vocRef.current?.play();
    } else {
      instRef.current?.pause(); vocRef.current?.pause();
    }
  };

  const handleTimeUpdate = () => {
    if (!instRef.current) return;
    const curr = instRef.current.currentTime;
    setCurrentTime(curr);

    if (vocRef.current && !vocRef.current.paused) {
      if (Math.abs(vocRef.current.currentTime - curr) > MAX_AUDIO_DRIFT_S) {
        vocRef.current.currentTime = curr;
      }
    }

    if (Math.abs(curr - lastSyncRef.current) > SERVER_SYNC_INTERVAL_S) {
      syncWithServer(true, curr);
    }

    if (lyrics.length > 0 && !lyrics[0].isPlain) {
      const nextLineIndex = lyrics.findIndex(line => line.time > curr);
      const actualIndex = nextLineIndex === -1 ? lyrics.length - 1 : nextLineIndex - 1;
      if (actualIndex !== currentLineIndex) setCurrentLineIndex(actualIndex);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
    if (instRef.current) instRef.current.currentTime = newTime;
    if (vocRef.current) vocRef.current.currentTime = newTime;
  };

  const updateVolumeRemotely = (valueName: string, value: unknown) => {
    api.fila.send({ action: 'SET_CONFIG', [valueName]: value });
  };

  // ==========================================
  // TELA DE PÓDIO (MODULARIZADA)
  // ==========================================
  if (isFinished) {
    return (
      <Podium
        jogadores={jogadoresRef.current}
        maxScore={maxScore}
        isTV={isTV}
        leaderboard={tocando?.leaderboard}
      />
    );
  }

  // ==========================================
  // TELA PRINCIPAL DO KARAOKÊ
  // ==========================================
  return (
    <div className="h-full w-full bg-black flex gap-4 p-4 overflow-hidden font-sans relative">
      {isCounting && (
        <div className="absolute inset-0 bg-black/85 backdrop-blur-md z-999 flex flex-col items-center justify-center animate-fade-in">
          <div className="text-center flex flex-col items-center gap-4">
            <span className="text-[10px] md:text-xs font-black text-emerald-500 uppercase tracking-[0.4em] animate-pulse">Prepare-se</span>
            <div className="w-40 h-40 rounded-full border border-zinc-800/80 bg-zinc-900/40 flex items-center justify-center shadow-[0_0_50px_rgba(16,185,129,0.1)] relative">
              <span 
                key={countdown} 
                className={`font-black text-white font-mono countdown-step flex items-center justify-center ${
                  countdown > 0 
                    ? 'text-7xl' 
                    : 'text-2xl md:text-3xl text-emerald-400 uppercase tracking-widest'
                }`}
              >
                {countdown > 0 ? countdown : 'Cantar!'}
              </span>
            </div>
            <p className="text-zinc-400 font-bold text-xs uppercase tracking-wider mt-2 max-w-xs leading-relaxed">
              A música vai começar em breve...
            </p>
          </div>
        </div>
      )}

      <audio ref={instRef} src={instrumentalUrl} onPlay={handlePlayEvent} onPause={handlePauseEvent} onSeeked={handleSeekedEvent} onTimeUpdate={handleTimeUpdate} onLoadedMetadata={() => { if (instRef.current) setDuration(instRef.current.duration); }} onEnded={() => setIsFinished(true)} />
      <audio ref={vocRef} src={vocalsUrl} preload="auto" />
 
      {/* Left Sidebar: Logo, Encerrar Atual, Vinyl, Players */}
      <LeftSidebar
        jogadores={jogadores}
        modo={modo}
        onEncerrar={onFinish}
        tocando={tocando}
        isPlaying={isPlaying}
        visualScores={visualScores}
        comboCounters={comboCounters}
        maxScore={maxScore}
        isTV={isTV}
      />
 
      {/* Center Column: Visualizer (Header), Lyrics Card (Middle), Controls (Footer) */}
      <div className="flex-1 flex flex-col gap-4 min-w-0 h-full">
        {/* Header Block: PitchVisualizer */}
        <div className="w-full shrink-0 flex flex-col gap-3">
          {notasGabaritoRef.current && notasGabaritoRef.current.length > 0 && (
            <PitchVisualizer
              gabarito={notasGabaritoRef.current}
              currentTime={currentTime}
              players={jogadores}
              livePitchesRef={livePitchesRef}
              height={isTV ? 140 : 110}
            />
          )}
        </div>
 
        {/* Lyrics Card Block */}
        <div className={`flex-1 bg-zinc-950 border border-zinc-800 rounded-3xl flex flex-col relative overflow-hidden justify-center items-center ${isTV ? 'p-4' : 'p-6 md:p-8'}`}>
          <div className="flex-1 relative z-10 flex flex-col items-center justify-center w-full overflow-hidden" style={{ WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)', maskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)' }}>
            {lyrics.length > 0 && lyrics[0].isPlain ? (
              <div 
                ref={plainLyricsContainerRef}
                className="w-full h-full overflow-y-auto custom-scrollbar p-4 bg-zinc-900/50 rounded-xl border border-zinc-800/50 max-w-3xl"
              >
                <p className="text-zinc-300 leading-relaxed whitespace-pre-wrap font-medium text-center tv-lyric-text pb-48">{lyrics[0].text}</p>
              </div>
            ) : (
                <div className={`flex flex-col items-center w-full ${isTV ? 'px-8 xl:px-16 gap-3' : 'px-2 md:px-8 gap-4'}`}>

                {lyrics.map((line, index) => {
                  const diff = index - currentLineIndex;
                  if (diff < -2 || diff > 3) return null;

                  let pauseIndicator = null;
                  if (diff === 1) {
                    const prevLineTime = index > 0 ? lyrics[index - 1].time : 0;
                    const timeUntil = line.time - currentTime;
                    const gabarito = notasGabaritoRef.current;
                    let endOfPrevSinging = prevLineTime;
                    let startOfNextSinging = line.time;
                    const hasGabarito = gabarito && gabarito.length > 0;

                    if (hasGabarito) {
                      const nextNote = gabarito.find(n => n.t >= line.time - 2);
                      if (nextNote) startOfNextSinging = nextNote.t;
                      let lastPrevNote = null;
                      for (let i = gabarito.length - 1; i >= 0; i--) {
                        if (gabarito[i].t < startOfNextSinging - 2) { lastPrevNote = gabarito[i]; break; }
                      }
                      if (lastPrevNote) endOfPrevSinging = lastPrevNote.t;
                    }

                    const gap = startOfNextSinging - endOfPrevSinging;
                    const startShowingTime = endOfPrevSinging + (hasGabarito ? 1.5 : 3.0);
                    if (gap > (hasGabarito ? 5.0 : 8.0) && timeUntil > 0 && currentTime > startShowingTime && currentTime < startOfNextSinging) {
                      const progress = Math.max(0, Math.min(100, ((currentTime - startShowingTime) / (startOfNextSinging - startShowingTime)) * 100));
                      pauseIndicator = (
                        <div className="w-full flex flex-col items-center my-4 opacity-80 fade-scale">
                          <span className={`text-zinc-500 font-black tracking-[0.3em] uppercase mb-2 ${isTV ? 'text-xs md:text-sm' : 'text-[10px]'}`}>Pausa Instrumental</span>
                          <div className={`${isTV ? 'w-48 md:w-80 h-2 md:h-3' : 'w-40 md:w-60 h-2'} bg-zinc-800/80 rounded-full overflow-hidden shadow-inner`}>
                            <div className="h-full bg-linear-to-r from-emerald-500 to-emerald-300 rounded-full" style={{ width: `${progress}%`, transition: 'width 0.2s linear' }} />
                          </div>
                        </div>
                      );
                    }
                  }

                  const isActive = diff === 0;
                   const baseClasses = `text-center py-1.5 w-full whitespace-normal break-words tracking-tight leading-tight transition-all duration-150 ease-linear origin-center transform-gpu font-black ${isTV ? 'tv-lyric-text' : 'text-xl md:text-2xl lg:text-3xl xl:text-4xl'}`;
                  let stateClasses = '';
                   if (isActive) stateClasses = `${isTV ? 'tv-lyric-active' : ''} scale-[1.03] md:scale-[1.06] opacity-100 lyric-active drop-shadow-[0_0_14px_rgba(16,185,129,0.45)]`;
                  else if (diff < 0) stateClasses = `text-zinc-500 scale-95 ${diff === -2 ? 'opacity-20' : 'opacity-50'}`;
                  else stateClasses = `text-zinc-400 scale-100 ${diff === 3 ? 'opacity-20' : diff === 2 ? 'opacity-40' : 'opacity-70'}`;

                  return (
                    <div key={index} className="w-full flex flex-col items-center">
                      {pauseIndicator}
                      <p className={`${baseClasses} ${stateClasses}`}>{line.text}</p>
                    </div>
                  );
                })}
              </div>
            )}
            {lyrics.length === 0 && <p className="text-zinc-500 text-lg md:text-xl font-bold animate-pulse absolute">Sem letra cadastrada</p>}
          </div>
        </div>

        {/* Footer controls container */}
        <div className="bg-zinc-900/95 border border-zinc-800 rounded-3xl flex shadow-sm shrink-0 p-5 items-center justify-between gap-4">
          {isTV ? (
            <div className="flex items-center gap-3 w-full">
              <span className="text-[10px] md:text-xs font-mono font-bold text-zinc-400 w-10 md:w-12 text-right">{formatTime(currentTime)}</span>
              <div className="flex-1 relative flex items-center h-4">
                <div className="w-full bg-zinc-800 h-1 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }} />
                </div>
              </div>
              <span className="text-[10px] md:text-xs font-mono font-bold text-zinc-400 w-10 md:w-12">{formatTime(duration)}</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4 w-full justify-between">
              {/* Play button */}
              <button onClick={togglePlay} className="w-10 h-10 bg-white rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shrink-0 cursor-pointer shadow-md">
                {isPlaying
                  ? <svg className="w-4 h-4 text-black" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
                  : <svg className="w-4 h-4 text-black ml-0.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                }
              </button>

              {/* Combined progress timeline */}
              <div className="flex-1 flex items-center gap-3 min-w-[150px] bg-zinc-950 px-3 py-2 rounded-xl border border-zinc-800 h-9">
                <span className="text-[10px] font-mono font-bold text-zinc-400 shrink-0">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
                <div className="flex-1 relative flex items-center h-3 cursor-pointer group">
                  <input type="range" min="0" max={duration || 100} value={currentTime} onChange={handleSeek} className="absolute w-full h-full opacity-0 z-10 cursor-pointer" />
                  <div className="w-full bg-zinc-800 h-0.5 rounded-full overflow-hidden transition-all group-hover:h-1.5">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }} />
                  </div>
                </div>
              </div>

              {/* Config Controls */}
              <div className="flex items-center gap-3 flex-wrap">
                {/* Volume Geral */}
                <div className="flex items-center gap-2 bg-zinc-950 px-3 py-2 rounded-xl border border-zinc-800 h-9 animate-fade-in">
                  <span className="text-[10px] font-black text-zinc-500 uppercase tracking-wider">Geral</span>
                  <input type="range" min="0" max="1" step="0.01" value={masterVolume} onPointerDown={() => setIsDraggingVolume(true)} onPointerUp={() => { setIsDraggingVolume(false); updateVolumeRemotely('volumeGeral', masterVolume); }} onChange={e => setMasterVolume(parseFloat(e.target.value))} className="w-16 md:w-20 h-1 accent-emerald-500 cursor-pointer" />
                  <span className="text-[10px] font-mono font-bold text-zinc-300 w-8">{Math.round(masterVolume * 100)}%</span>
                </div>

                {/* Guia Vocal Custom Premium */}
                <div className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border h-9 transition-all duration-300 hover:bg-zinc-900/60 ${vocalsEnabled ? 'bg-indigo-950/20 border-indigo-900/40 shadow-[inset_0_0_8px_rgba(99,102,241,0.05)]' : 'bg-zinc-950 border-zinc-800'}`}>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <div className="relative flex items-center justify-center shrink-0">
                      <input 
                        type="checkbox" 
                        checked={vocalsEnabled} 
                        onChange={e => { setVocalsEnabled(e.target.checked); updateVolumeRemotely('vocalsEnabled', e.target.checked); }} 
                        className="sr-only" 
                      />
                      {/* Checkbox visual customizado */}
                      <div className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all duration-300 ${vocalsEnabled ? 'bg-indigo-500 border-indigo-400 shadow-[0_0_10px_rgba(99,102,241,0.5)] scale-105' : 'bg-zinc-900 border-zinc-700 hover:border-zinc-500'}`}>
                        <svg className={`w-3 h-3 text-white transition-all duration-300 ${vocalsEnabled ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    </div>
                    <span className={`text-[10px] font-black uppercase tracking-wider transition-colors duration-300 ${vocalsEnabled ? 'text-indigo-400' : 'text-zinc-500'}`}>Guia</span>
                  </label>
                  <input type="range" min="0" max="1" step="0.01" value={vocVolume} disabled={!vocalsEnabled} onPointerDown={() => setIsDraggingVolume(true)} onPointerUp={() => { setIsDraggingVolume(false); updateVolumeRemotely('vocVolume', vocVolume); }} onChange={e => setVocVolume(parseFloat(e.target.value))} className={`w-14 md:w-16 h-1 transition-opacity ${vocalsEnabled ? 'accent-indigo-400 cursor-pointer opacity-100' : 'accent-zinc-800 opacity-30 pointer-events-none'}`} />
                  <span className={`text-[10px] font-mono font-bold w-8 transition-colors duration-300 ${vocalsEnabled ? 'text-indigo-200' : 'text-zinc-600'}`}>{Math.round(vocVolume * 100)}%</span>
                </div>

                {/* Volume Mic com Mute */}
                <div className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border h-9 transition-all duration-300 hover:bg-zinc-900/60 ${micEnabled ? 'bg-amber-950/20 border-amber-900/40 shadow-[inset_0_0_8px_rgba(245,158,11,0.05)]' : 'bg-zinc-950 border-zinc-800'}`}>
                  <button 
                    onClick={() => {
                      const next = !micEnabled;
                      setMicEnabled(next);
                      updateVolumeRemotely('micEnabled', next);
                    }}
                    className={`p-1 rounded transition-all cursor-pointer ${micEnabled ? 'text-amber-500 scale-105' : 'text-zinc-500 hover:text-zinc-400'}`}
                    title={micEnabled ? "Desativar Microfone (Mudo)" : "Ativar Microfone"}
                  >
                    {micEnabled ? (
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/>
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17l-1.98-1.98V5c0-1.66-1.34-3-3-3S7 3.34 7 5v.18L8.82 7h.01L12 10.17v.83c0 .12-.02.24-.06.35l1.27 1.27c.45-.69.77-1.48.81-2.35l.9-1.95zM4.27 3L3 4.27l6.01 6.01V11c0 1.66 1.34 3 3 3 .57 0 1.08-.17 1.52-.45l4.07 4.07c-.79.74-1.73 1.3-2.78 1.62V21h-2v-3.28c-3.28-.48-6-3.3-6-6.72H5c0 3.11 2.22 5.69 5.2 6.17l-.88.88-5.05-5.05L4.27 3z"/>
                      </svg>
                    )}
                  </button>
                  <input 
                    type="range" 
                    min="0" 
                    max="3" 
                    step="0.01" 
                    value={micVolume} 
                    disabled={!micEnabled}
                    onChange={e => { 
                      const val = parseFloat(e.target.value); 
                      setMicVolume(val); 
                      micGainsRef.current.forEach(g => { 
                        g.gain.value = micEnabled ? val : 0; 
                      }); 
                    }} 
                    className={`w-16 md:w-20 h-1 transition-opacity ${micEnabled ? 'accent-amber-500 cursor-pointer opacity-100' : 'accent-zinc-800 opacity-30 pointer-events-none'}`} 
                  />
                  <span className={`text-[10px] font-mono font-bold w-8 transition-colors duration-300 ${micEnabled ? 'text-amber-200' : 'text-zinc-650'}`}>
                    {micEnabled ? `${Math.round(micVolume / 3 * 100)}%` : 'MUTED'}
                  </span>
                </div>

                {/* Efeitos Custom Premium */}
                <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border h-9 transition-all duration-300 hover:bg-zinc-900/60 ${micEffectsEnabled ? 'bg-emerald-950/20 border-emerald-900/40 shadow-[inset_0_0_8px_rgba(16,185,129,0.05)]' : 'bg-zinc-950 border-zinc-800'}`}>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <div className="relative flex items-center justify-center shrink-0">
                      <input 
                        type="checkbox" 
                        checked={micEffectsEnabled} 
                        onChange={e => { setMicEffectsEnabled(e.target.checked); updateVolumeRemotely('micEffectsEnabled', e.target.checked); }} 
                        className="sr-only" 
                      />
                      {/* Checkbox visual customizado */}
                      <div className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all duration-300 ${micEffectsEnabled ? 'bg-emerald-500 border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.5)] scale-105' : 'bg-zinc-900 border-zinc-700 hover:border-zinc-500'}`}>
                        <svg className={`w-3 h-3 text-black transition-all duration-300 ${micEffectsEnabled ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    </div>
                    <span className={`text-[10px] font-black uppercase tracking-wider transition-colors duration-300 ${micEffectsEnabled ? 'text-emerald-400' : 'text-zinc-500'}`}>Efeitos</span>
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Sidebar: Queue of songs */}
      <RightSidebar fila={fila} tocando={tocando} isPlaying={isPlaying} isTV={isTV} />
    </div>
  );
}