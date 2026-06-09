"use client";
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { autoCorrelate, checkPitchMatch } from '../utils/audio';

// ==========================================
// MICROFONE DO CELULAR — REESTRUTURADO
// Usa funções compartilhadas de utils/audio.ts
// ==========================================

const TOLERANCIA_DIFICULDADE = 2.5;

// Função auxiliar para verificar se estamos em uma pausa instrumental de verdade
function isInstrumentalBreak(time: number, gabarito: { t: number; f: number }[] | null) {
  if (!gabarito || gabarito.length === 0) return false;

  const nextNote = gabarito.find(n => n.t >= time);
  if (!nextNote) {
    const lastNote = gabarito[gabarito.length - 1];
    return time > lastNote.t + 2.0;
  }

  // Achar nota anterior
  let prevNote = null;
  for (let i = gabarito.length - 1; i >= 0; i--) {
    if (gabarito[i].t < time) {
      prevNote = gabarito[i];
      break;
    }
  }

  if (!prevNote) {
    return nextNote.t - time > 2.0;
  }

  const gap = nextNote.t - prevNote.t;
  if (gap >= 4.0 && time >= prevNote.t + 1.5 && time <= nextNote.t - 1.0) {
    return true;
  }

  return false;
}


export default function MicrofoneCelular({ tocando, playerId, jogador, config }: { tocando: any; playerId: string; jogador?: any; config?: any }) {
  const [isListening, setIsListening] = useState(false);
  const [isHitting, setIsHitting] = useState(false);
  const [localScore, setLocalScore] = useState(0);
  const [maxScore, setMaxScore] = useState(0);
  const [songDuration, setSongDuration] = useState(0);
  const [debugInfo, setDebugInfo] = useState('Aguardando...');
  const [scorePopups, setScorePopups] = useState<number[]>([]);
  const popupIdRef = useRef(0);

  const [volumeGeral, setVolumeGeral] = useState(1);
  const [vocVolume, setVocVolume] = useState(0.5);
  const [vocalsEnabled, setVocalsEnabled] = useState(false);
  const [micEffectsEnabled, setMicEffectsEnabled] = useState(true);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const reqFrameRef = useRef<number>(0);
  const notasGabaritoRef = useRef<{ t: number; f: number }[]>([]);

  const pontosPendentesRef = useRef(0);
  const notasAlcancadasRef = useRef<Set<number>>(new Set());

  const currentSongTimeRef = useRef(0);
  const lastUpdateLocalTimeRef = useRef(0);
  const serverSyncTimestampRef = useRef(0);

  const tocandoRef = useRef(tocando);
  useEffect(() => { tocandoRef.current = tocando; }, [tocando]);

  // Sincronizar config da TV (via props, sem fetch extra)
  useEffect(() => {
    if (config) {
      if (config.volumeGeral !== undefined) setVolumeGeral(config.volumeGeral);
      if (config.vocVolume !== undefined) setVocVolume(config.vocVolume);
      if (config.vocalsEnabled !== undefined) setVocalsEnabled(config.vocalsEnabled);
      if (config.micEffectsEnabled !== undefined) setMicEffectsEnabled(config.micEffectsEnabled);
    }
  }, [config]);

  // Carregar notas do gabarito
  useEffect(() => {
    if (tocando?.instrumentalUrl) {
      const match = tocando.instrumentalUrl.match(/folder=([^&]+)/);
      if (match) {
        fetch(`/api/notas?folder=${match[1]}`)
          .then(r => r.json())
          .then(data => {
            notasGabaritoRef.current = data;
            setMaxScore(data.length);
            if (data.length > 0) setSongDuration(data[data.length - 1].t);
          })
          .catch(() => console.log("Música sem notas."));
      }
    }
  }, [tocando?.instrumentalUrl]);

  // Cronômetro invisível — estima o tempo da música sem polling
  useEffect(() => {
    if (!tocando) return;

    if (tocando.syncTimestamp !== serverSyncTimestampRef.current) {
      currentSongTimeRef.current = tocando.syncTime || 0;
      serverSyncTimestampRef.current = tocando.syncTimestamp;
      lastUpdateLocalTimeRef.current = Date.now();
    }

    const interval = setInterval(() => {
      const now = Date.now();
      const deltaSeconds = (now - lastUpdateLocalTimeRef.current) / 1000;
      lastUpdateLocalTimeRef.current = now;

      if (tocando.isPlaying !== false) {
        currentSongTimeRef.current += deltaSeconds;
        if (songDuration > 0 && currentSongTimeRef.current > songDuration + 5) {
          currentSongTimeRef.current = songDuration + 5;
        }
      }
    }, 50);

    return () => clearInterval(interval);
  }, [tocando, songDuration]);

  // Envio de pontos em lote (a cada 5s)
  useEffect(() => {
    const interval = setInterval(() => {
      if (pontosPendentesRef.current > 0 && playerId) {
        fetch('/api/fila', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ADD_SCORE', points: pontosPendentesRef.current, playerId })
        });
        pontosPendentesRef.current = 0;
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [playerId]);

  // Controle automático do microfone
  useEffect(() => {
    let active = true;

    const startMic = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setDebugInfo("⚠️ Microfone bloqueado (Requer HTTPS/Ngrok).");
        return;
      }

      try {
        setDebugInfo("Ligando microfone...");
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

        if (!active) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }

        streamRef.current = stream;

        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();

        audioCtxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);

        const dataArray = new Float32Array(analyser.frequencyBinCount);

        const gameLoop = () => {
          analyser.getFloatTimeDomainData(dataArray);
          const pitch = autoCorrelate(dataArray, ctx.sampleRate);

          let hittingNow = false;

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

                  // Pop-up animado
                  const pid = ++popupIdRef.current;
                  setScorePopups(prev => [...prev, pid]);
                  setTimeout(() => {
                    setScorePopups(prev => prev.filter(p => p !== pid));
                  }, 900);
                }
              }

              setDebugInfo(`Cante para pontuar!`);
            } else {
              if (isInstrumentalBreak(currentSongTime, notasGabaritoRef.current)) {
                setDebugInfo(`Pausa Instrumental...`);
              } else {
                setDebugInfo(`Cante para pontuar!`);
              }
            }
          } else if (pitch === -1 && tocandoRef.current?.isPlaying !== false) {
            const currentSongTime = currentSongTimeRef.current;
            if (isInstrumentalBreak(currentSongTime, notasGabaritoRef.current)) {
              setDebugInfo(`Pausa Instrumental...`);
            } else {
              setDebugInfo(`Cante para pontuar!`);
            }
          }

          setIsHitting(hittingNow);
          reqFrameRef.current = requestAnimationFrame(gameLoop);
        };

        gameLoop();
        setIsListening(true);
      } catch {
        setDebugInfo("❌ Permissão de mic negada.");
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
      setDebugInfo("Música pausada. Microfone desligado.");
    };

    if (tocando?.isPlaying !== false) {
      startMic();
    } else {
      stopMic();
    }

    return () => {
      active = false;
      stopMic();
    };
  }, [tocando?.isPlaying]);

  // Função consolidada para enviar configuração ao servidor
  const sendConfig = useCallback((updates: Record<string, any>) => {
    fetch('/api/fila', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'SET_CONFIG', ...updates })
    });
  }, []);

  const changeVolume = (val: number) => {
    setVolumeGeral(val);
    sendConfig({ volumeGeral: val });
  };

  const changeVocVolume = (val: number) => {
    setVocVolume(val);
    sendConfig({ vocVolume: val });
  };

  const toggleVocals = (enabled: boolean) => {
    setVocalsEnabled(enabled);
    sendConfig({ vocalsEnabled: enabled });
  };

  const togglePlayTV = () => {
    fetch('/api/fila', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'TOGGLE_PLAY' })
    });
  };

  const skipSong = () => {
    fetch('/api/fila', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'FINISH' })
    });
  };

  const percentage = maxScore > 0 ? Math.round((localScore / maxScore) * 100) : 0;

  return (
    <div className="fixed inset-0 z-999 bg-[#09090b] flex flex-col justify-between p-5 overflow-hidden fade-scale font-sans">
      {/* Flash verde de hit */}
      <div className={`absolute inset-0 transition-opacity duration-200 pointer-events-none ${isHitting ? 'opacity-100' : 'opacity-0'}`}
        style={{ background: 'radial-gradient(circle at center, rgba(16,185,129,0.25) 0%, transparent 70%)' }} />

      {/* Cabeçalho — música tocando */}
      <div className="relative z-10 flex flex-col gap-3 mt-2">
        <div className="flex flex-col items-center gap-1 bg-zinc-900/60 border border-zinc-800 p-4 rounded-2xl backdrop-blur-md">
          <span className="text-[9px] font-black text-emerald-500 uppercase tracking-[0.3em]">A Tocar na TV</span>
          <h2 className="text-lg font-bold text-white text-center truncate w-full px-4">{tocando?.titulo}</h2>
        </div>
      </div>

      {/* Avatar + Pontuação */}
      <div className="relative z-10 flex flex-col items-center gap-5 mt-4">
        <div className={`relative w-28 h-28 rounded-full flex items-center justify-center border-4 transition-all duration-200 ${isHitting ? 'border-emerald-400 scale-105 glow-pulse' : 'border-zinc-800 bg-zinc-900'}`}>
          <div className="w-full h-full rounded-full flex items-center justify-center text-4xl overflow-hidden bg-zinc-900">
            {jogador?.foto ? <img src={jogador.foto} className="w-full h-full object-cover" /> : '👤'}
          </div>
          {isHitting && (
            <div className="absolute -bottom-3 bg-emerald-500 text-black text-[9px] font-black uppercase tracking-widest px-3 py-1 rounded-full shadow-lg fade-scale">
              Perfeito! 🔥
            </div>
          )}
        </div>

        <h3 className="text-lg font-black text-white tracking-tight">{jogador?.nome || 'Cantor'}</h3>

        <div className="bg-zinc-900/80 border border-zinc-800 px-6 py-4 rounded-3xl flex flex-col items-center gap-2 backdrop-blur-md w-full max-w-[250px] relative overflow-hidden">
          <span className="text-[9px] font-black text-zinc-500 uppercase tracking-widest">Sua Pontuação</span>
          <div className="flex items-end gap-2 relative">
            <span className="text-4xl font-black text-emerald-400 leading-none tracking-tighter score-counter">
              {localScore}
            </span>
            <span className="text-base font-bold text-zinc-600 mb-0.5">/ {maxScore}</span>

            {/* Pop-ups de +1 */}
            {scorePopups.map(pid => (
              <span key={pid} className="absolute -top-4 right-0 text-emerald-400 font-black text-sm score-pop">+1</span>
            ))}
          </div>
          <div className="w-full bg-zinc-800 h-1.5 mt-2 rounded-full overflow-hidden">
            <div className="bg-linear-to-r from-emerald-500 to-emerald-300 h-full rounded-full transition-all duration-300" style={{ width: `${percentage}%` }}></div>
          </div>
          <p className="text-[8px] font-bold text-zinc-500 mt-1">{percentage}% de acerto</p>
          <p className="text-[8px] font-mono text-zinc-600 h-3">{debugInfo}</p>
        </div>
      </div>

      {/* Controles da TV */}
      <div className="relative z-10 flex flex-col gap-3 mt-auto mb-2">
        <div className="bg-zinc-900/80 border border-zinc-800 p-4 rounded-3xl backdrop-blur-md flex flex-col gap-2.5">
          <div className="flex justify-between items-center px-2 mb-1">
            <span className="text-[9px] font-black text-zinc-500 uppercase tracking-widest">Controle da TV</span>
            {tocando?.isPlaying === false && <span className="text-[8px] font-bold bg-amber-500/20 text-amber-500 px-2 py-0.5 rounded-full animate-pulse">PAUSADO</span>}
          </div>

          <div className="flex gap-2">
            <button onClick={togglePlayTV} className="flex-1 bg-zinc-950 border border-zinc-800 hover:border-zinc-600 py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer text-sm font-bold text-zinc-300 active:scale-95">
              {tocando?.isPlaying === false ? "▶️ Tocar" : "⏸️ Pausar"}
            </button>
            <button onClick={skipSong} className="flex-1 bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer text-sm font-bold active:scale-95">
              ⏭️ Pular
            </button>
          </div>

          <div className="flex items-center gap-3 bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
            <button onClick={() => toggleVocals(!vocalsEnabled)} className={`p-2 rounded-lg transition-colors cursor-pointer ${vocalsEnabled ? 'bg-indigo-500 text-white shadow-[0_0_10px_rgba(99,102,241,0.5)]' : 'bg-zinc-900 text-zinc-500'}`} title="Ligar/Desligar Guia">
              🎤
            </button>
            <input type="range" min="0" max="1" step="0.05" disabled={!vocalsEnabled} value={vocVolume} onChange={e => changeVocVolume(parseFloat(e.target.value))} className={`flex-1 h-1.5 rounded-full cursor-pointer ${vocalsEnabled ? 'bg-zinc-800 accent-indigo-500' : 'bg-zinc-900 accent-zinc-800 opacity-50'}`} />
          </div>

          <div className="flex items-center gap-3 bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
            <button onClick={() => sendConfig({ micEffectsEnabled: !micEffectsEnabled })} className={`p-2 rounded-lg transition-colors cursor-pointer ${micEffectsEnabled ? 'bg-emerald-500 text-white shadow-[0_0_10px_rgba(16,185,129,0.5)]' : 'bg-zinc-900 text-zinc-500'}`} title="Ligar/Desligar Efeitos">
              ✨
            </button>
            <span className={`flex-1 text-xs font-bold pl-1 cursor-pointer transition-colors ${micEffectsEnabled ? 'text-emerald-400' : 'text-zinc-500'}`} onClick={() => sendConfig({ micEffectsEnabled: !micEffectsEnabled })}>
              {micEffectsEnabled ? "Efeitos de Voz Ativos" : "Efeitos de Voz Desativados"}
            </span>
          </div>

          <div className="flex items-center gap-3 bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
            <span className="pl-2 text-zinc-500 text-sm">🔊</span>
            <input type="range" min="0" max="1" step="0.05" value={volumeGeral} onChange={e => changeVolume(parseFloat(e.target.value))} className="flex-1 h-1.5 accent-white bg-zinc-800 rounded-full cursor-pointer" />
          </div>
        </div>

        <div className={`w-full py-3 rounded-full flex items-center justify-center gap-2 transition-all duration-300 shadow-lg ${isListening ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400' : 'bg-zinc-900/50 border border-zinc-800 text-zinc-500'}`}>
          {isListening ? (
            <>
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
              <span className="font-bold text-[9px] tracking-widest uppercase">Microfone Ativo</span>
            </>
          ) : (
            <>
              <div className="w-2 h-2 rounded-full bg-zinc-600"></div>
              <span className="font-bold text-[9px] tracking-widest uppercase">Microfone Desligado</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}