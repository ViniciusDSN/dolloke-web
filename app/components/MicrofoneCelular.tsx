"use client";
import { useState, useRef, useEffect } from 'react';

// ==========================================
// MATEMÁTICA MUSICAL E PITCH
// ==========================================
const noteFromPitch = (frequency: number) => {
  const noteNum = 12 * (Math.log(frequency / 440) / Math.log(2));
  return Math.round(noteNum) + 69;
};

// Algoritmo com NOISE GATE (rms < 0.05)
const autoCorrelate = (buf: Float32Array, sampleRate: number) => {
  let SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  
  if (rms < 0.05) return -1; 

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

const formatTime = (sec: number) => {
  if (isNaN(sec) || !isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export default function MicrofoneCelular({ tocando, playerId, jogador }: { tocando: any, playerId: string, jogador?: any }) {
  const [isListening, setIsListening] = useState(false);
  const [isHitting, setIsHitting] = useState(false);
  const [localScore, setLocalScore] = useState(0);
  const [maxScore, setMaxScore] = useState(0);
  const [songDuration, setSongDuration] = useState(0);
  const [localCurrentTime, setLocalCurrentTime] = useState(0);
  const [volumeGeral, setVolumeGeral] = useState(1);
  const [debugInfo, setDebugInfo] = useState('');
  
  const TOLERANCIA_DIFICULDADE = 2.5;

  const audioCtxRef = useRef<AudioContext | null>(null);
  const reqFrameRef = useRef<number>(0);
  const notasGabaritoRef = useRef<{t: number, f: number}[]>([]);
  
  const pontosPendentesRef = useRef(0);
  const notasAlcancadasRef = useRef<Set<number>>(new Set());

  // ==========================================
  // O CRONOMETRO CEGO (À PROVA DE RELÓGIOS ERRADOS)
  // ==========================================
  const currentSongTimeRef = useRef(0);
  const lastUpdateLocalTimeRef = useRef(0);
  const serverSyncTimestampRef = useRef(0);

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
  }, [tocando]);

  useEffect(() => {
    if (!tocando) return;

    // 1. O Servidor mandou um pacote novo? (Play, Pause, ou check de 3s)
    if (tocando.syncTimestamp !== serverSyncTimestampRef.current) {
      currentSongTimeRef.current = tocando.syncTime || 0;
      serverSyncTimestampRef.current = tocando.syncTimestamp;
      lastUpdateLocalTimeRef.current = Date.now(); // Usamos o relógio do telemóvel apenas para calcular a diferença de milissegundos
    }

    const interval = setInterval(() => {
      const now = Date.now();
      // Diferença de tempo puramente local (ex: passaram-se 50ms)
      const deltaSeconds = (now - lastUpdateLocalTimeRef.current) / 1000;
      lastUpdateLocalTimeRef.current = now;

      // Só avança o cronómetro do jogo se a TV não estiver pausada
      if (tocando.isPlaying !== false) {
        currentSongTimeRef.current += deltaSeconds;
        
        if (songDuration > 0 && currentSongTimeRef.current > songDuration + 5) {
          currentSongTimeRef.current = songDuration + 5;
        }
      }
      
      // Atualiza a barra visual
      setLocalCurrentTime(currentSongTimeRef.current);
    }, 50); // 50ms deixa a barra mais suave

    return () => clearInterval(interval);
  }, [tocando, songDuration]);

  // Envio de pontos em Lote
  useEffect(() => {
    const interval = setInterval(() => {
      if (pontosPendentesRef.current > 0 && playerId) {
        fetch('/api/fila', { 
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ADD_SCORE', points: pontosPendentesRef.current, playerId }) 
        });
        pontosPendentesRef.current = 0;
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [playerId]);

  const changeVolume = (val: number) => {
    setVolumeGeral(val);
    fetch('/api/fila', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'SET_VOLUME', volume: val }) });
  };

  const toggleMic = async () => {
    if (isListening) {
      if (reqFrameRef.current) cancelAnimationFrame(reqFrameRef.current);
      if (audioCtxRef.current?.state !== 'closed') audioCtxRef.current?.close();
      setIsListening(false);
      setIsHitting(false);
      setDebugInfo('');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert("⚠️ O seu navegador bloqueou o microfone porque a ligação não é segura (HTTP).\n\nPara jogar no telemóvel, certifique-se de que está a usar o link HTTPS do Ngrok!");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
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

        if (pitch !== -1 && tocando) {
          // Lemos diretamente da referência matemática para precisão absoluta!
          const currentSongTime = currentSongTimeRef.current;

          const expectedIndex = notasGabaritoRef.current.findIndex(n => Math.abs(n.t - currentSongTime) < 0.1);
          
          if (expectedIndex !== -1) {
            const expected = notasGabaritoRef.current[expectedIndex];
            const expectedMidi = noteFromPitch(expected.f);
            const userMidi = noteFromPitch(pitch);
            
            let diffMidi = (userMidi - expectedMidi) % 12;
            if (diffMidi > 6) diffMidi -= 12;
            if (diffMidi < -6) diffMidi += 12;

            setDebugInfo(`Alvo: ${expectedMidi.toFixed(0)} | Voz: ${userMidi.toFixed(0)} | Erro: ${Math.abs(diffMidi).toFixed(1)}`);

            // Se a música pausou, não somamos pontos
            if (Math.abs(diffMidi) <= TOLERANCIA_DIFICULDADE && tocando.isPlaying !== false) {
              hittingNow = true;
              
              if (!notasAlcancadasRef.current.has(expectedIndex)) {
                notasAlcancadasRef.current.add(expectedIndex);
                pontosPendentesRef.current += 1;
                setLocalScore(prev => prev + 1);
              }
            }
          } else {
             setDebugInfo(`Instrumental / Pausa na música...`);
          }
        } else if (pitch === -1) {
          setDebugInfo(`Cante mais alto!`);
        }

        setIsHitting(hittingNow);
        reqFrameRef.current = requestAnimationFrame(gameLoop);
      };

      gameLoop();
      setIsListening(true);
    } catch (err: any) {
      alert("❌ O acesso ao microfone foi negado ou bloqueado.");
    }
  };

  const percentage = maxScore > 0 ? Math.round((localScore / maxScore) * 100) : 0;
  const progressPercentage = songDuration > 0 ? Math.min(100, (localCurrentTime / songDuration) * 100) : 0;

  return (
    <div className="fixed inset-0 z-[999] bg-[#09090b] flex flex-col justify-between p-6 overflow-hidden animate-in fade-in zoom-in-95 duration-500 font-sans">
      <div className={`absolute inset-0 bg-emerald-500/20 transition-opacity duration-300 pointer-events-none ${isHitting ? 'opacity-100' : 'opacity-0'}`}></div>
      
      <div className="relative z-10 flex flex-col gap-4 mt-2">
        <div className="flex flex-col items-center gap-1 bg-zinc-900/60 border border-zinc-800 p-4 rounded-3xl backdrop-blur-md">
          <span className="text-[10px] font-black text-emerald-500 uppercase tracking-[0.3em]">Em Palco</span>
          <h2 className="text-xl font-bold text-white text-center truncate w-full px-4">{tocando?.titulo}</h2>
        </div>
        
        <div className="flex items-center gap-3 w-full px-2">
          <span className="text-[10px] font-mono font-bold text-zinc-500 w-8">{formatTime(localCurrentTime)}</span>
          <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div className={`h-full transition-all duration-75 ease-linear ${tocando?.isPlaying === false ? 'bg-amber-500' : 'bg-indigo-500'}`} style={{ width: `${progressPercentage}%` }}></div>
          </div>
          <span className="text-[10px] font-mono font-bold text-zinc-500 w-8 text-right">{formatTime(songDuration)}</span>
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-center gap-6">
        <div className={`relative w-40 h-40 rounded-full flex items-center justify-center border-4 transition-all duration-300 ${isHitting ? 'border-emerald-400 scale-105 shadow-[0_0_50px_rgba(52,211,153,0.4)]' : 'border-zinc-800 bg-zinc-900'}`}>
          <div className="w-full h-full rounded-full flex items-center justify-center text-6xl overflow-hidden bg-zinc-900">
            {jogador?.foto ? <img src={jogador.foto} className="w-full h-full object-cover" /> : '👤'}
          </div>
          {isHitting && (
            <div className="absolute -bottom-4 bg-emerald-500 text-black text-xs font-black uppercase tracking-widest px-4 py-1 rounded-full shadow-lg">
              Perfeito! 🔥
            </div>
          )}
        </div>
        
        <h3 className="text-2xl font-black text-white tracking-tight">{jogador?.nome || 'Cantor'}</h3>

        <div className="bg-zinc-900/80 border border-zinc-800 px-10 py-6 rounded-[2.5rem] flex flex-col items-center gap-2 backdrop-blur-md w-full max-w-xs">
          <span className="text-xs font-black text-zinc-500 uppercase tracking-widest">Sua Pontuação</span>
          <div className="flex items-end gap-2">
            <span className="text-6xl font-black text-emerald-400 leading-none tracking-tighter">{localScore}</span>
            <span className="text-xl font-bold text-zinc-600 mb-1">/ {maxScore}</span>
          </div>
          <div className="w-full bg-zinc-800 h-2 mt-4 rounded-full overflow-hidden">
            <div className="bg-emerald-400 h-full transition-all duration-300" style={{ width: `${percentage}%` }}></div>
          </div>
          {isListening && <p className="text-[10px] font-mono text-zinc-500 mt-4 h-4">{debugInfo}</p>}
        </div>
      </div>

      <div className="relative z-10 flex flex-col gap-5 mb-2">
        <div className="bg-zinc-900/60 p-5 rounded-3xl border border-zinc-800 backdrop-blur-md">
          <div className="flex justify-between mb-2 items-center">
            <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Volume da TV</span>
            <span className="text-[10px] font-mono font-bold text-white bg-zinc-800 px-2 py-1 rounded">{Math.round(volumeGeral * 100)}%</span>
          </div>
          <input 
            type="range" min="0" max="1" step="0.05" 
            value={volumeGeral} 
            onChange={(e) => changeVolume(parseFloat(e.target.value))} 
            className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-white" 
          />
        </div>

        <button 
          onClick={toggleMic}
          className={`w-full py-6 rounded-full flex items-center justify-center gap-3 transition-all duration-300 shadow-2xl cursor-pointer ${isListening ? 'bg-zinc-900 border-2 border-emerald-500 text-emerald-400' : 'bg-indigo-600 text-white hover:scale-[1.02] active:scale-95 shadow-[0_10px_30px_rgba(79,70,229,0.3)]'}`}
        >
          <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5-3c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/></svg>
          <span className="font-black text-xl tracking-widest">{isListening ? 'A CAPTAR VOZ...' : 'ATIVAR MICROFONE'}</span>
        </button>
      </div>
    </div>
  );
}