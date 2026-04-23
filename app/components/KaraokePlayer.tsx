"use client";
import { useState, useRef, useEffect } from 'react';

// ==========================================
// ALGORITMOS MATEMÁTICOS (PITCH E MIDI)
// ==========================================
const noteFromPitch = (frequency: number) => {
  const noteNum = 12 * (Math.log(frequency / 440) / Math.log(2));
  return Math.round(noteNum) + 69;
};

// Algoritmo de deteção de voz com NOISE GATE
const autoCorrelate = (buf: Float32Array, sampleRate: number) => {
  let SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  
  if (rms < 0.02) return -1; 

  let r1 = 0, r2 = SIZE - 1, thres = 0.2;
  for (let i = 0; i < SIZE / 2; i++) if (Math.abs(buf[i]) < thres) { r1 = i; break; }
  for (let i = 1; i < SIZE / 2; i++) if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }

  buf = buf.subarray(r1, r2);
  SIZE = buf.length;

  let c = new Array(SIZE).fill(0);
  for (let i = 0; i < SIZE; i++) {
    for (let j = 0; j < SIZE - i; j++) c[i] = c[i] + buf[j] * buf[j + i];
  }

  let d = 0; while (c[d] > c[d + 1]) d++;
  let maxval = -1, maxpos = -1;
  for (let i = d; i < SIZE; i++) {
    if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  }
  let T0 = maxpos;
  let x1 = c[T0 - 1], x2 = c[T0], x3 = c[T0 + 1];
  let a = (x1 + x3 - 2 * x2) / 2;
  let b = (x3 - x1) / 2;
  if (a) T0 = T0 - b / (2 * a);

  return sampleRate / T0;
};

const parseLRC = (lrcString: string) => {
  const isSynced = lrcString.includes('['); 
  if (!isSynced) return [{ time: 0, text: lrcString, isPlain: true }];

  const lines = lrcString.split('\n');
  const parsed = lines.map(line => {
    const match = line.match(/\[(\d{2,}):(\d{2}\.\d{1,3})\](.*)/);
    if (match) {
      const time = parseInt(match[1]) * 60 + parseFloat(match[2]);
      return { time, text: match[3].trim(), isPlain: false };
    }
    return null;
  });
  return parsed.filter(item => item !== null && item.text !== '') as { time: number, text: string, isPlain: boolean }[];
};

const formatTime = (sec: number) => {
  if (isNaN(sec) || !isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export default function KaraokePlayer({ lrcText, instrumentalUrl, vocalsUrl, thumbnailUrl, onFinish, jogadores = [], isMicEnabled = false, playerId = "" }: any) {
  const [lyrics, setLyrics] = useState<{ time: number, text: string, isPlain?: boolean }[]>([]);
  const [currentLineIndex, setCurrentLineIndex] = useState(-1);
  
  const [currentTime, setCurrentTime] = useState(0); 
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false); 
  const [isFinished, setIsFinished] = useState(false); 
  
  const TOLERANCIA_DIFICULDADE = 2.5; 

  const [masterVolume, setMasterVolume] = useState(1.0);
  const [instVolume, setInstVolume] = useState(1.0);
  const [vocVolume, setVocVolume] = useState(0.5); 
  const [vocalsEnabled, setVocalsEnabled] = useState(false); 
  const instRef = useRef<HTMLAudioElement>(null);
  const vocRef = useRef<HTMLAudioElement>(null);

  const lastSyncRef = useRef<number>(0);
  const [visualScores, setVisualScores] = useState<any>({});
  const [maxScore, setMaxScore] = useState(0);
  const jogadoresRef = useRef<any[]>(jogadores);
  const notasGabaritoRef = useRef<{t: number, f: number}[]>([]);
  
  const audioCtxRef = useRef<AudioContext | null>(null);
  const reqFrameRef = useRef<number>(0);
  const pontosPendentesRef = useRef(0);
  const notasAlcancadasRef = useRef<Set<number>>(new Set());

  // CARREGAMENTO INICIAL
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

  useEffect(() => {
    jogadoresRef.current = jogadores;
  }, [jogadores]);

  // PLACAR SURPRESA
  useEffect(() => {
    const updateVisuals = () => {
      const scores: any = {};
      jogadoresRef.current.forEach((j: any) => { scores[j.id] = j.score; });
      setVisualScores(scores);
    };
    updateVisuals(); 
    const interval = setInterval(updateVisuals, 10000);
    return () => clearInterval(interval);
  }, []);

  // TELA DE PÓDIO
  useEffect(() => {
    if (isFinished) {
      const timer = setTimeout(() => {
        onFinish(); 
      }, 10000);
      return () => clearTimeout(timer);
    }
  }, [isFinished, onFinish]);

  // MICROFONE LOCAL DO PC
  useEffect(() => {
    if (!isMicEnabled || !isPlaying || !playerId) {
      if (reqFrameRef.current) cancelAnimationFrame(reqFrameRef.current);
      if (audioCtxRef.current?.state !== 'closed') audioCtxRef.current?.close();
      return;
    }

    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      const dataArray = new Float32Array(analyser.frequencyBinCount);

      const gameLoop = () => {
        if (!instRef.current) return;
        analyser.getFloatTimeDomainData(dataArray);
        
        const pitch = autoCorrelate(dataArray, ctx.sampleRate);
        const currTime = instRef.current.currentTime;
        
        const expectedIndex = notasGabaritoRef.current.findIndex(n => Math.abs(n.t - currTime) < 0.1);
        
        if (expectedIndex !== -1 && pitch !== -1) {
          const expected = notasGabaritoRef.current[expectedIndex];
          const expectedMidi = noteFromPitch(expected.f);
          const userMidi = noteFromPitch(pitch);
          
          let diffMidi = (userMidi - expectedMidi) % 12;
          if (diffMidi > 6) diffMidi -= 12;
          if (diffMidi < -6) diffMidi += 12;

          //console.log(`🎤 Nota Música: ${expectedMidi.toFixed(1)} | Tua Voz: ${userMidi.toFixed(1)} | Erro: ${Math.abs(diffMidi).toFixed(1)}`);

          if (Math.abs(diffMidi) <= TOLERANCIA_DIFICULDADE) {
            if (!notasAlcancadasRef.current.has(expectedIndex)) {
              notasAlcancadasRef.current.add(expectedIndex);
              pontosPendentesRef.current += 1;
            }
          }
        }
        reqFrameRef.current = requestAnimationFrame(gameLoop);
      };
      gameLoop();
    }).catch(err => console.error("Sem permissão para Microfone no PC.", err));

    return () => {
      if (reqFrameRef.current) cancelAnimationFrame(reqFrameRef.current);
    };
  }, [isPlaying, isMicEnabled, playerId]);

  useEffect(() => {
    if (!isMicEnabled || !playerId) return;
    const interval = setInterval(() => {
      if (pontosPendentesRef.current > 0) {
        fetch('/api/fila', { 
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ADD_SCORE', points: pontosPendentesRef.current, playerId }) 
        });
        pontosPendentesRef.current = 0;
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [isMicEnabled, playerId]);

  // ==========================================
  // EVENTOS NATIVOS DE ÁUDIO (SINCRONIZAÇÃO PERFEITA)
  // ==========================================
  const syncWithServer = (playingState: boolean, time: number) => {
    fetch('/api/fila', { 
      method: 'POST', 
      headers: { 'Content-Type': 'application/json' }, 
      body: JSON.stringify({ action: 'SYNC_TIME', time: time, isPlaying: playingState }) 
    })
    .then(res => res.json())
    .then(state => {
      if (state.config?.volumeGeral !== undefined && state.config.volumeGeral !== masterVolume) {
        setMasterVolume(state.config.volumeGeral);
      }
    }).catch(() => {});
    lastSyncRef.current = time;
  };

  const handlePlayEvent = () => {
    setIsPlaying(true);
    if (instRef.current) syncWithServer(true, instRef.current.currentTime);
  };

  const handlePauseEvent = () => {
    setIsPlaying(false);
    if (instRef.current) syncWithServer(false, instRef.current.currentTime);
  };

  const handleSeekedEvent = () => {
    if (instRef.current) syncWithServer(!instRef.current.paused, instRef.current.currentTime);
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

    // Sincroniza passivamente a cada 3 segundos só para garantir
    if (Math.abs(curr - lastSyncRef.current) > 3) {
      syncWithServer(true, curr);
    }

    if (lyrics.length > 0 && !lyrics[0].isPlain) {
      const nextLineIndex = lyrics.findIndex(line => line.time > curr);
      const actualIndex = nextLineIndex === -1 ? lyrics.length - 1 : nextLineIndex - 1;
      if (actualIndex !== currentLineIndex) setCurrentLineIndex(actualIndex);
    }
  };

  // CONTROLOS DE ÁUDIO
  useEffect(() => {
    if (instRef.current) instRef.current.volume = instVolume * masterVolume;
    if (vocRef.current) vocRef.current.volume = vocalsEnabled ? (vocVolume * masterVolume) : 0;
  }, [instVolume, vocVolume, masterVolume, vocalsEnabled]);

  const handleLoadedMetadata = () => {
    if (instRef.current) setDuration(instRef.current.duration);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
    if (instRef.current) instRef.current.currentTime = newTime;
    if (vocRef.current) vocRef.current.currentTime = newTime;
  };

  const handleEnded = () => {
    setIsFinished(true); 
  };

  // TELA DE PÓDIO
  if (isFinished) {
    const sortedPlayers = [...jogadoresRef.current].sort((a, b) => b.score - a.score);
    return (
      <div className="w-full max-w-[98vw] xl:max-w-[1600px] mx-auto flex flex-col items-center justify-center h-[85vh] font-sans relative bg-zinc-950 rounded-[3rem] border border-zinc-800 shadow-2xl p-12 animate-in zoom-in-95 duration-500">
        <h2 className="text-3xl font-black text-zinc-500 uppercase tracking-[0.5em] mb-16">Resultados da Música</h2>
        
        <div className="flex gap-16 items-end mb-20">
          {sortedPlayers.slice(0, 3).map((j, idx) => (
            <div key={j.id} className={`flex flex-col items-center animate-in slide-in-from-bottom duration-700 ${idx === 0 ? 'order-2 scale-125 z-10' : idx === 1 ? 'order-1' : 'order-3'}`}>
              <div className={`text-5xl mb-4 font-black ${idx === 0 ? 'text-amber-400' : idx === 1 ? 'text-zinc-300' : 'text-amber-700'}`}>
                {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}
              </div>
              <div className={`rounded-full overflow-hidden border-[6px] bg-zinc-900 ${idx === 0 ? 'w-40 h-40 border-amber-400 shadow-[0_0_60px_rgba(251,191,36,0.3)]' : idx === 1 ? 'w-28 h-28 border-zinc-300' : 'w-28 h-28 border-amber-700'}`}>
                 {j.foto ? <img src={j.foto} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-5xl">👤</div>}
              </div>
              <p className="mt-6 font-bold text-white text-2xl truncate max-w-[200px] text-center">{j.nome}</p>
              <div className="flex items-baseline gap-1 mt-2">
                <p className={`font-mono text-3xl font-black leading-none ${idx === 0 ? 'text-amber-400' : 'text-zinc-400'}`}>{j.score}</p>
                <p className="text-zinc-600 font-bold text-sm">/ {maxScore}</p>
              </div>
            </div>
          ))}
          {sortedPlayers.length === 0 && <p className="text-zinc-600 text-3xl font-bold italic mb-10">Ninguém cantou... silêncio total! 🦗</p>}
        </div>
        
        <div className="flex flex-col items-center gap-2">
           <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
           <p className="text-zinc-500 font-bold uppercase tracking-widest text-sm mt-4">A preparar próxima música...</p>
        </div>
      </div>
    );
  }

  // JOGO NORMAL
  return (
    <div className="w-full max-w-[98vw] xl:max-w-[1600px] mx-auto flex flex-col gap-6 h-[85vh] font-sans relative">
      <audio 
        ref={instRef} 
        src={instrumentalUrl} 
        autoPlay 
        onPlay={handlePlayEvent}
        onPause={handlePauseEvent}
        onSeeked={handleSeekedEvent}
        onTimeUpdate={handleTimeUpdate} 
        onLoadedMetadata={handleLoadedMetadata} 
        onEnded={handleEnded} 
      />
      <audio ref={vocRef} src={vocalsUrl} autoPlay />

      <div className="flex flex-1 gap-6 min-h-0">
        
        {/* LATERAL ESQUERDA: RANKING SURPRESA */}
        <div className="w-72 flex flex-col gap-4 py-4 overflow-y-auto custom-scrollbar shrink-0">
          <div className="flex items-center justify-between px-4">
            <h3 className="text-zinc-500 text-[10px] font-black uppercase tracking-[0.3em]">Ranking</h3>
            {isMicEnabled && <div className="text-[9px] font-bold text-emerald-500 bg-emerald-500/20 px-2 py-0.5 rounded-full">MIC DO PC LIGADO</div>}
          </div>
          
          {jogadoresRef.current.map((j: any) => (
            <div key={j.id} className="bg-zinc-900/90 border border-zinc-800 p-4 rounded-3xl flex items-center gap-4 transition-all">
              <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-emerald-500 bg-zinc-800 shrink-0">
                {j.foto ? <img src={j.foto} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-xl">👤</div>}
              </div>
              <div className="min-w-0">
                <p className="font-black text-sm truncate text-white">{j.nome}</p>
                <div className="flex items-baseline gap-1 mt-1">
                  <p className="text-emerald-400 font-mono text-2xl font-black leading-none">{visualScores[j.id] || 0}</p>
                  <p className="text-zinc-500 font-bold text-xs">/ {maxScore}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* CENTRO: PALCO PRINCIPAL DE LETRAS */}
        <div className="flex-1 bg-zinc-950/90 rounded-[3rem] border border-zinc-800 shadow-2xl flex flex-col lg:flex-row p-8 lg:p-12 relative overflow-hidden">
          <div className="flex-1 relative flex flex-col items-center justify-center overflow-hidden" style={{ WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)', maskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)' }}>
            {lyrics.length > 0 && lyrics[0].isPlain ? (
              <div className="w-full max-w-3xl h-full overflow-y-auto custom-scrollbar p-8 bg-zinc-900/50 rounded-2xl border border-zinc-800/50">
                <p className="text-zinc-300 text-2xl leading-relaxed whitespace-pre-wrap font-medium text-center">{lyrics[0].text}</p>
              </div>
            ) : (
              <div className="flex flex-col items-center w-[80%] gap-8">
                {lyrics.map((line, index) => {
                  const diff = index - currentLineIndex;
                  if (diff < -2 || diff > 3) return null;

                  let pauseIndicator = null;
                  if (diff === 1) { 
                    const prevLineTime = index > 0 ? lyrics[index - 1].time : 0;
                    const gap = line.time - prevLineTime;
                    const timeUntil = line.time - currentTime;

                    if (gap > 8 && timeUntil > 0 && currentTime > prevLineTime + 3) {
                      const progress = Math.max(0, Math.min(100, ((currentTime - (prevLineTime + 3)) / (gap - 3)) * 100));
                      pauseIndicator = (
                        <div className="w-full flex flex-col items-center my-8 opacity-80 animate-in fade-in duration-500">
                          <span className="text-zinc-500 text-xs font-black tracking-[0.4em] uppercase mb-4">Pausa Instrumental</span>
                          <div className="w-80 h-3 bg-zinc-800/80 rounded-full overflow-hidden shadow-inner">
                            <div className="h-full bg-emerald-400" style={{ width: `${progress}%`, transition: 'width 0.2s linear' }}></div>
                          </div>
                        </div>
                      );
                    }
                  }

                  const baseStyles = "text-3xl md:text-4xl lg:text-5xl font-black w-full whitespace-normal break-words tracking-tight leading-tight transition-all duration-300 ease-out origin-center transform-gpu";
                  let stateStyles = "";
                  
                  if (diff === 0) stateStyles = "text-white scale-[1.12] drop-shadow-[0_0_20px_rgba(255,255,255,0.5)] opacity-100";
                  else if (diff < 0) stateStyles = `text-zinc-500 scale-95 ${diff === -2 ? 'opacity-20' : 'opacity-60'}`;
                  else stateStyles = `text-zinc-400 scale-100 ${diff === 3 ? 'opacity-20' : diff === 2 ? 'opacity-40' : 'opacity-80 hover:opacity-100'}`;

                  return (
                    <div key={index} className="w-full flex flex-col items-center">
                      {pauseIndicator}
                      <p className={`text-center py-2 ${baseStyles} ${stateStyles}`}>{line.text}</p>
                    </div>
                  );
                })}
              </div>
            )}
            {lyrics.length === 0 && <p className="text-zinc-500 text-2xl font-bold animate-pulse absolute">Sem letra cadastrada</p>}
          </div>
        </div>
      </div>

      {/* PAINEL DE CONTROLO INFERIOR E PROGRESSO */}
      <div className="bg-zinc-900 px-8 py-6 rounded-[2.5rem] border border-zinc-800 flex flex-col gap-6 shadow-sm">
        
        <div className="flex items-center gap-4 w-full">
          <span className="text-xs font-mono font-bold text-zinc-400 w-10 text-right">{formatTime(currentTime)}</span>
          <div className="flex-1 relative flex items-center h-4 group cursor-pointer">
            <input 
              type="range" 
              min="0" max={duration || 100} value={currentTime} onChange={handleSeek} 
              className="absolute w-full h-full opacity-0 z-10 cursor-pointer" 
            />
            <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden group-hover:h-2.5 transition-all">
              <div className="h-full bg-emerald-500" style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}></div>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-zinc-400 w-10">{formatTime(duration)}</span>
        </div>

        <div className="flex flex-col xl:flex-row items-center gap-8">
          <button onClick={togglePlay} className="w-16 h-16 shrink-0 bg-white rounded-full flex items-center justify-center hover:bg-zinc-200 transition-transform hover:scale-105 active:scale-95 shadow-xl cursor-pointer">
            {isPlaying ? <svg className="w-6 h-6 text-black" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg> : <svg className="w-8 h-8 text-black ml-1" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>}
          </button>

          <div className="flex w-full gap-6 flex-col lg:flex-row">
            <div className="flex-1 bg-zinc-950 p-4 rounded-2xl border border-zinc-800 shadow-inner flex flex-col justify-center">
              <div className="flex justify-between mb-2 items-center">
                <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">🔊 Volume Geral</span>
                <span className="text-[10px] font-mono font-bold text-zinc-300 bg-zinc-800 px-2 py-1 rounded-md">{Math.round(masterVolume * 100)}%</span>
              </div>
              <input type="range" min="0" max="1" step="0.01" value={masterVolume} onChange={(e) => setMasterVolume(parseFloat(e.target.value))} className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500" />
            </div>

            <div className="flex-1 bg-zinc-950 p-4 rounded-2xl border border-zinc-800 shadow-inner flex flex-col justify-center">
              <div className="flex justify-between mb-2 items-center">
                <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">🎵 Instrumental</span>
                <span className="text-[10px] font-mono font-bold text-zinc-300 bg-zinc-800 px-2 py-1 rounded-md">{Math.round(instVolume * 100)}%</span>
              </div>
              <input type="range" min="0" max="1" step="0.01" value={instVolume} onChange={(e) => setInstVolume(parseFloat(e.target.value))} className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-white" />
            </div>

            <div className={`flex-1 p-4 rounded-2xl border transition-all shadow-inner flex flex-col justify-center ${vocalsEnabled ? 'bg-indigo-950/20 border-indigo-900/50' : 'bg-zinc-950 border-zinc-800'}`}>
              <div className="flex justify-between mb-2 items-center">
                <label className="flex items-center gap-3 cursor-pointer group">
                  <div className="relative flex items-center justify-center">
                    <input type="checkbox" checked={vocalsEnabled} onChange={(e) => setVocalsEnabled(e.target.checked)} className="peer appearance-none w-5 h-5 border-2 border-zinc-700 rounded-md bg-zinc-900 checked:bg-indigo-500 checked:border-indigo-500 cursor-pointer transition-colors" />
                    <svg className="absolute w-3 h-3 text-white opacity-0 peer-checked:opacity-100 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                  </div>
                  <span className={`text-[10px] font-black uppercase tracking-widest transition-colors ${vocalsEnabled ? 'text-indigo-400' : 'text-zinc-600 group-hover:text-zinc-400'}`}>🎤 Guia Vocal</span>
                </label>
                <span className={`text-[10px] font-mono font-bold px-2 py-1 rounded-md transition-colors ${vocalsEnabled ? 'text-indigo-200 bg-indigo-900/50' : 'text-zinc-600 bg-zinc-900'}`}>{Math.round(vocVolume * 100)}%</span>
              </div>
              <input type="range" min="0" max="1" step="0.01" value={vocVolume} disabled={!vocalsEnabled} onChange={(e) => setVocVolume(parseFloat(e.target.value))} className={`w-full h-2 rounded-lg appearance-none transition-colors ${vocalsEnabled ? 'bg-zinc-800 accent-indigo-400 cursor-pointer' : 'bg-zinc-900 accent-zinc-800 opacity-50'}`} />
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}