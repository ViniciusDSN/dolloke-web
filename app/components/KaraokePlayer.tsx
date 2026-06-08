"use client";
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { autoCorrelate, checkPitchMatch, parseLRC, formatTime } from '../utils/audio';

// ==========================================
// KARAOKE PLAYER — REESTRUTURADO
// ==========================================

const TOLERANCIA_DIFICULDADE = 2.5;
const SCORE_SEND_INTERVAL = 3000; // Envio de pontos a cada 3s
const VISUAL_UPDATE_INTERVAL = 500; // Atualização visual a cada 500ms

export default function KaraokePlayer({ lrcText, instrumentalUrl, vocalsUrl, thumbnailUrl, onFinish, jogadores = [], modo = "pc", tocando, config }: any) {
  const [lyrics, setLyrics] = useState<{ time: number; text: string; isPlain?: boolean }[]>([]);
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

  const instRef = useRef<HTMLAudioElement>(null);
  const vocRef = useRef<HTMLAudioElement>(null);
  const lastSyncRef = useRef<number>(0);

  // Pontuação — usando refs para evitar re-renders desnecessários
  const [visualScores, setVisualScores] = useState<Record<string, number>>({});
  const [maxScore, setMaxScore] = useState(0);
  // Combo counter: acumula hits recentes em vez de mostrar +1 individual
  const [comboCounters, setComboCounters] = useState<Record<string, { count: number; key: number }>>({});
  const comboTimersRef = useRef<Record<string, NodeJS.Timeout>>({});

  const jogadoresRef = useRef<any[]>(jogadores);
  const notasGabaritoRef = useRef<{ t: number; f: number }[]>([]);

  // SISTEMA DE MICROFONE UNIFICADO — Um único AudioContext para todos
  const audioContextRef = useRef<AudioContext | null>(null);
  const analysersRef = useRef<Map<string, AnalyserNode>>(new Map());
  const micGainsRef = useRef<Map<string, GainNode>>(new Map());
  const streamsRef = useRef<MediaStream[]>([]);
  const gameLoopRef = useRef<number>(0);
  const pontosPendentesRef = useRef<Record<string, number>>({});
  const notasAlcancadasRef = useRef<Record<string, Set<number>>>({});

  const isTV = modo === 'tv';

  // Carregar letra e gabarito
  useEffect(() => {
    if (lrcText) setLyrics(parseLRC(lrcText));
    const match = instrumentalUrl.match(/folder=([^&]+)/);
    if (match) {
      fetch(`/api/notas?folder=${match[1]}`)
        .then(r => r.json())
        .then(data => {
          notasGabaritoRef.current = data;
          setMaxScore(data.length);
        })
        .catch(() => console.log("Música sem gabarito."));
    }
  }, [lrcText, instrumentalUrl]);

  // Sincronizar referência de jogadores
  useEffect(() => {
    jogadoresRef.current = jogadores;
    jogadores.forEach((j: any) => {
      if (!pontosPendentesRef.current[j.id]) pontosPendentesRef.current[j.id] = 0;
      if (!notasAlcancadasRef.current[j.id]) notasAlcancadasRef.current[j.id] = new Set();
    });
  }, [jogadores]);

  // Atualização visual dos scores (mais rápido que antes: 500ms vs 3s)
  useEffect(() => {
    const updateVisuals = () => {
      const scores: Record<string, number> = {};
      jogadoresRef.current.forEach((j: any) => { scores[j.id] = j.score; });
      setVisualScores(scores);
    };
    updateVisuals();
    const interval = setInterval(updateVisuals, VISUAL_UPDATE_INTERVAL);
    return () => clearInterval(interval);
  }, []);

  // Timer de fim de música
  useEffect(() => {
    if (isFinished) {
      const timer = setTimeout(onFinish, 10000);
      return () => clearTimeout(timer);
    }
  }, [isFinished, onFinish]);

  // ==========================================
  // SISTEMA UNIFICADO DE MICROFONES (CORRIGIDO)
  // Um único AudioContext, um único gameLoop
  // ==========================================
  useEffect(() => {
    if (modo !== 'pc' || !isPlaying) {
      // Cleanup completo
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

    // Um único AudioContext para todo o sistema
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    audioContextRef.current = ctx;

    const setupPromises = playersLocais.map(async (player) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: { exact: player.deviceId },
            // SEM echoCancellation e noiseSuppression — causam latência de 100-300ms
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          }
        });
        streamsRef.current.push(stream);

        const source = ctx.createMediaStreamSource(stream);

        // Retorno de áudio direto nas caixas de som (com ganho controlável)
        const outputGain = ctx.createGain();
        outputGain.gain.value = micVolume;
        source.connect(outputGain);
        outputGain.connect(ctx.destination);
        micGainsRef.current.set(player.id, outputGain);

        // Analisador para pontuação (não afeta latência)
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024; // Menor = menor latência (era 2048)
        source.connect(analyser);

        analysersRef.current.set(player.id, analyser);
      } catch (err) {
        console.error(`Erro ao capturar microfone de ${player.nome}:`, err);
      }
    });

    // Após todos os mics conectados, iniciar o gameLoop único
    Promise.all(setupPromises).then(() => {
      const gameLoop = () => {
        if (!instRef.current || !audioContextRef.current) return;

        const currTime = instRef.current.currentTime;

        analysersRef.current.forEach((analyser, playerId) => {
          const dataArray = new Float32Array(analyser.frequencyBinCount);
          analyser.getFloatTimeDomainData(dataArray);

          const pitch = autoCorrelate(dataArray, ctx.sampleRate);
          if (pitch === -1) return;

          const expectedIndex = notasGabaritoRef.current.findIndex(n => Math.abs(n.t - currTime) < 0.1);
          if (expectedIndex === -1) return;

          const expected = notasGabaritoRef.current[expectedIndex];
          if (checkPitchMatch(pitch, expected.f, TOLERANCIA_DIFICULDADE)) {
            if (!notasAlcancadasRef.current[playerId]?.has(expectedIndex)) {
              notasAlcancadasRef.current[playerId]?.add(expectedIndex);
              pontosPendentesRef.current[playerId] = (pontosPendentesRef.current[playerId] || 0) + 1;

              // Combo counter — acumula hits e mostra "+N" com reset após 1.2s de silêncio
              setComboCounters(prev => {
                const curr = prev[playerId];
                return { ...prev, [playerId]: { count: (curr?.count || 0) + 1, key: Date.now() } };
              });
              // Reset o timer do combo
              if (comboTimersRef.current[playerId]) clearTimeout(comboTimersRef.current[playerId]);
              comboTimersRef.current[playerId] = setTimeout(() => {
                setComboCounters(prev => {
                  const next = { ...prev };
                  delete next[playerId];
                  return next;
                });
              }, 1200);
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
      if (ctx.state !== 'closed') ctx.close();
      audioContextRef.current = null;
      streamsRef.current.forEach(s => s.getTracks().forEach(t => t.stop()));
      streamsRef.current = [];
    };
  }, [isPlaying, modo]);

  // Envio de pontos em lote
  useEffect(() => {
    if (modo !== 'pc') return;
    const interval = setInterval(() => {
      Object.keys(pontosPendentesRef.current).forEach(playerId => {
        const points = pontosPendentesRef.current[playerId];
        if (points > 0) {
          fetch('/api/fila', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'ADD_SCORE', points, playerId })
          });
          pontosPendentesRef.current[playerId] = 0;
        }
      });
    }, SCORE_SEND_INTERVAL);
    return () => clearInterval(interval);
  }, [modo]);

  // Comando remoto play/pause (modo TV)
  useEffect(() => {
    if (modo !== 'tv' || !tocando) return;
    if (tocando.isPlaying === true && !isPlaying) {
      if (instRef.current) {
        if (vocRef.current) vocRef.current.currentTime = instRef.current.currentTime;
        instRef.current.play();
        vocRef.current?.play();
      }
      setIsPlaying(true);
    } else if (tocando.isPlaying === false && isPlaying) {
      instRef.current?.pause(); vocRef.current?.pause(); setIsPlaying(false);
    }
  }, [modo, tocando?.isPlaying, isPlaying]);

  // Sincronização de volume externo (ignora durante drag)
  useEffect(() => {
    if (config && !isDraggingVolume) {
      if (config.volumeGeral !== undefined && config.volumeGeral !== masterVolume) setMasterVolume(config.volumeGeral);
      if (config.instVolume !== undefined && config.instVolume !== instVolume) setInstVolume(config.instVolume);
      if (config.vocVolume !== undefined && config.vocVolume !== vocVolume) setVocVolume(config.vocVolume);
      if (config.vocalsEnabled !== undefined && config.vocalsEnabled !== vocalsEnabled) setVocalsEnabled(config.vocalsEnabled);
    }
  }, [config, isDraggingVolume]);

  // Aplicar volumes nos elementos de áudio
  useEffect(() => {
    if (instRef.current) instRef.current.volume = instVolume * masterVolume;
    if (vocRef.current) vocRef.current.volume = vocalsEnabled ? (vocVolume * masterVolume) : 0;
  }, [instVolume, vocVolume, masterVolume, vocalsEnabled]);

  const syncWithServer = useCallback((playingState: boolean, time: number) => {
    fetch('/api/fila', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'SYNC_TIME', time, isPlaying: playingState })
    }).catch(() => {});
    lastSyncRef.current = time;
  }, []);

  const handlePlayEvent = () => {
    setIsPlaying(true);
    if (instRef.current) {
      syncWithServer(true, instRef.current.currentTime);
      if (vocRef.current) {
        vocRef.current.currentTime = instRef.current.currentTime;
        vocRef.current.play().catch(() => {});
      }
    }
  };

  const handlePauseEvent = () => {
    setIsPlaying(false);
    if (instRef.current) {
      syncWithServer(false, instRef.current.currentTime);
      if (vocRef.current) {
        vocRef.current.pause();
      }
    }
  };

  const handleSeekedEvent = () => {
    if (instRef.current) {
      syncWithServer(!instRef.current.paused, instRef.current.currentTime);
      if (vocRef.current) {
        vocRef.current.currentTime = instRef.current.currentTime;
      }
    }
  };

  const togglePlay = () => {
    if (instRef.current?.paused) {
      if (vocRef.current) vocRef.current.currentTime = instRef.current.currentTime;
      instRef.current.play();
      vocRef.current?.play();
    } else {
      instRef.current?.pause();
      vocRef.current?.pause();
    }
  };

  const handleTimeUpdate = () => {
    if (!instRef.current) return;
    const curr = instRef.current.currentTime;
    setCurrentTime(curr);

    // Sincronizar apenas em caso de desvio extremo (e.g. travamento/buffering de rede > 300ms)
    // Evita picotar o áudio vocal com seeks constantes durante a reprodução normal
    if (vocRef.current && !vocRef.current.paused) {
      const drift = Math.abs(vocRef.current.currentTime - curr);
      if (drift > 0.3) {
        vocRef.current.currentTime = curr;
      }
    }

    if (Math.abs(curr - lastSyncRef.current) > 10) {
      syncWithServer(true, curr);
    }

    if (lyrics.length > 0 && !lyrics[0].isPlain) {
      const nextLineIndex = lyrics.findIndex(line => line.time > curr);
      const actualIndex = nextLineIndex === -1 ? lyrics.length - 1 : nextLineIndex - 1;
      if (actualIndex !== currentLineIndex) setCurrentLineIndex(actualIndex);
    }
  };

  const handleLoadedMetadata = () => {
    if (instRef.current) setDuration(instRef.current.duration);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
    if (instRef.current) instRef.current.currentTime = newTime;
    if (vocRef.current) vocRef.current.currentTime = newTime;
  };

  const handleEnded = () => setIsFinished(true);

  const updateVolumeRemotely = (actionName: string, valueName: string, value: any) => {
    fetch('/api/fila', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: actionName, [valueName]: value })
    });
  };

  // ==========================================
  // TELA DE PÓDIO (COM ANIMAÇÕES ESCALONADAS)
  // ==========================================
  if (isFinished) {
    const sortedPlayers = [...jogadoresRef.current].sort((a, b) => b.score - a.score);
    return (
      <div className={`w-full mx-auto flex flex-col items-center justify-center font-sans relative bg-zinc-950 rounded-[3rem] border border-zinc-800 shadow-2xl overflow-hidden ${isTV ? 'max-w-[98vw] h-[95vh] p-8' : 'max-w-[1600px] h-[85vh] p-12'}`}>
        {/* Background decorativo */}
        <div className="absolute inset-0 opacity-20">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-amber-500 rounded-full blur-[120px]"></div>
          <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-emerald-500 rounded-full blur-[120px]"></div>
        </div>

        <h2 className="relative z-10 text-2xl md:text-3xl font-black text-zinc-500 uppercase tracking-[0.5em] mb-16 fade-scale">Resultados da Música</h2>

        <div className="relative z-10 flex gap-8 md:gap-16 items-end mb-20">
          {sortedPlayers.slice(0, 3).map((j, idx) => {
            const percentage = maxScore > 0 ? Math.round((j.score / maxScore) * 100) : 0;
            return (
              <div
                key={j.id}
                className={`flex flex-col items-center ${idx === 0 ? 'order-2 scale-110 md:scale-125 z-10' : idx === 1 ? 'order-1' : 'order-3'}`}
                style={{ animation: `slideInUp 0.7s ease-out ${idx === 0 ? '0.2s' : idx === 1 ? '0.5s' : '0.8s'} backwards` }}
              >
                <div className={`text-4xl md:text-5xl mb-4 font-black ${idx === 0 ? 'text-amber-400' : idx === 1 ? 'text-zinc-300' : 'text-amber-700'}`}>
                  {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}
                </div>
                <div className={`rounded-full overflow-hidden border-[6px] bg-zinc-900 ${idx === 0 ? 'w-28 h-28 md:w-40 md:h-40 border-amber-400 shadow-[0_0_60px_rgba(251,191,36,0.3)]' : 'w-20 h-20 md:w-28 md:h-28'} ${idx === 1 ? 'border-zinc-300' : idx === 2 ? 'border-amber-700' : ''}`}>
                  {j.foto ? <img src={j.foto} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-3xl md:text-5xl">👤</div>}
                </div>
                <p className="mt-4 md:mt-6 font-bold text-white text-lg md:text-2xl truncate max-w-[200px] text-center">{j.nome}</p>
                <div className="flex items-baseline gap-1 mt-2">
                  <p className={`font-mono text-2xl md:text-3xl font-black leading-none ${idx === 0 ? 'text-amber-400' : 'text-zinc-400'}`}>{j.score}</p>
                  <p className="text-zinc-600 font-bold text-xs md:text-sm">/ {maxScore}</p>
                </div>
                <p className="text-zinc-500 text-xs font-bold mt-1">{percentage}%</p>
              </div>
            );
          })}
          {sortedPlayers.length === 0 && <p className="text-zinc-600 text-2xl md:text-3xl font-bold italic mb-10">Ninguém cantou... silêncio total! 🦗</p>}
        </div>
      </div>
    );
  }

  // ==========================================
  // TELA PRINCIPAL DO KARAOKÊ
  // ==========================================
  return (
    <div className={`w-full mx-auto flex flex-col gap-4 font-sans relative ${isTV ? 'max-w-full px-2 h-[95vh]' : 'max-w-[98vw] xl:max-w-[1600px] h-[85vh]'}`}>
      <audio
        ref={instRef} src={instrumentalUrl} autoPlay
        onPlay={handlePlayEvent} onPause={handlePauseEvent} onSeeked={handleSeekedEvent}
        onTimeUpdate={handleTimeUpdate} onLoadedMetadata={handleLoadedMetadata} onEnded={handleEnded}
      />
      <audio ref={vocRef} src={vocalsUrl} preload="auto" />

      <div className="flex flex-1 gap-4 min-h-0">

        {/* SIDEBAR DE RANKING */}
        <div className={`flex flex-col gap-3 py-4 overflow-y-auto custom-scrollbar shrink-0 ${isTV ? 'tv-sidebar' : 'w-72'}`}>
          <div className="flex items-center justify-between px-4">
            <h3 className="text-zinc-500 text-[10px] font-black uppercase tracking-[0.3em]">Ranking</h3>
            {modo === 'pc' && jogadores.some((j: any) => j.deviceId) && (
              <div className="text-[9px] font-bold text-emerald-500 bg-emerald-500/20 px-2 py-0.5 rounded-full glow-pulse">MICS ATIVOS</div>
            )}
          </div>

          {jogadoresRef.current.map((j: any) => (
            <div key={j.id} className="bg-zinc-900/90 border border-zinc-800 p-3 md:p-4 rounded-2xl md:rounded-3xl flex items-center gap-3 md:gap-4 transition-all relative overflow-hidden">
              <div className="w-10 h-10 md:w-14 md:h-14 rounded-full overflow-hidden border-2 border-emerald-500 bg-zinc-800 shrink-0">
                {j.foto ? <img src={j.foto} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-lg md:text-xl">👤</div>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-black text-xs md:text-sm truncate text-white">{j.nome}</p>
                <div className="flex items-baseline gap-1 mt-1">
                  <p className={`text-emerald-400 font-mono text-xl md:text-2xl font-black leading-none score-counter`}>
                    {visualScores[j.id] || 0}
                  </p>
                  <p className="text-zinc-500 font-bold text-[10px] md:text-xs">/ {maxScore}</p>
                </div>
              </div>

              {/* Combo counter — mostra +N acumulado */}
              {comboCounters[j.id] && (
                <span key={comboCounters[j.id].key} className="absolute right-3 top-1 text-emerald-400 font-black text-base md:text-lg score-pop">
                  +{comboCounters[j.id].count}
                </span>
              )}
            </div>
          ))}
        </div>

        {/* ÁREA DA LETRA */}
        <div className={`flex-1 bg-zinc-950/90 rounded-4xl md:rounded-[3rem] border border-zinc-800 shadow-2xl flex flex-col relative overflow-hidden ${isTV ? 'p-2 md:p-4' : 'p-6 lg:p-10'}`}>

          {/* Capa da música como fundo sutil (blur pesado + muito escuro) */}
          {thumbnailUrl && (
            <div style={{ position: 'absolute', inset: 0, zIndex: 0, overflow: 'hidden', pointerEvents: 'none' }}>
              <img
                src={thumbnailUrl} alt=""
                style={{
                  width: '100%', height: '100%', objectFit: 'cover',
                  filter: 'blur(80px) brightness(0.15) saturate(1.8)',
                  transform: 'scale(1.5)',
                }}
              />
            </div>
          )}

          <div className="flex-1 relative z-10 flex flex-col items-center justify-center overflow-hidden" style={{ WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)', maskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)' }}>
            {lyrics.length > 0 && lyrics[0].isPlain ? (
              <div className="w-full h-full overflow-y-auto custom-scrollbar p-6 md:p-8 bg-zinc-900/50 rounded-2xl border border-zinc-800/50 max-w-4xl">
                <p className="text-zinc-300 leading-relaxed whitespace-pre-wrap font-medium text-center tv-lyric-text">{lyrics[0].text}</p>
              </div>
            ) : (
              <div className={`flex flex-col items-center w-full ${isTV ? 'px-6 md:px-16 lg:px-32 gap-4 md:gap-6' : 'px-4 md:px-16 gap-6 md:gap-8'}`}>
                {lyrics.map((line, index) => {
                  const diff = index - currentLineIndex;
                  if (diff < -2 || diff > 3) return null;

                  let pauseIndicator = null;
                  if (diff === 1) {
                    const prevLineTime = index > 0 ? lyrics[index - 1].time : 0;
                    const timeUntil = line.time - currentTime;

                    // Tentar calcular usando as notas reais do gabarito
                    const gabarito = notasGabaritoRef.current;
                    let endOfPrevSinging = prevLineTime;
                    let startOfNextSinging = line.time;
                    const hasGabarito = gabarito && gabarito.length > 0;

                    if (hasGabarito) {
                      // Primeira nota da próxima frase (com margem de tolerância de 2s)
                      const nextNote = gabarito.find(n => n.t >= line.time - 2);
                      if (nextNote) {
                        startOfNextSinging = nextNote.t;
                      }
                      
                      // Última nota da frase anterior
                      let lastPrevNote = null;
                      for (let i = gabarito.length - 1; i >= 0; i--) {
                        if (gabarito[i].t < startOfNextSinging - 2) {
                          lastPrevNote = gabarito[i];
                          break;
                        }
                      }
                      if (lastPrevNote) {
                        endOfPrevSinging = lastPrevNote.t;
                      }
                    }

                    const gap = startOfNextSinging - endOfPrevSinging;
                    const startShowingTime = endOfPrevSinging + (hasGabarito ? 1.5 : 3.0);

                    if (gap > (hasGabarito ? 5.0 : 8.0) && timeUntil > 0 && currentTime > startShowingTime && currentTime < startOfNextSinging) {
                      const progress = Math.max(0, Math.min(100, ((currentTime - startShowingTime) / (startOfNextSinging - startShowingTime)) * 100));
                      pauseIndicator = (
                        <div className="w-full flex flex-col items-center my-6 md:my-8 opacity-80 fade-scale">
                          <span className={`text-zinc-500 font-black tracking-[0.4em] uppercase mb-4 ${isTV ? 'text-sm md:text-base' : 'text-xs'}`}>Pausa Instrumental</span>
                          <div className={`${isTV ? 'w-64 md:w-96 h-3 md:h-4' : 'w-60 md:w-80 h-2.5 md:h-3'} bg-zinc-800/80 rounded-full overflow-hidden shadow-inner`}>
                            <div className="h-full bg-linear-to-r from-emerald-500 to-emerald-300 rounded-full" style={{ width: `${progress}%`, transition: 'width 0.2s linear' }}></div>
                          </div>
                        </div>
                      );
                    }
                  }

                  const isActive = diff === 0;
                  const baseClasses = `text-center py-2 w-full whitespace-normal break-words tracking-tight leading-tight transition-all duration-300 ease-out origin-center transform-gpu font-black ${isTV ? 'tv-lyric-text' : 'text-2xl md:text-3xl lg:text-4xl xl:text-5xl'}`;

                  let stateClasses = "";
                  if (isActive) {
                    stateClasses = `${isTV ? 'tv-lyric-active' : ''} scale-[1.08] md:scale-[1.12] opacity-100 lyric-active drop-shadow-[0_0_25px_rgba(16,185,129,0.6)]`;
                  } else if (diff < 0) {
                    stateClasses = `text-zinc-500 scale-95 ${diff === -2 ? 'opacity-20' : 'opacity-50'}`;
                  } else {
                    stateClasses = `text-zinc-400 scale-100 ${diff === 3 ? 'opacity-20' : diff === 2 ? 'opacity-40' : 'opacity-70'}`;
                  }

                  return (
                    <div key={index} className="w-full flex flex-col items-center">
                      {pauseIndicator}
                      <p className={`${baseClasses} ${stateClasses}`}>{line.text}</p>
                    </div>
                  );
                })}
              </div>
            )}
            {lyrics.length === 0 && <p className="text-zinc-500 text-xl md:text-2xl font-bold animate-pulse absolute">Sem letra cadastrada</p>}
          </div>
        </div>
      </div>

      {/* BARRA DE CONTROLES INFERIOR */}
      <div className={`bg-zinc-900/95 backdrop-blur-md px-4 md:px-8 border border-zinc-800 flex flex-col shadow-sm ${isTV ? 'py-4 rounded-3xl md:rounded-4xl mt-1' : 'py-4 md:py-6 rounded-4xl md:rounded-[2.5rem] gap-4 md:gap-6'}`}>

        {/* Barra de progresso */}
        <div className="flex items-center gap-3 md:gap-4 w-full">
          <span className="text-[10px] md:text-sm font-mono font-bold text-zinc-400 w-10 md:w-12 text-right">{formatTime(currentTime)}</span>
          <div className={`flex-1 relative flex items-center h-4 ${!isTV ? 'group cursor-pointer' : ''}`}>
            {!isTV && (
              <input
                type="range"
                min="0" max={duration || 100} value={currentTime} onChange={handleSeek}
                className="absolute w-full h-full opacity-0 z-10 cursor-pointer"
              />
            )}
            <div className={`w-full bg-zinc-800 rounded-full overflow-hidden transition-all ${!isTV ? 'h-1 md:h-1.5 group-hover:h-2 md:group-hover:h-2.5' : 'h-1.5 md:h-2'}`}>
              <div className="h-full bg-linear-to-r from-emerald-500 to-emerald-300 rounded-full transition-all duration-200" style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}></div>
            </div>
          </div>
          <span className="text-[10px] md:text-sm font-mono font-bold text-zinc-400 w-10 md:w-12">{formatTime(duration)}</span>
        </div>

        {/* Controles de volume (apenas no PC) */}
        {!isTV && (
          <div className="flex flex-col xl:flex-row items-center gap-4 md:gap-8">
            <button onClick={togglePlay} className="w-12 h-12 md:w-16 md:h-16 shrink-0 bg-white rounded-full flex items-center justify-center hover:bg-zinc-200 transition-transform hover:scale-105 active:scale-95 shadow-xl cursor-pointer">
              {isPlaying
                ? <svg className="w-5 h-5 md:w-6 md:h-6 text-black" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
                : <svg className="w-6 h-6 md:w-8 md:h-8 text-black ml-0.5 md:ml-1" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
              }
            </button>

            <div className="flex w-full gap-3 md:gap-6 flex-col lg:flex-row">
              {/* Volume Geral */}
              <div className="flex-1 bg-zinc-950 p-3 md:p-4 rounded-xl md:rounded-2xl border border-zinc-800 shadow-inner flex flex-col justify-center">
                <div className="flex justify-between mb-2 items-center">
                  <span className="text-[9px] md:text-[10px] font-black text-zinc-500 uppercase tracking-widest">🔊 Volume Geral</span>
                  <span className="text-[9px] md:text-[10px] font-mono font-bold text-zinc-300 bg-zinc-800 px-2 py-0.5 md:py-1 rounded-md">{Math.round(masterVolume * 100)}%</span>
                </div>
                <input
                  type="range" min="0" max="1" step="0.01" value={masterVolume}
                  onPointerDown={() => setIsDraggingVolume(true)}
                  onPointerUp={() => { setIsDraggingVolume(false); updateVolumeRemotely('SET_CONFIG', 'volumeGeral', masterVolume); }}
                  onChange={(e) => setMasterVolume(parseFloat(e.target.value))}
                  className="w-full h-2 bg-zinc-800 rounded-lg cursor-pointer accent-emerald-500"
                />
              </div>

              {/* Instrumental */}
              <div className="flex-1 bg-zinc-950 p-3 md:p-4 rounded-xl md:rounded-2xl border border-zinc-800 shadow-inner flex flex-col justify-center">
                <div className="flex justify-between mb-2 items-center">
                  <span className="text-[9px] md:text-[10px] font-black text-zinc-500 uppercase tracking-widest">🎵 Instrumental</span>
                  <span className="text-[9px] md:text-[10px] font-mono font-bold text-zinc-300 bg-zinc-800 px-2 py-0.5 md:py-1 rounded-md">{Math.round(instVolume * 100)}%</span>
                </div>
                <input
                  type="range" min="0" max="1" step="0.01" value={instVolume}
                  onPointerDown={() => setIsDraggingVolume(true)}
                  onPointerUp={() => { setIsDraggingVolume(false); updateVolumeRemotely('SET_CONFIG', 'instVolume', instVolume); }}
                  onChange={(e) => setInstVolume(parseFloat(e.target.value))}
                  className="w-full h-2 bg-zinc-800 rounded-lg cursor-pointer accent-white"
                />
              </div>

              {/* Guia Vocal */}
              <div className={`flex-1 p-3 md:p-4 rounded-xl md:rounded-2xl border transition-all shadow-inner flex flex-col justify-center ${vocalsEnabled ? 'bg-indigo-950/20 border-indigo-900/50' : 'bg-zinc-950 border-zinc-800'}`}>
                <div className="flex justify-between mb-2 items-center">
                  <label className="flex items-center gap-2 md:gap-3 cursor-pointer group">
                    <div className="relative flex items-center justify-center">
                      <input
                        type="checkbox" checked={vocalsEnabled}
                        onChange={(e) => { setVocalsEnabled(e.target.checked); updateVolumeRemotely('SET_CONFIG', 'vocalsEnabled', e.target.checked); }}
                        className="peer appearance-none w-4 h-4 md:w-5 md:h-5 border-2 border-zinc-700 rounded-md bg-zinc-900 checked:bg-indigo-500 checked:border-indigo-500 cursor-pointer transition-colors"
                      />
                      <svg className="absolute w-2.5 h-2.5 md:w-3 md:h-3 text-white opacity-0 peer-checked:opacity-100 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                    </div>
                    <span className={`text-[9px] md:text-[10px] font-black uppercase tracking-widest transition-colors ${vocalsEnabled ? 'text-indigo-400' : 'text-zinc-600 group-hover:text-zinc-400'}`}>🎤 Guia Vocal</span>
                  </label>
                  <span className={`text-[9px] md:text-[10px] font-mono font-bold px-2 py-0.5 md:py-1 rounded-md transition-colors ${vocalsEnabled ? 'text-indigo-200 bg-indigo-900/50' : 'text-zinc-600 bg-zinc-900'}`}>{Math.round(vocVolume * 100)}%</span>
                </div>
                <input
                  type="range" min="0" max="1" step="0.01" value={vocVolume} disabled={!vocalsEnabled}
                  onPointerDown={() => setIsDraggingVolume(true)}
                  onPointerUp={() => { setIsDraggingVolume(false); updateVolumeRemotely('SET_CONFIG', 'vocVolume', vocVolume); }}
                  onChange={(e) => setVocVolume(parseFloat(e.target.value))}
                  className={`w-full h-2 rounded-lg transition-colors ${vocalsEnabled ? 'bg-zinc-800 accent-indigo-400 cursor-pointer' : 'bg-zinc-900 accent-zinc-800 opacity-50'}`}
                />
              </div>

              {/* Volume do Microfone */}
              <div className="flex-1 bg-zinc-950 p-3 md:p-4 rounded-xl md:rounded-2xl border border-zinc-800 shadow-inner flex flex-col justify-center">
                <div className="flex justify-between mb-2 items-center">
                  <span className="text-[9px] md:text-[10px] font-black text-zinc-500 uppercase tracking-widest">🎙️ Volume Mic</span>
                  <span className="text-[9px] md:text-[10px] font-mono font-bold text-zinc-300 bg-zinc-800 px-2 py-0.5 md:py-1 rounded-md">{Math.round(micVolume * 100)}%</span>
                </div>
                <input
                  type="range" min="0" max="3" step="0.05" value={micVolume}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setMicVolume(val);
                    micGainsRef.current.forEach(gain => { gain.gain.value = val; });
                  }}
                  className="w-full h-2 bg-zinc-800 rounded-lg cursor-pointer accent-amber-400"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}