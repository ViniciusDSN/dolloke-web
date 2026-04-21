"use client";
import { useState, useRef, useEffect } from 'react';

const parseLRC = (lrcString: string) => {
  const lines = lrcString.split('\n');
  const parsed = lines.map(line => {
    // REGEX BLINDADO: Aceita minutos infinitos e de 1 a 3 casas decimais nos segundos
    const match = line.match(/\[(\d{2,}):(\d{2}\.\d{1,3})\](.*)/);
    if (match) {
      const time = parseInt(match[1]) * 60 + parseFloat(match[2]);
      return { time, text: match[3].trim() };
    }
    return null;
  });
  // Filtra as linhas vazias ou nulas
  return parsed.filter(item => item !== null && item.text !== '') as { time: number, text: string }[];
};

export default function KaraokePlayer({ lrcText, instrumentalUrl, vocalsUrl, thumbnailUrl, onFinish }: { lrcText: string, instrumentalUrl: string, vocalsUrl: string, thumbnailUrl?: string, onFinish: () => void }) {
  const [lyrics, setLyrics] = useState<{ time: number, text: string }[]>([]);
  const [currentLineIndex, setCurrentLineIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [instVolume, setInstVolume] = useState(1.0);
  const [vocVolume, setVocVolume] = useState(0.2);

  const instRef = useRef<HTMLAudioElement>(null);
  const vocRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (lrcText) {
      console.log("[PLAYER] Recebi a letra! Processando linhas...");
      setLyrics(parseLRC(lrcText));
    } else {
      console.warn("[PLAYER] Aviso: A propriedade lrcText chegou vazia!");
    }
  }, [lrcText]);

  useEffect(() => {
    if (instRef.current) instRef.current.volume = instVolume;
    if (vocRef.current) vocRef.current.volume = vocVolume;
  }, [instVolume, vocVolume]);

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
    const currentTime = instRef.current.currentTime;
    
    if (instRef.current.duration && currentTime >= instRef.current.duration - 1) {
      onFinish();
    }

    const nextLineIndex = lyrics.findIndex(line => line.time > currentTime);
    const actualIndex = nextLineIndex === -1 ? lyrics.length - 1 : nextLineIndex - 1;
    if (actualIndex !== currentLineIndex) setCurrentLineIndex(actualIndex);
  };

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6 font-sans">
      <audio ref={instRef} src={instrumentalUrl} onTimeUpdate={handleTimeUpdate} />
      <audio ref={vocRef} src={vocalsUrl} />

      {/* TELA DAS LETRAS */}
      <div className="h-[65vh] bg-zinc-950 rounded-3xl border border-zinc-800 shadow-xl overflow-hidden flex flex-col items-center justify-center p-8 relative">
        
        {/* CAMADA 1: Fundo Desfocado */}
        {thumbnailUrl && (
          <div className="absolute inset-0 z-0 pointer-events-none">
            <img 
              src={thumbnailUrl} 
              alt="Capa Fundo" 
              className="w-full h-full object-cover blur-[80px] opacity-40 scale-125"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/40 to-black/80"></div>
          </div>
        )}

        {/* CAMADA 2: Letras em si */}
        <div className="relative z-10 flex flex-col items-center w-full max-w-4xl gap-4">
          {lyrics.map((line, index) => {
            const diff = index - currentLineIndex;
            
            if (diff < -2 || diff > 3) return null;

            let styles = "";
            if (diff === 0) {
              styles = "text-4xl md:text-5xl lg:text-6xl text-white font-black scale-110 drop-shadow-[0_0_20px_rgba(255,255,255,0.4)]";
            } else if (diff < 0) {
              styles = `text-xl md:text-2xl text-zinc-400 ${diff === -2 ? 'opacity-30' : 'opacity-70'}`;
            } else {
              styles = `text-2xl md:text-3xl text-zinc-400 ${diff === 3 ? 'opacity-20' : diff === 2 ? 'opacity-50' : 'opacity-80'}`;
            }

            return (
              <p key={index} className={`text-center transition-all duration-300 ease-out w-full tracking-tight ${styles}`}>
                {line.text}
              </p>
            );
          })}
        </div>
        {lyrics.length === 0 && <p className="relative z-10 text-zinc-400 text-xl animate-pulse absolute">Aguardando sincronização...</p>}
      </div>

      {/* PAINEL DE CONTROLE */}
      <div className="bg-zinc-900 p-6 rounded-3xl border border-zinc-800 flex flex-col md:flex-row items-center gap-8 shadow-sm">
        <button onClick={togglePlay} className="w-20 h-20 shrink-0 bg-white rounded-full flex items-center justify-center hover:bg-zinc-200 transition-colors shadow-lg">
          {isPlaying ? (
             <svg className="w-8 h-8 text-black" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg>
          ) : (
             <svg className="w-10 h-10 text-black ml-1" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
          )}
        </button>

        <div className="flex w-full gap-6 flex-col sm:flex-row">
          <div className="flex-1 bg-zinc-950 p-5 rounded-2xl border border-zinc-800">
            <div className="flex justify-between mb-3">
              <span className="text-sm font-semibold text-zinc-400">🎵 Instrumental</span>
              <span className="text-sm font-mono text-zinc-300">{Math.round(instVolume * 100)}%</span>
            </div>
            <input type="range" min="0" max="1" step="0.01" value={instVolume} onChange={(e) => setInstVolume(parseFloat(e.target.value))} className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-white" />
          </div>

          <div className="flex-1 bg-zinc-950 p-5 rounded-2xl border border-zinc-800">
            <div className="flex justify-between mb-3">
              <span className="text-sm font-semibold text-zinc-400">🎤 Guia Vocal</span>
              <span className="text-sm font-mono text-zinc-300">{Math.round(vocVolume * 100)}%</span>
            </div>
            <input type="range" min="0" max="1" step="0.01" value={vocVolume} onChange={(e) => setVocVolume(parseFloat(e.target.value))} className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-400" />
          </div>
        </div>
      </div>
    </div>
  );
}