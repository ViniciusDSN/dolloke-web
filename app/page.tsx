"use client";
import { useState, useEffect, useRef } from 'react';
import KaraokePlayer from './components/KaraokePlayer';

type FilaItem = { id: string, titulo: string, thumbnailUrl: string | null, instrumentalUrl?: string, vocalsUrl?: string, lrcText?: string, status: string, ytUrl?: string };
type GlobalState = { fila: FilaItem[], historico: FilaItem[], tocando: FilaItem | null };

const formatarTempo = (segundos: number) => {
  const m = Math.floor(segundos / 60);
  const s = Math.floor(segundos % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export default function Home() {
  const [globalState, setGlobalState] = useState<GlobalState>({ fila: [], historico: [], tocando: null });
  const [isHost, setIsHost] = useState(false); // Define se a tela atual é a TV/PC ou o Celular
  const [bibliotecaLocal, setBibliotecaLocal] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  
  const [ytResults, setYtResults] = useState<any[]>([]);
  const [lrcResults, setLrcResults] = useState<any[]>([]);
  const [selectedYt, setSelectedYt] = useState<any | null>(null);
  const [selectedLrc, setSelectedLrc] = useState<any | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  // MÁGICA 1: Sincroniza Celular e PC a cada 1 segundo
  const carregarEstadoGlobal = async () => {
    try {
      const res = await fetch('/api/fila');
      const data = await res.json();
      setGlobalState(data);
    } catch {}
  };

  useEffect(() => {
    // Lembra se esse dispositivo é PC ou Celular
    setIsHost(localStorage.getItem('isHost') === 'true');
    
    carregarBiblioteca();
    carregarEstadoGlobal();
    const interval = setInterval(carregarEstadoGlobal, 1000);
    return () => clearInterval(interval);
  }, []);

  const toggleHostMode = () => {
    const newMode = !isHost;
    setIsHost(newMode);
    localStorage.setItem('isHost', String(newMode));
  };

  const enviarAcaoFila = async (body: any) => {
    await fetch('/api/fila', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    carregarEstadoGlobal();
  };

  const carregarBiblioteca = async () => {
    const res = await fetch('/api/biblioteca');
    setBibliotecaLocal(await res.json());
  };

  const iniciarMonitoramento = async (idItem: string, pastaDaMusica: string) => {
    pollingRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/status?folder=${encodeURIComponent(pastaDaMusica)}`);
        const data = await res.json();
        
        if (data.pronto) {
          await enviarAcaoFila({ action: 'UPDATE_STATUS', id: idItem, status: 'pronto' });
          carregarBiblioteca();
          if (pollingRef.current) clearInterval(pollingRef.current);
        }
      } catch {}
    }, 3000);
  };

  // MÁGICA 2: Fix do Celular - e.preventDefault() forçado para evitar o "?" na URL
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault(); 
    if (!query) return;
    setIsSearching(true);
    setSelectedYt(null); setSelectedLrc(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      setYtResults(data.videos || []);
      setLrcResults(data.lyrics || []);
    } catch {
      alert("Erro na busca.");
    } finally { setIsSearching(false); }
  };

  const adicionarDaBiblioteca = async (item: any) => {
    const nova = { ...item, id: Date.now().toString(), status: 'pronto' }; // ID novo para permitir mesma música 2x
    await enviarAcaoFila({ action: 'ADD', item: nova });
  };

  const processarNovaMusica = async () => {
    if (!selectedYt || !selectedLrc) return;
    const idUnico = Date.now().toString();
    const nova: FilaItem = { 
      id: idUnico, 
      titulo: selectedLrc.trackName, 
      thumbnailUrl: selectedYt.thumbnail, 
      status: 'Aguardando Servidor...',
      lrcText: selectedLrc.syncedLyrics 
    };
    
    await enviarAcaoFila({ action: 'ADD', item: nova });
    setSelectedYt(null); setSelectedLrc(null); setQuery(''); setYtResults([]); setLrcResults([]);

    try {
      const response = await fetch('/api/processar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ytUrl: selectedYt.url, lyrics: selectedLrc.syncedLyrics, titulo: selectedLrc.trackName })
      });
      const data = await response.json();
      
      if (data.success && data.folder) {
        // Atualiza a URL dos áudios no banco central
        await enviarAcaoFila({ action: 'REMOVE', id: idUnico }); // Remove a versão sem URL
        nova.instrumentalUrl = `/api/stream?folder=${data.folder}&type=instrumental`;
        nova.vocalsUrl = `/api/stream?folder=${data.folder}&type=vocal`;
        await enviarAcaoFila({ action: 'ADD', item: nova }); // Adiciona a versão completa
        iniciarMonitoramento(idUnico, data.folder);
      }
    } catch {}
  };

  const bibliotecaFiltrada = query 
    ? bibliotecaLocal.filter(m => m.titulo.toLowerCase().includes(query.toLowerCase()))
    : bibliotecaLocal;

  // =========================================
  // TELA DO PALCO (SÓ ABRE NO PC!)
  // =========================================
  if (isHost && globalState.tocando) {
    const musica = globalState.tocando;
    return (
      <div className="min-h-screen bg-black">
        <button onClick={() => enviarAcaoFila({ action: 'FINISH' })} className="absolute top-6 left-6 z-50 text-zinc-400 bg-zinc-900 px-4 py-2 rounded font-bold">
          ← Parar e Voltar
        </button>
        <KaraokePlayer 
          lrcText={musica.lrcText!} 
          instrumentalUrl={musica.instrumentalUrl!} 
          vocalsUrl={musica.vocalsUrl!}
          thumbnailUrl={musica.thumbnailUrl || undefined}
          onFinish={() => enviarAcaoFila({ action: 'FINISH' })}
        />
      </div>
    );
  }

  // =========================================
  // TELA DO CONTROLE (CELULAR E PC)
  // =========================================
  return (
    <div className="min-h-screen bg-[#121212] text-zinc-100 font-sans p-4 md:p-8 flex flex-col md:flex-row gap-8">
      
      <div className="flex-1 flex flex-col gap-6">
        
        {/* CABEÇALHO COM MODO HOST/CONTROLE */}
        <div className="flex justify-between items-center bg-[#181818] p-4 rounded-2xl border border-zinc-800">
          <h1 className="text-2xl font-black text-emerald-400">DOLLOKE</h1>
          <button onClick={toggleHostMode} className={`px-4 py-2 rounded-full font-bold text-sm transition-colors ${isHost ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-400'}`}>
            {isHost ? '🖥️ Modo Palco (PC)' : '📱 Modo Controle'}
          </button>
        </div>

        {/* BUSCA */}
        <form onSubmit={handleSearch} className="flex gap-4">
          <input 
            type="search" 
            className="flex-1 bg-[#242424] text-white px-6 py-4 rounded-full focus:outline-none focus:ring-2 focus:ring-white transition-all text-lg" 
            placeholder="O que você quer cantar?" 
            value={query} 
            onChange={(e) => setQuery(e.target.value)} 
          />
          <button type="submit" disabled={isSearching} className="bg-white text-black px-8 py-4 rounded-full font-bold hover:scale-105 transition-transform">
            {isSearching ? '...' : 'Buscar'}
          </button>
        </form>

        {/* RESULTADOS BIBLIOTECA */}
        <section>
          <h2 className="text-xl font-bold mb-4 text-zinc-300">{query ? 'Resultados no seu PC' : 'Sua Biblioteca Local'}</h2>
          {bibliotecaFiltrada.length === 0 ? (
            <p className="text-zinc-500">Nenhuma música instalada.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {bibliotecaFiltrada.map(item => (
                <div key={item.id} className="group flex items-center justify-between p-3 hover:bg-[#2a2a2a] rounded-lg transition-colors border border-transparent hover:border-zinc-700">
                  <div className="flex items-center gap-4">
                    {item.thumbnailUrl ? <img src={item.thumbnailUrl} className="w-12 h-12 rounded object-cover" /> : <div className="w-12 h-12 bg-zinc-800 rounded">🎵</div>}
                    <p className="font-bold text-sm md:text-base">{item.titulo}</p>
                  </div>
                  <button onClick={() => adicionarDaBiblioteca(item)} className="opacity-100 md:opacity-0 group-hover:opacity-100 bg-white text-black px-4 py-2 rounded-full font-bold text-sm">
                    + Fila
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* RESULTADOS DA INTERNET */}
        {ytResults.length > 0 && (
          <section className="bg-[#181818] p-6 rounded-xl border border-zinc-800 mt-4">
            <h2 className="text-xl font-bold mb-4 text-emerald-400">Resultados Online (Baixar)</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-bold text-zinc-500 mb-2">1. Selecione o Áudio</h3>
                <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto custom-scrollbar pr-2">
                  {ytResults.map(yt => (
                    <div key={yt.id} onClick={() => setSelectedYt(yt)} className={`flex gap-3 p-2 rounded cursor-pointer transition-colors ${selectedYt?.id === yt.id ? 'bg-emerald-900/30 border border-emerald-500' : 'hover:bg-zinc-800'}`}>
                      <img src={yt.thumbnail} className="w-16 h-12 object-cover rounded shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold line-clamp-1">{yt.title}</p>
                        <p className="text-[10px] text-zinc-500 mt-1 truncate">{yt.author} • <span className="font-mono text-zinc-400">{yt.durationText}</span></p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="text-sm font-bold text-zinc-500 mb-2">2. Selecione a Letra</h3>
                <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto custom-scrollbar pr-2">
                  {lrcResults.map(lrc => (
                    <div key={lrc.id} onClick={() => setSelectedLrc(lrc)} className={`p-3 rounded cursor-pointer transition-colors ${selectedLrc?.id === lrc.id ? 'bg-emerald-900/30 border border-emerald-500' : 'bg-zinc-900 hover:bg-zinc-800'}`}>
                      <p className="text-sm font-bold truncate">{lrc.trackName}</p>
                      <p className="text-xs text-zinc-500 mt-1 truncate">{lrc.artistName} • <span className="font-mono text-emerald-400">{formatarTempo(lrc.duration)}</span></p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            {selectedYt && selectedLrc && (
              <button onClick={processarNovaMusica} className="w-full mt-6 bg-emerald-500 text-black py-4 rounded-full font-black text-lg hover:scale-[1.02] transition-transform">
                ↓ Baixar e Processar no Servidor
              </button>
            )}
          </section>
        )}
      </div>

      {/* LADO DIREITO: FILA E HISTÓRICO */}
      <div className="w-full md:w-[400px] flex flex-col gap-6 lg:sticky lg:top-8 h-fit max-h-[90vh] overflow-y-auto custom-scrollbar pr-2">
        
        {/* TOCANDO AGORA (Visível no celular para forçar o fechamento) */}
        {globalState.tocando && (
          <div className="bg-indigo-900/40 border border-indigo-500/50 p-4 rounded-2xl animate-pulse">
            <h3 className="text-xs font-bold text-indigo-400 uppercase mb-2">Tocando no Palco</h3>
            <div className="flex items-center gap-3">
              {globalState.tocando.thumbnailUrl && <img src={globalState.tocando.thumbnailUrl} className="w-12 h-12 object-cover rounded" />}
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm truncate">{globalState.tocando.titulo}</p>
              </div>
              {!isHost && (
                <button onClick={() => enviarAcaoFila({ action: 'FINISH' })} className="bg-red-600/80 text-white text-xs px-3 py-2 rounded-lg font-bold hover:bg-red-500">
                  Parar
                </button>
              )}
            </div>
          </div>
        )}

        {/* PRÓXIMAS DA FILA */}
        <div className="bg-[#181818] rounded-xl p-6 border border-zinc-800">
          <h2 className="text-xl font-bold border-b border-zinc-800 pb-4 mb-4">Próximas</h2>
          {globalState.fila.length === 0 ? (
            <p className="text-zinc-500 text-sm text-center py-4">Fila vazia.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {globalState.fila.map((item, index) => (
                <div key={item.id} className="flex flex-col bg-[#242424] p-3 rounded-lg border border-zinc-800">
                  <div className="flex gap-3 items-center">
                    <span className="text-zinc-600 font-black text-lg w-4">{index + 1}</span>
                    {item.thumbnailUrl ? <img src={item.thumbnailUrl} className="w-12 h-12 object-cover rounded" /> : <div className="w-12 h-12 bg-zinc-800 rounded"></div>}
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm truncate">{item.titulo}</p>
                      <p className={`text-xs mt-1 ${item.status === 'pronto' ? 'text-emerald-400' : 'text-amber-400'}`}>{item.status}</p>
                    </div>
                  </div>
                  <div className="flex justify-between items-center mt-3 pt-3 border-t border-zinc-700/50">
                    <div className="flex gap-1">
                      <button onClick={() => enviarAcaoFila({ action: 'MOVE', index, direction: -1 })} className="text-zinc-400 hover:text-white bg-zinc-800 px-2 py-1 rounded">↑</button>
                      <button onClick={() => enviarAcaoFila({ action: 'MOVE', index, direction: 1 })} className="text-zinc-400 hover:text-white bg-zinc-800 px-2 py-1 rounded">↓</button>
                      <button onClick={() => enviarAcaoFila({ action: 'REMOVE', id: item.id })} className="text-red-400 hover:text-red-300 bg-red-900/20 px-2 py-1 rounded ml-2">✖</button>
                    </div>
                    {item.status === 'pronto' && (
                      <button onClick={() => enviarAcaoFila({ action: 'PLAY', id: item.id })} className="bg-white text-black px-4 py-1 rounded-lg font-bold text-xs">
                        Tocar
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* HISTÓRICO DA SESSÃO */}
        {globalState.historico.length > 0 && (
          <div className="bg-[#181818] rounded-xl p-6 border border-zinc-800 opacity-80">
            <h2 className="text-sm font-bold border-b border-zinc-800 pb-3 mb-3 text-zinc-400">Já Tocaram (Log)</h2>
            <div className="flex flex-col gap-2">
              {globalState.historico.map((item, i) => (
                <div key={i} className="flex gap-3 items-center grayscale p-2">
                  {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-8 h-8 object-cover rounded opacity-50" />}
                  <p className="font-bold text-xs text-zinc-500 truncate">{item.titulo}</p>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}