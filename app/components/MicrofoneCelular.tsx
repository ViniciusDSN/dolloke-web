"use client";
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { autoCorrelate, checkPitchMatch, isInstrumentalBreak, formatTime } from '../utils/audio';
import { api } from '../utils/api';
import type { FilaItem, MobilePlayer, AppConfig, NotaGabarito } from '../types';
import {
  TOLERANCIA_DIFICULDADE,
  MOBILE_SCORE_SEND_INTERVAL_MS,
  SCORE_POPUP_DURATION_MS,
  MOBILE_TIMER_INTERVAL_MS,
  LIVE_PITCH_POST_INTERVAL_MS,
  LIVE_PITCH_DELTA_THRESHOLD,
  LIVE_PITCH_BATCH_INTERVAL_MS,
  LIVE_PITCH_MAX_BATCH_SIZE,
  LIVE_PITCH_SILENCE_HOLD_MS,
} from '../constants';
import { AlertTriangle, AlertCircle, User, Flame, Play, Pause, SkipForward, Loader2 } from 'lucide-react';

// ==========================================
// MICROFONE DO CELULAR — REFATORADO
// ==========================================

interface MicrofoneCelularProps {
  tocando: FilaItem;
  playerId: string;
  jogador?: MobilePlayer | null;
  config?: AppConfig;
}

export default function MicrofoneCelular({ tocando, playerId, jogador, config }: MicrofoneCelularProps) {
  const [isListening, setIsListening] = useState(false);
  const [isHitting, setIsHitting] = useState(false);
  const [localScore, setLocalScore] = useState(0);
  const [maxScore, setMaxScore] = useState(0);
  const [songDuration, setSongDuration] = useState(0);
  const [debugInfo, setDebugInfo] = useState<React.ReactNode>('Aguardando...');
  const [scorePopups, setScorePopups] = useState<number[]>([]);
  const popupIdRef = useRef(0);

  const [volumeGeral, setVolumeGeral] = useState(1);
  const [vocVolume, setVocVolume] = useState(0.5);
  const [vocalsEnabled, setVocalsEnabled] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);
  const [localVolumeGeral, setLocalVolumeGeral] = useState(1);
  const [localVocVolume, setLocalVocVolume] = useState(0.5);
  const [isDraggingTimeline, setIsDraggingTimeline] = useState(false);
  const [localTime, setLocalTime] = useState(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const reqFrameRef = useRef<number>(0);
  const notasGabaritoRef = useRef<NotaGabarito[]>([]);

  const pontosPendentesRef = useRef(0);
  const notasAlcancadasRef = useRef<Set<number>>(new Set());

  const currentSongTimeRef = useRef(0);
  const lastUpdateLocalTimeRef = useRef(0);
  const serverSyncTimestampRef = useRef(0);

  const tocandoRef = useRef(tocando);
  useEffect(() => { tocandoRef.current = tocando; }, [tocando]);

  // Refs de controle de pitch em tempo real no celular
  const lastPostTimeRef = useRef<number>(0);
  const lastPostedPitchRef = useRef<number>(-1);
  const lastSmoothedPitchRef = useRef<number>(-1);
  const lastSilencePostRef = useRef<number>(0);
  const pitchBatchRef = useRef<Array<{ pitch: number; capturedAt: number }>>([]);
  const clockOffsetMsRef = useRef(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const requestWakeLock = useCallback(async () => {
    if (typeof document === 'undefined' || !('wakeLock' in navigator)) return;
    if (document.visibilityState !== 'visible') return;
    if (wakeLockRef.current) return;

    try {
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      sentinel.addEventListener('release', () => {
        if (wakeLockRef.current === sentinel) wakeLockRef.current = null;
      });
    } catch {
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (!wakeLockRef.current) return;

    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    try {
      await sentinel.release();
    } catch {
    }
  }, []);

  useEffect(() => {
    if (!isListening) {
      releaseWakeLock();
      return;
    }

    requestWakeLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      } else {
        releaseWakeLock();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      releaseWakeLock();
    };
  }, [isListening, requestWakeLock, releaseWakeLock]);

  const syncClockOffset = useCallback(async () => {
    const t0 = Date.now();
    try {
      const res = await fetch('/api/clock-sync');
      if (!res.ok) return;
      const data = await res.json();
      const t1 = Date.now();
      if (typeof data.serverTime !== 'number') return;
      const rtt = t1 - t0;
      clockOffsetMsRef.current = data.serverTime - (t0 + rtt / 2);
    } catch {
    }
  }, []);

  useEffect(() => {
    syncClockOffset();
    const interval = setInterval(syncClockOffset, 30000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') syncClockOffset();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [syncClockOffset]);

  const flushPitchBatch = useCallback(() => {
    if (!playerId || pitchBatchRef.current.length === 0) return;
    const samples = pitchBatchRef.current.splice(0, pitchBatchRef.current.length);
    fetch('/api/live-pitch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, samples }),
    }).catch(() => {});
  }, [playerId]);

  useEffect(() => {
    if (!isListening) return;
    const interval = setInterval(flushPitchBatch, LIVE_PITCH_BATCH_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      flushPitchBatch();
    };
  }, [isListening, flushPitchBatch]);

  // --- Sincronizar config da TV ---
  useEffect(() => {
    if (config) {
      if (config.volumeGeral !== undefined) {
        setVolumeGeral(config.volumeGeral);
        if (!isDraggingVolume) setLocalVolumeGeral(config.volumeGeral);
      }
      if (config.vocVolume !== undefined) {
        setVocVolume(config.vocVolume);
        if (!isDraggingVolume) setLocalVocVolume(config.vocVolume);
      }
      if (config.vocalsEnabled !== undefined) setVocalsEnabled(config.vocalsEnabled);
    }
  }, [config, isDraggingVolume]);

  // --- Carregar notas do gabarito ---
  useEffect(() => {
    if (tocando?.instrumentalUrl) {
      const match = tocando.instrumentalUrl.match(/folder=([^&]+)/);
      if (match) {
        api.notas.get(match[1])
          .then(data => {
            notasGabaritoRef.current = data;
            setMaxScore(data.length);
            if (data.length > 0) setSongDuration(data[data.length - 1].t);
          })
          .catch(() => console.log('Música sem notas.'));
      }
      return;
    }
    notasGabaritoRef.current = [];
    setMaxScore(0);
    setSongDuration(0);
  }, [tocando?.instrumentalUrl]);

  // --- Cronômetro local estável (com resync apenas em drift alto) ---
  useEffect(() => {
    if (!tocando) return;

    if (tocando.syncTimestamp !== serverSyncTimestampRef.current) {
      currentSongTimeRef.current = tocando.syncTime || 0;
      serverSyncTimestampRef.current = tocando.syncTimestamp || 0;
      lastUpdateLocalTimeRef.current = Date.now();
      if (!isDraggingTimeline) {
        setCurrentTime(currentSongTimeRef.current);
      }
    }

    const interval = setInterval(() => {
      const now = Date.now();
      const elapsed = Math.max(0, (now - lastUpdateLocalTimeRef.current) / 1000);
      lastUpdateLocalTimeRef.current = now;

      const syncTime = tocandoRef.current?.syncTime || 0;
      const syncTimestamp = tocandoRef.current?.syncTimestamp || 0;
      const isPlayingNow = tocandoRef.current?.isPlaying !== false;

      if (isPlayingNow) {
        currentSongTimeRef.current += elapsed;
      } else {
        currentSongTimeRef.current = syncTime;
      }

      if (isPlayingNow && syncTimestamp > 0) {
        const serverNow = now + clockOffsetMsRef.current;
        const targetTime = syncTime + Math.max(0, (serverNow - syncTimestamp) / 1000);
        const drift = targetTime - currentSongTimeRef.current;
        if (Math.abs(drift) > 0.9) {
          currentSongTimeRef.current = targetTime;
        }
      }

      if (songDuration > 0 && currentSongTimeRef.current > songDuration + 5) {
        currentSongTimeRef.current = songDuration + 5;
      }

      if (!isDraggingTimeline) {
        setCurrentTime(currentSongTimeRef.current);
      }
    }, MOBILE_TIMER_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [tocando, songDuration, isDraggingTimeline]);

  // --- Envio de pontos em lote ---
  useEffect(() => {
    const interval = setInterval(() => {
      if (pontosPendentesRef.current > 0 && playerId) {
        api.fila.send({ action: 'ADD_SCORE', points: pontosPendentesRef.current, playerId });
        pontosPendentesRef.current = 0;
      }
    }, MOBILE_SCORE_SEND_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [playerId]);

  // --- Controle do microfone ---
  useEffect(() => {
    let active = true;

    const startMic = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setDebugInfo(
          <span className="flex items-center gap-1 text-amber-500">
            <AlertTriangle className="w-3 h-3 shrink-0" /> Bloqueado
          </span>
        );
        return;
      }

      try {
        setDebugInfo('Ligando microfone...');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

        if (!active) { stream.getTracks().forEach(t => t.stop()); return; }

        streamRef.current = stream;
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();

        audioCtxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);

        const dataArray = new Float32Array(analyser.fftSize);

        const gameLoop = () => {
          analyser.getFloatTimeDomainData(dataArray);
          const rawPitch = autoCorrelate(dataArray, ctx.sampleRate);
          let pitch = rawPitch;
          if (rawPitch > 0) {
            const prevSmooth = lastSmoothedPitchRef.current;
            if (prevSmooth > 0) {
              const maxStep = 5;
              const clamped = Math.max(prevSmooth - maxStep, Math.min(prevSmooth + maxStep, rawPitch));
              pitch = prevSmooth * 0.72 + clamped * 0.28;
            }
            lastSmoothedPitchRef.current = pitch;
          } else {
            lastSmoothedPitchRef.current = -1;
          }
          let hittingNow = false;

          // Envio otimizado de pitch para TV (batch + timestamp + gate adaptativo)
          if (tocandoRef.current?.isPlaying !== false) {
            const agora = Date.now();
            const capturedAt = agora + clockOffsetMsRef.current;
            const mudouPitch = pitch !== -1 && (lastPostedPitchRef.current === -1 || Math.abs(pitch - lastPostedPitchRef.current) >= LIVE_PITCH_DELTA_THRESHOLD);
            const deveEmitirSilencio = pitch === -1 && (agora - lastSilencePostRef.current >= LIVE_PITCH_SILENCE_HOLD_MS);

            if (mudouPitch || deveEmitirSilencio || agora - lastPostTimeRef.current >= LIVE_PITCH_POST_INTERVAL_MS) {
              lastPostTimeRef.current = agora;
              lastPostedPitchRef.current = pitch;
              if (pitch === -1) lastSilencePostRef.current = agora;
              pitchBatchRef.current.push({ pitch, capturedAt });
              if (pitchBatchRef.current.length >= LIVE_PITCH_MAX_BATCH_SIZE) {
                flushPitchBatch();
              }
            }
          }

          if (pitch !== -1 && tocandoRef.current && tocandoRef.current.isPlaying !== false) {
            const currentSongTime = currentSongTimeRef.current;
            const expectedIndex = notasGabaritoRef.current.findIndex(n => Math.abs(n.t - currentSongTime) < 0.1);

            if (expectedIndex !== -1) {
              const expected = notasGabaritoRef.current[expectedIndex];
              if (checkPitchMatch(pitch, expected.f, TOLERANCIA_DIFICULDADE)) {
                hittingNow = true;
                if (!notasAlcancadasRef.current.has(expectedIndex)) {
                  notasAlcancadasRef.current.add(expectedIndex);
                  pontosPendentesRef.current += 1;
                  setLocalScore(prev => prev + 1);

                  const pid = ++popupIdRef.current;
                  setScorePopups(prev => [...prev, pid]);
                  setTimeout(() => {
                    setScorePopups(prev => prev.filter(p => p !== pid));
                  }, SCORE_POPUP_DURATION_MS);
                }
              }
              setDebugInfo('Cante para pontuar!');
            } else {
              setDebugInfo(
                isInstrumentalBreak(currentSongTime, notasGabaritoRef.current)
                  ? 'Pausa Instrumental...'
                  : 'Cante para pontuar!',
              );
            }
          } else if (pitch === -1 && tocandoRef.current?.isPlaying !== false) {
            const currentSongTime = currentSongTimeRef.current;
            setDebugInfo(
              isInstrumentalBreak(currentSongTime, notasGabaritoRef.current)
                ? 'Pausa Instrumental...'
                : 'Cante para pontuar!',
            );
          }

          setIsHitting(hittingNow);
          reqFrameRef.current = requestAnimationFrame(gameLoop);
        };

        gameLoop();
        setIsListening(true);
      } catch {
        setDebugInfo(
          <span className="flex items-center gap-1 text-red-500">
            <AlertCircle className="w-3 h-3 shrink-0" /> Sem Permissão
          </span>
        );
      }
    };

    const stopMic = () => {
      if (reqFrameRef.current) cancelAnimationFrame(reqFrameRef.current);
      reqFrameRef.current = 0;
      if (audioCtxRef.current?.state !== 'closed') audioCtxRef.current?.close();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
      setIsListening(false);
      setIsHitting(false);
      lastPostedPitchRef.current = -1;
      lastSmoothedPitchRef.current = -1;
      lastSilencePostRef.current = 0;
      pitchBatchRef.current = [];
      setDebugInfo('Música pausada. Microfone desligado.');
    };

    if (tocando?.isPlaying !== false) {
      startMic();
    } else {
      stopMic();
    }

    return () => { active = false; stopMic(); };
  }, [tocando?.isPlaying]);

  // --- Função consolidada de config ---
  const sendConfig = useCallback((updates: Record<string, unknown>) => {
    api.fila.send({ action: 'SET_CONFIG', ...updates });
  }, []);

  const handleCommitVolumeGeral = (val: number) => {
    setIsDraggingVolume(false);
    setVolumeGeral(val);
    sendConfig({ volumeGeral: val });
  };

  const handleCommitVocVolume = (val: number) => {
    setIsDraggingVolume(false);
    setVocVolume(val);
    sendConfig({ vocVolume: val });
  };

  const toggleVocals = (enabled: boolean) => { setVocalsEnabled(enabled); sendConfig({ vocalsEnabled: enabled }); };
  const togglePlayTV = () => { api.fila.send({ action: 'TOGGLE_PLAY' }); };
  const skipSong = () => { api.fila.send({ action: 'FINISH' }); };

  const percentage = maxScore > 0 ? Math.round((localScore / maxScore) * 100) : 0;

  return (
    <div className="min-h-screen bg-[#09090b] flex flex-col justify-start gap-4 p-4 overflow-y-auto font-sans relative">
      {/* Flash verde de hit */}
      <div
        className={`absolute inset-0 transition-opacity duration-200 pointer-events-none ${isHitting ? 'opacity-100' : 'opacity-0'}`}
        style={{ background: 'radial-gradient(circle at center, rgba(16,185,129,0.25) 0%, transparent 70%)' }}
      />

      {/* Cabeçalho com Capa & Vinil Giratório */}
      <div className="relative z-10 flex flex-col gap-3 mt-1 shrink-0">
        <div className="flex flex-col items-center gap-3 bg-zinc-900/60 border border-zinc-800 p-4 rounded-2xl backdrop-blur-md">
          <span className="text-[8px] font-black text-emerald-500 uppercase tracking-[0.3em] mb-0.5">A Tocar</span>
          
          <div className="relative w-40 h-20 flex items-center justify-center overflow-hidden">
            {/* Capa */}
            <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-zinc-800 shadow-2xl z-10 bg-zinc-950 shrink-0">
              {tocando?.thumbnailUrl ? (
                <img src={tocando.thumbnailUrl} className="w-full h-full object-cover" alt="Capa" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-650 bg-zinc-950 font-black text-[9px] tracking-wider">DOLLOKE</div>
              )}
            </div>

            {/* Disco de Vinil Girando */}
            <div 
              className={`absolute left-[54%] w-18 h-18 rounded-full bg-zinc-950 border border-zinc-800/80 shadow-md flex items-center justify-center z-0 transition-transform duration-500 animate-vinyl ${tocando?.isPlaying === false ? 'animate-vinyl-paused' : ''}`}
            >
              {/* Ranhuras */}
              <div className="absolute inset-1.5 rounded-full border border-zinc-800/20 opacity-40"></div>
              <div className="absolute inset-3.5 rounded-full border border-zinc-800/20 opacity-40"></div>
              <div className="absolute inset-5.5 rounded-full border border-zinc-800/20 opacity-40"></div>
              {/* Selo */}
              <div className="w-6 h-6 rounded-full bg-zinc-850 border border-zinc-950 overflow-hidden flex items-center justify-center">
                {tocando?.thumbnailUrl ? (
                  <img src={tocando.thumbnailUrl} className="w-full h-full object-cover rounded-full" alt="Label" />
                ) : (
                  <div className="w-full h-full bg-zinc-900 rounded-full"></div>
                )}
              </div>
              <div className="absolute w-1.5 h-1.5 rounded-full bg-black border border-zinc-900"></div>
            </div>
          </div>

          <div className="text-center w-full">
            <h2 className="text-sm font-black text-white truncate px-2">{tocando?.titulo}</h2>
          </div>
        </div>
      </div>


      {/* Avatar + Pontuação */}
      <div className="relative z-10 flex flex-col items-center gap-3 my-2">
        <div className={`relative w-20 h-20 rounded-full flex items-center justify-center border-4 transition-all duration-200 ${isHitting ? 'border-emerald-400 scale-105 glow-pulse' : 'border-zinc-800 bg-zinc-900'}`}>
          <div className="w-full h-full rounded-full flex items-center justify-center overflow-hidden bg-zinc-900">
            {jogador?.foto ? <img src={jogador.foto} className="w-full h-full object-cover" /> : <User className="w-8 h-8 text-zinc-500" />}
          </div>
          {isHitting && (
            <div className="absolute -bottom-2 bg-emerald-500 text-black text-[8px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full shadow-lg flex items-center gap-0.5 justify-center z-10">
              Perfeito! <Flame className="w-2.5 h-2.5 text-black shrink-0" />
            </div>
          )}
        </div>

        <h3 className="text-sm font-black text-white tracking-tight leading-none">{jogador?.nome || 'Cantor'}</h3>

        <div className="bg-zinc-900/60 border border-zinc-800/80 px-4 py-2.5 rounded-2xl flex flex-col items-center gap-1.5 backdrop-blur-md w-full max-w-[220px] relative overflow-hidden">
          <span className="text-[8px] font-black text-zinc-500 uppercase tracking-widest leading-none">Sua Pontuação</span>
          <div className="flex items-end gap-1.5 relative leading-none">
            <span className="text-2xl font-black text-emerald-400 leading-none tracking-tighter score-counter">{localScore}</span>
            <span className="text-xs font-bold text-zinc-650 mb-0.5">/ {maxScore}</span>
            {scorePopups.map(pid => (
              <span key={pid} className="absolute -top-3 right-0 text-emerald-400 font-black text-xs score-pop">+1</span>
            ))}
          </div>
          <div className="w-full bg-zinc-950 h-1 rounded-full overflow-hidden">
            <div className="bg-linear-to-r from-emerald-500 to-emerald-300 h-full rounded-full transition-all duration-300" style={{ width: `${percentage}%` }} />
          </div>
          <div className="flex justify-between w-full text-[8px] font-bold text-zinc-500 px-1 mt-0.5 leading-none">
            <span>{percentage}% de acerto</span>
            <span className="font-mono text-zinc-650 truncate max-w-[100px]">{debugInfo}</span>
          </div>
        </div>
      </div>

      {/* Controles do PC/TV */}
      <div className="relative z-10 flex flex-col gap-2.5 mt-2 mb-1">
        <div className="bg-zinc-900/60 border border-zinc-800/80 p-3.5 rounded-2xl backdrop-blur-md flex flex-col gap-2">
          
          <div className="flex justify-between items-center px-1">
            <span className="text-[8px] font-black text-zinc-500 uppercase tracking-widest">Controles do Karaokê</span>
            {tocando?.isPlaying === false && (
              <span className="text-[7px] font-black bg-amber-500/10 border border-amber-500/20 text-amber-500 px-1.5 py-0.5 rounded-md animate-pulse">PAUSADO</span>
            )}
          </div>

          {/* Timeline de Progresso da Música */}
          <div className="flex items-center gap-2.5 bg-zinc-950 px-2.5 py-1.5 rounded-xl border border-zinc-800/80 h-9">
            <span className="text-[9px] font-mono font-bold text-zinc-400 shrink-0">
              {formatTime(isDraggingTimeline ? localTime : currentTime)} / {formatTime(songDuration)}
            </span>
            <div className="flex-1 relative flex items-center h-3 cursor-pointer group">
              <input 
                type="range" 
                min="0" 
                max={songDuration || 100} 
                value={isDraggingTimeline ? localTime : currentTime} 
                onPointerDown={() => {
                  setIsDraggingTimeline(true);
                  setLocalTime(currentTime);
                }}
                onChange={e => {
                  setLocalTime(parseFloat(e.target.value));
                }} 
                onPointerUp={e => {
                  const newTime = parseFloat(e.currentTarget.value);
                  setIsDraggingTimeline(false);
                  setCurrentTime(newTime);
                  currentSongTimeRef.current = newTime;
                  api.fila.send({ action: 'SYNC_TIME', time: newTime, isPlaying: tocando?.isPlaying !== false }).catch(() => {});
                }}
                onTouchEnd={e => {
                  const newTime = parseFloat(e.currentTarget.value);
                  setIsDraggingTimeline(false);
                  setCurrentTime(newTime);
                  currentSongTimeRef.current = newTime;
                  api.fila.send({ action: 'SYNC_TIME', time: newTime, isPlaying: tocando?.isPlaying !== false }).catch(() => {});
                }}
                className="absolute w-full h-full opacity-0 z-10 cursor-pointer" 
              />
              <div className="w-full bg-zinc-800 h-1 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-emerald-500 rounded-full" 
                  style={{ width: `${songDuration ? ((isDraggingTimeline ? localTime : currentTime) / songDuration) * 100 : 0}%` }} 
                />
              </div>
            </div>
          </div>

          {/* Botões Tocar/Pausar e Pular */}
          <div className="flex gap-2">
            {(() => {
              const isWaitingStart = currentTime === 0 && tocando?.isPlaying === false;
              return (
                <button 
                  onClick={togglePlayTV} 
                  disabled={isWaitingStart}
                  className={`flex-1 py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer font-black text-[10px] uppercase tracking-wider active:scale-95 ${isWaitingStart ? 'bg-zinc-900 text-zinc-600 border border-zinc-800/50 cursor-not-allowed opacity-50' : tocando?.isPlaying === false ? 'bg-emerald-500 text-black shadow-[0_0_10px_rgba(16,185,129,0.3)]' : 'bg-zinc-950 border border-zinc-800 text-zinc-300'}`}
                >
                  {isWaitingStart ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Preparando...
                    </>
                  ) : tocando?.isPlaying === false ? (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Tocar
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5 fill-current" />
                      Pausar
                    </>
                  )}
                </button>
              );
            })()}

            <button 
              onClick={skipSong} 
              className="flex-1 bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500 hover:text-white py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer font-black text-[10px] uppercase tracking-wider active:scale-95"
            >
              <SkipForward className="w-3.5 h-3.5 fill-current" />
              Pular
            </button>
          </div>

          {/* Caixas de Seleção Premium (idênticas ao PC) */}
          <div className="flex flex-col gap-2 mt-1">
            
            {/* Guia Vocal Custom Premium */}
            <div className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border h-9 transition-all duration-300 hover:bg-zinc-900/60 ${vocalsEnabled ? 'bg-indigo-950/20 border-indigo-900/40 shadow-[inset_0_0_8px_rgba(99,102,241,0.05)]' : 'bg-zinc-950 border-zinc-800'}`}>
              <label className="flex shrink-0 items-center gap-2 cursor-pointer select-none">
                <div className="relative flex items-center justify-center shrink-0">
                  <input 
                    type="checkbox" 
                    checked={vocalsEnabled} 
                    onChange={e => toggleVocals(e.target.checked)} 
                    className="sr-only" 
                  />
                  <div className={`w-4.5 h-4.5 rounded-md flex items-center justify-center border transition-all duration-300 ${vocalsEnabled ? 'bg-indigo-500 border-indigo-400 shadow-[0_0_8px_rgba(99,102,241,0.4)] scale-105' : 'bg-zinc-900 border-zinc-700 hover:border-zinc-500'}`}>
                    <svg className={`w-2.5 h-2.5 text-white transition-all duration-300 ${vocalsEnabled ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                </div>
                <span className={`text-[9px] font-black uppercase tracking-wider transition-colors duration-300 ${vocalsEnabled ? 'text-indigo-400' : 'text-zinc-500'}`}>Guia</span>
              </label>
              <input 
                type="range" 
                min="0" 
                max="1" 
                step="0.05" 
                disabled={!vocalsEnabled}
                value={isDraggingVolume ? localVocVolume : vocVolume} 
                onPointerDown={() => {
                  setIsDraggingVolume(true);
                  setLocalVocVolume(vocVolume);
                }}
                onChange={e => setLocalVocVolume(parseFloat(e.currentTarget.value))}
                onPointerUp={e => handleCommitVocVolume(parseFloat(e.currentTarget.value))}
                onTouchEnd={e => handleCommitVocVolume(parseFloat(e.currentTarget.value))}
                className={`flex-1 h-1 transition-opacity ${vocalsEnabled ? 'accent-indigo-400 cursor-pointer opacity-100' : 'accent-zinc-800 opacity-30 pointer-events-none'}`} 
              />
              <span className={`text-[9px] font-mono font-bold w-8 transition-colors duration-300 ${vocalsEnabled ? 'text-indigo-200' : 'text-zinc-600'}`}>{Math.round((isDraggingVolume ? localVocVolume : vocVolume) * 100)}%</span>
            </div>


            {/* Volume Geral Slider */}
            <div className="flex items-center gap-2.5 bg-zinc-950 px-3 py-2 rounded-xl border border-zinc-800 h-9">
              <span className="text-[9px] font-black text-zinc-500 uppercase tracking-wider">Geral</span>
              <input 
                type="range" 
                min="0" 
                max="1" 
                step="0.05"
                value={isDraggingVolume ? localVolumeGeral : volumeGeral} 
                onPointerDown={() => {
                  setIsDraggingVolume(true);
                  setLocalVolumeGeral(volumeGeral);
                }}
                onChange={e => setLocalVolumeGeral(parseFloat(e.currentTarget.value))}
                onPointerUp={e => handleCommitVolumeGeral(parseFloat(e.currentTarget.value))}
                onTouchEnd={e => handleCommitVolumeGeral(parseFloat(e.currentTarget.value))}
                className="flex-1 h-1 accent-emerald-500 cursor-pointer" 
              />
              <span className="text-[9px] font-mono font-bold text-zinc-300 w-8">{Math.round((isDraggingVolume ? localVolumeGeral : volumeGeral) * 100)}%</span>
            </div>
            
          </div>
        </div>

        <div className={`w-full py-2.5 rounded-full flex items-center justify-center gap-2 transition-all duration-300 shadow-lg ${isListening ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400' : 'bg-zinc-900/50 border border-zinc-800 text-zinc-500'}`}>
          {isListening ? (
            <>
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-bold text-[8px] tracking-widest uppercase">Microfone Ativo</span>
            </>
          ) : (
            <>
              <div className="w-1.5 h-1.5 rounded-full bg-zinc-650" />
              <span className="font-bold text-[8px] tracking-widest uppercase">Microfone Desligado</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}