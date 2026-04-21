"use client";
import { useState, useRef, useEffect } from 'react';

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

export default function KaraokePlayer({ lrcText, instrumentalUrl, vocalsUrl, thumbnailUrl, onFinish }: { lrcText: string, instrumentalUrl: string, vocalsUrl: string, thumbnailUrl?: string, onFinish: () => void }) {
  const [lyrics, setLyrics] = useState<{ time: number, text: string, isPlain?: boolean }[]>([]);
  const [currentLineIndex, setCurrentLineIndex] = useState(-1);
  const [currentTime, setCurrentTime] = useState(0); 
  const [isPlaying, setIsPlaying] = useState(false);
  
  const [masterVolume, setMasterVolume] = useState(1.0);
  const [instVolume, setInstVolume] = useState(1.0);
  const [vocVolume, setVocVolume] = useState(0.5); 
  const [vocalsEnabled, setVocalsEnabled] = useState(false); 

  const instRef = useRef<HTMLAudioElement>(null);
  const vocRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (lrcText) setLyrics(parseLRC(lrcText));
  }, [lrcText]);

  useEffect(() => {
    if (instRef.current) instRef.current.volume = instVolume * masterVolume;
    if (vocRef.current) vocRef.current.volume = vocalsEnabled ? (vocVolume * masterVolume) : 0;
  }, [instVolume, vocVolume, masterVolume, vocalsEnabled]);

  const togglePlay = () => {
    if (isPlaying) {
      instRef.current?.pause();
      vocRef.current?.pause();
    } else {
      if (vocRef.current && instRef.current) {
        vocRef.current.currentTime = instRef.current.currentTime;
      }
      instRef.current?.play();
      vocRef.current?.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleTimeUpdate = () => {
    if (!instRef.current) return;
    const curr = instRef.current.currentTime;
    setCurrentTime(curr); 
    
    if (instRef.current.duration && curr >= instRef.current.duration - 1) onFinish();

    if (lyrics.length > 0 && !lyrics[0].isPlain) {
      const nextLineIndex = lyrics.findIndex(line => line.time > curr);
      const actualIndex = nextLineIndex === -1 ? lyrics.length - 1 : nextLineIndex - 1;
      if (actualIndex !== currentLineIndex) setCurrentLineIndex(actualIndex);
    }
  };

  return (
    <div className="w-full max-w-[95vw] xl:max-w-[1600px] mx-auto flex flex-col gap-10 font-sans pb-8">
      <audio ref={instRef} src={instrumentalUrl} onTimeUpdate={handleTimeUpdate} />
      <audio ref={vocRef} src={vocalsUrl} />

      {/* PALCO PRINCIPAL */}
      <div className="h-[75vh] bg-zinc-950/90 rounded-[3rem] border border-zinc-800 shadow-2xl flex flex-col lg:flex-row p-8 lg:p-12 relative">
        
        {/* LADO ESQUERDO: LETRAS */}
        <div 
          className="flex-1 relative flex flex-col items-center justify-center overflow-hidden"
          style={{ WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)', maskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)' }}
        >
          {lyrics.length > 0 && lyrics[0].isPlain ? (
            <div className="w-full max-w-3xl h-full overflow-y-auto custom-scrollbar p-8 bg-zinc-900/50 rounded-2xl border border-zinc-800/50">
              <p className="text-zinc-300 text-2xl leading-relaxed whitespace-pre-wrap font-medium text-center">{lyrics[0].text}</p>
            </div>
          ) : (
            // CAIXA DE TEXTO COM MARGEM DE SEGURANÇA (w-[80%]) PARA EVITAR CORTES LATERAIS NO ZOOM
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

                // FONT-BLACK DEFINIDO NA BASE: Impede o reflow (pulo de linha) quando a linha vira a "atual"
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

        {/* LADO DIREITO: CAPA E VINIL GIGANTES */}
        <div className="hidden lg:flex w-[500px] shrink-0 items-center justify-center relative">
          
          <div className={`absolute z-10 transition-all duration-1000 ease-in-out ${isPlaying ? 'translate-x-40' : 'translate-x-0 opacity-0'}`}>
            <div className={`w-96 h-96 bg-zinc-950 rounded-full shadow-[0_0_40px_rgba(0,0,0,0.8)] border border-zinc-800 flex items-center justify-center relative overflow-hidden ${isPlaying ? 'animate-spin [animation-duration:4s]' : ''}`}>
              <div className="absolute inset-3 rounded-full border border-zinc-800/30"></div>
              <div className="absolute inset-8 rounded-full border border-zinc-800/30"></div>
              <div className="absolute inset-14 rounded-full border border-zinc-800/30"></div>
              <div className="absolute inset-20 rounded-full border border-zinc-800/30"></div>
              
              <div className="w-32 h-32 rounded-full overflow-hidden border-[6px] border-zinc-900 z-10 flex items-center justify-center relative bg-black">
                {thumbnailUrl ? <img src={thumbnailUrl} className="w-full h-full object-cover" alt="Selo" /> : <div className="w-full h-full bg-zinc-800"></div>}
                <div className="absolute w-4 h-4 bg-zinc-950 rounded-full border border-zinc-700/50"></div>
              </div>
            </div>
          </div>

          <div className="relative z-20 w-96 h-96 rounded-2xl overflow-hidden shadow-2xl border border-zinc-700/50 bg-black flex items-center justify-center">
            {thumbnailUrl ? <img src={thumbnailUrl} className="w-full h-full object-cover" alt="Capa" /> : <span className="text-6xl text-zinc-700">🎵</span>}
            <div className="absolute inset-0 bg-gradient-to-tr from-black/20 to-transparent pointer-events-none"></div>
          </div>
        </div>
      </div>

      {/* PAINEL DE CONTROLE GIGANTE */}
      <div className="bg-zinc-900 p-8 rounded-[3rem] border border-zinc-800 flex flex-col xl:flex-row items-center gap-10 shadow-sm">
        <button onClick={togglePlay} className="w-24 h-24 shrink-0 bg-white rounded-full flex items-center justify-center hover:bg-zinc-200 transition-transform hover:scale-105 active:scale-95 shadow-xl cursor-pointer">
          {isPlaying ? <svg className="w-10 h-10 text-black" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg> : <svg className="w-12 h-12 text-black ml-2" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>}
        </button>

        <div className="flex w-full gap-8 flex-col lg:flex-row">
          
          <div className="flex-1 bg-zinc-950 p-6 rounded-3xl border border-zinc-800 shadow-inner flex flex-col justify-center">
            <div className="flex justify-between mb-4 items-center">
              <span className="text-sm font-black text-zinc-500 uppercase tracking-widest">🔊 Volume Geral</span>
              <span className="text-sm font-mono font-bold text-zinc-300 bg-zinc-800 px-3 py-1 rounded-lg">{Math.round(masterVolume * 100)}%</span>
            </div>
            <input type="range" min="0" max="1" step="0.01" value={masterVolume} onChange={(e) => setMasterVolume(parseFloat(e.target.value))} className="w-full h-3 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500" />
          </div>

          <div className="flex-1 bg-zinc-950 p-6 rounded-3xl border border-zinc-800 shadow-inner flex flex-col justify-center">
            <div className="flex justify-between mb-4 items-center">
              <span className="text-sm font-black text-zinc-500 uppercase tracking-widest">🎵 Instrumental</span>
              <span className="text-sm font-mono font-bold text-zinc-300 bg-zinc-800 px-3 py-1 rounded-lg">{Math.round(instVolume * 100)}%</span>
            </div>
            <input type="range" min="0" max="1" step="0.01" value={instVolume} onChange={(e) => setInstVolume(parseFloat(e.target.value))} className="w-full h-3 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-white" />
          </div>

          <div className={`flex-1 p-6 rounded-3xl border transition-all shadow-inner flex flex-col justify-center ${vocalsEnabled ? 'bg-indigo-950/20 border-indigo-900/50' : 'bg-zinc-950 border-zinc-800'}`}>
            <div className="flex justify-between mb-4 items-center">
              <label className="flex items-center gap-3 cursor-pointer group">
                <div className="relative flex items-center justify-center">
                  <input type="checkbox" checked={vocalsEnabled} onChange={(e) => setVocalsEnabled(e.target.checked)} className="peer appearance-none w-6 h-6 border-2 border-zinc-700 rounded-md bg-zinc-900 checked:bg-indigo-500 checked:border-indigo-500 cursor-pointer transition-colors" />
                  <svg className="absolute w-4 h-4 text-white opacity-0 peer-checked:opacity-100 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                </div>
                <span className={`text-sm font-black uppercase tracking-widest transition-colors ${vocalsEnabled ? 'text-indigo-400' : 'text-zinc-600 group-hover:text-zinc-400'}`}>🎤 Guia Vocal</span>
              </label>

              <span className={`text-sm font-mono font-bold px-3 py-1 rounded-lg transition-colors ${vocalsEnabled ? 'text-indigo-200 bg-indigo-900/50' : 'text-zinc-600 bg-zinc-900'}`}>
                {Math.round(vocVolume * 100)}%
              </span>
            </div>
            <input type="range" min="0" max="1" step="0.01" value={vocVolume} disabled={!vocalsEnabled} onChange={(e) => setVocVolume(parseFloat(e.target.value))} className={`w-full h-3 rounded-lg appearance-none transition-colors ${vocalsEnabled ? 'bg-zinc-800 accent-indigo-400 cursor-pointer' : 'bg-zinc-900 accent-zinc-800 cursor-not-allowed opacity-50'}`} />
          </div>

        </div>
      </div>
    </div>
  );
}