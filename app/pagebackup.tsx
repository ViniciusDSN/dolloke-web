"use client";
import { useState } from 'react';
import KaraokePlayer from './components/KaraokePlayer';
import Image from 'next/image';

type YtVideo = { id: string, title: string, url: string, thumbnail: string, author: string, duration: string };
type LrcTrack = { id: number, trackName: string, artistName: string, albumName: string, duration: number, syncedLyrics: string };
type FilaItem = { id: number, yt: YtVideo, lrc: LrcTrack, status: string };

export default function Home() {
  const [telaAtual, setTelaAtual] = useState<'search' | 'player'>('search');
  const [fila, setFila] = useState<FilaItem[]>([]);
  const [query, setQuery] = useState('');
  const [ytResults, setYtResults] = useState<YtVideo[]>([]);
  const [lrcResults, setLrcResults] = useState<LrcTrack[]>([]);
  const [selectedYt, setSelectedYt] = useState<YtVideo | null>(null);
  const [selectedLrc, setSelectedLrc] = useState<LrcTrack | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const handleSearch = async () => {
    if (!query) return;
    setIsSearching(true);
    try {
      const resLrc = fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
      const resYt = fetch(`/api/youtube?q=${encodeURIComponent(query + ' audio')}`);
      const [responseLrc, responseYt] = await Promise.all([resLrc, resYt]);
      const dataLrc = await responseLrc.json();
      const dataYt = await responseYt.json();

      setLrcResults(dataLrc.filter((track: any) => track.syncedLyrics));
      setYtResults(dataYt);
    } catch (error) {
      alert("Falha ao buscar.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleAdicionarAFila = async () => {
    if (!selectedYt || !selectedLrc) return;
    const novaMusica: FilaItem = { id: Date.now(), yt: selectedYt, lrc: selectedLrc, status: 'Processando...' };
    setFila([...fila, novaMusica]);
    setSelectedYt(null); setSelectedLrc(null); setQuery(''); setYtResults([]); setLrcResults([]);

    try {
      await fetch('/api/processar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ytUrl: novaMusica.yt.url, lyrics: novaMusica.lrc.syncedLyrics })
      });
      // Simula finalização após um tempo (Idealmente via WebSockets)
      setTimeout(() => {
        setFila(prev => prev.map(item => item.id === novaMusica.id ? { ...item, status: 'Pronto para cantar!' } : item));
      }, 90000); // Estimativa de 90s do UVR
    } catch (error) {
      console.error(error);
    }
  };

  if (telaAtual === 'player') {
    const musicaAtual = fila[0]; 
    return (
      <div className="min-h-screen bg-black p-6 flex flex-col">
        <div className="w-full max-w-5xl mx-auto mb-6 flex justify-between items-end">
          <button onClick={() => setTelaAtual('search')} className="text-gray-400 hover:text-white flex items-center gap-2 font-bold px-4 py-2 bg-gray-900 rounded-lg">
            ← Voltar para o Lobby
          </button>
          {musicaAtual && (
            <div className="text-right">
              <h2 className="text-3xl font-black text-white">{musicaAtual.lrc.trackName}</h2>
              <p className="text-purple-400 font-bold">{musicaAtual.lrc.artistName}</p>
            </div>
          )}
        </div>
        
        {musicaAtual ? (
          <KaraokePlayer 
            lrcText={musicaAtual.lrc.syncedLyrics} 
            // A MÁGICA: Bate na API em vez do public
            instrumentalUrl="/api/audio?type=instrumental" 
            vocalsUrl="/api/audio?type=vocals"
          />
        ) : (
          <div className="flex-1 flex items-center justify-center"><p className="text-gray-500 text-2xl">A fila está vazia.</p></div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto p-6 bg-gray-950 min-h-screen text-white font-sans">
      <div className="flex justify-between items-center mb-10 bg-gray-900 p-6 rounded-3xl border border-gray-800 shadow-lg">
        <div>
          <h1 className="text-4xl md:text-5xl font-black text-transparent bg-clip-text bg-linear-to-r from-purple-400 to-green-400">DOLLOKE</h1>
          <p className="text-gray-400 text-sm mt-1 font-mono tracking-widest uppercase">Powered by STRIX</p>
        </div>
        {fila.length > 0 && (
          <button onClick={() => setTelaAtual('player')} className="bg-green-500 text-black px-8 py-4 rounded-full font-black text-xl hover:bg-green-400 hover:scale-105 transition-all shadow-[0_0_20px_rgba(34,197,94,0.4)]">
            ▶ INICIAR SESSÃO
          </button>
        )}
      </div>
      
      <div className="flex flex-col lg:flex-row gap-8">
        {/* LADO ESQUERDO: BUSCA (Flex-1 para ocupar o espaço que sobrar) */}
        <div className="flex-1 flex flex-col gap-6">
          <div className="flex gap-4">
            <input className="flex-1 p-5 rounded-2xl bg-gray-900 text-white border border-gray-800 focus:outline-none focus:border-purple-500 text-lg shadow-inner" placeholder="Ex: Numb Linkin Park" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSearch()} />
            <button onClick={handleSearch} disabled={isSearching} className="bg-purple-600 px-8 py-5 rounded-2xl font-bold hover:bg-purple-500 disabled:opacity-50">
              {isSearching ? 'Buscando...' : 'Pesquisar'}
            </button>
          </div>

          {(ytResults.length > 0 || lrcResults.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-gray-900 p-5 rounded-2xl border border-gray-800">
                <h3 className="font-bold text-red-400 mb-4 border-b border-gray-800 pb-2">1. Áudio Oficial</h3>
                <div className="space-y-3 max-h-100 overflow-y-auto pr-2 custom-scrollbar">
                  {ytResults.map(yt => (
                    <div key={yt.id} onClick={() => setSelectedYt(yt)} className={`p-3 border rounded-xl cursor-pointer flex gap-4 transition-all ${selectedYt?.id === yt.id ? 'border-red-400 bg-red-900/20 shadow-[0_0_10px_rgba(248,113,113,0.2)]' : 'border-gray-800 hover:border-gray-600'}`}>
                      <Image src={yt.thumbnail} alt={yt.title} className="w-24 h-16 object-cover rounded-lg shrink-0" />
                      <div className="flex flex-col justify-center">
                        <p className="text-sm font-bold line-clamp-2 leading-tight">{yt.title}</p>
                        <p className="text-xs text-gray-500 mt-1">{yt.author}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-gray-900 p-5 rounded-2xl border border-gray-800">
                <h3 className="font-bold text-green-400 mb-4 border-b border-gray-800 pb-2">2. Letra (LRC)</h3>
                <div className="space-y-3 max-h-100 overflow-y-auto pr-2 custom-scrollbar">
                  {lrcResults.map(lrc => (
                    <div key={lrc.id} onClick={() => setSelectedLrc(lrc)} className={`p-4 border rounded-xl cursor-pointer transition-all ${selectedLrc?.id === lrc.id ? 'border-green-400 bg-green-900/20 shadow-[0_0_10px_rgba(74,222,128,0.2)]' : 'border-gray-800 hover:border-gray-600'}`}>
                      <p className="font-bold text-md">{lrc.trackName}</p>
                      <p className="text-sm text-gray-400 mt-1">{lrc.artistName}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {selectedYt && selectedLrc && (
            <button onClick={handleAdicionarAFila} className="w-full bg-blue-600 text-white py-5 rounded-2xl font-black text-xl hover:bg-blue-500 transition-colors shadow-lg">
              + Adicionar à Fila de Reprodução
            </button>
          )}
        </div>

        {/* LADO DIREITO: FILA (Tamanho fixo na versão desktop) */}
        <div className="lg:w-100 shrink-0 bg-gray-900 p-6 rounded-3xl border border-gray-800 shadow-xl h-fit">
          <h2 className="text-2xl font-black mb-6 text-white border-b border-gray-800 pb-4">Na Fila</h2>
          {fila.length === 0 ? (
            <div className="text-center py-12 px-4 border-2 border-dashed border-gray-800 rounded-2xl">
              <p className="text-gray-500 font-bold">Nenhuma música escolhida.</p>
              <p className="text-gray-600 text-sm mt-2">A cantoria começa aqui.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {fila.map((item, index) => (
                <div key={item.id} className="bg-black/50 p-3 rounded-xl flex items-center gap-4 border border-gray-800">
                  <span className="text-2xl font-black text-gray-700 w-6 text-center">{index + 1}</span>
                  <Image src={item.yt.thumbnail} alt={item.yt.title} className="w-16 h-12 object-cover rounded-lg border border-gray-800" />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm truncate text-white">{item.lrc.trackName}</p>
                    <p className="text-xs text-gray-400 truncate">{item.lrc.artistName}</p>
                    <p className={`text-[10px] font-bold mt-2 ${item.status.includes('Pronto') ? 'text-green-400' : 'text-yellow-500 animate-pulse'}`}>
                      {item.status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}