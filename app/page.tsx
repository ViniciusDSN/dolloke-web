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
  const [isHost, setIsHost] = useState(false);
  const [bibliotecaLocal, setBibliotecaLocal] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  
  const [ytResults, setYtResults] = useState<any[]>([]);
  const [lrcResults, setLrcResults] = useState<any[]>([]);
  const [selectedYt, setSelectedYt] = useState<any | null>(null);
  const [selectedLrc, setSelectedLrc] = useState<any | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchDone, setSearchDone] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [manualLyrics, setManualLyrics] = useState('');

  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  const bibliotecaFiltrada = query 
    ? bibliotecaLocal.filter(m => m.titulo.toLowerCase().includes(query.toLowerCase()))
    : bibliotecaLocal;

  const carregarEstadoGlobal = async () => {
    try {
      const res = await fetch('/api/fila');
      setGlobalState(await res.json());
    } catch {}
  };

  useEffect(() => {
    setIsHost(localStorage.getItem('isHost') === 'true');
    carregarBiblioteca();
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
          await enviarAcaoFila({ action: 'UPDATE_DATA', id: idItem, status: 'pronto' });
          carregarBiblioteca();
          if (pollingRef.current) clearInterval(pollingRef.current);
        }
      } catch {}
    }, 3000);
  };

  // ==========================================
  // O ROBÔ DA FILA DE DOWNLOAD (SÓ RODA NO PC)
  // ==========================================
  useEffect(() => {
    if (!isHost) return;

    const processarFilaDeDownload = async () => {
      // Se o PC já estiver baixando ou rodando o UVR, ele não faz nada (espera terminar)
      const isBusy = globalState.fila.some(item => item.status === 'Baixando...' || item.status === 'Processando Áudio...');
      if (isBusy) return;

      // Se estiver livre, acha a primeira música aguardando na fila
      const nextItem = globalState.fila.find(item => item.status === 'Na Fila de Download');
      if (!nextItem || !nextItem.ytUrl) return;

      // Trava a música atual e avisa os celulares que começou a baixar
      await enviarAcaoFila({ action: 'UPDATE_DATA', id: nextItem.id, status: 'Baixando...' });

      try {
        const response = await fetch('/api/processar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ytUrl: nextItem.ytUrl, lyrics: nextItem.lrcText, titulo: nextItem.titulo })
        });
        const data = await response.json();
        
        if (data.success && data.folder) {
          await enviarAcaoFila({ 
            action: 'UPDATE_DATA', 
            id: nextItem.id, 
            status: 'Processando Áudio...',
            instrumentalUrl: `/api/stream?folder=${data.folder}&type=instrumental`,
            vocalsUrl: `/api/stream?folder=${data.folder}&type=vocal`
          });
          iniciarMonitoramento(nextItem.id, data.folder);
        } else {
          await enviarAcaoFila({ action: 'UPDATE_DATA', id: nextItem.id, status: 'Erro' });
        }
      } catch (e) {
        await enviarAcaoFila({ action: 'UPDATE_DATA', id: nextItem.id, status: 'Erro' });
      }
    };

    processarFilaDeDownload();
  }, [globalState.fila, isHost]);


  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault(); 
    if (!query) return;
    setIsSearching(true);
    setSearchDone(false);
    setSelectedYt(null); setSelectedLrc(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      setYtResults(data.videos || []);
      setLrcResults(data.lyrics || []);
      setSearchDone(true);
    } catch {
      alert("Erro na busca.");
    } finally { setIsSearching(false); }
  };

  const dispararProcessamento = async (letra: string, titulo: string) => {
    if (!selectedYt) return;
    
    const idUnico = Date.now().toString();
    const nova: FilaItem = { 
      id: idUnico, 
      titulo: titulo, 
      thumbnailUrl: selectedYt.thumbnail, 
      status: 'Na Fila de Download',
      lrcText: letra,
      ytUrl: selectedYt.url 
    };
    
    // Apenas adicionamos à fila e deixamos o PC fazer o trabalho automaticamente!
    await enviarAcaoFila({ action: 'ADD', item: nova });
    setShowModal(false); setManualLyrics(''); setSelectedYt(null); setSelectedLrc(null); setQuery(''); setYtResults([]); setLrcResults([]); setSearchDone(false);
  };

  if (isHost && globalState.tocando) {
    const musica = globalState.tocando;
    return (
      <div className="min-h-screen bg-black flex flex-col justify-center p-6 md:p-12 pt-28 relative overflow-x-hidden">
        
        <button 
          onClick={() => enviarAcaoFila({ action: 'FINISH' })} 
          className="absolute top-8 left-8 z-50 text-zinc-400 bg-zinc-900 px-6 py-3 rounded-2xl font-bold hover:bg-white hover:text-black transition-all shadow-lg flex items-center gap-2 cursor-pointer"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
          Parar Sessão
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

  return (
    <div className="min-h-screen bg-[#121212] text-zinc-100 font-sans p-4 md:p-8 flex flex-col md:flex-row gap-8">
      <div className="flex-1 flex flex-col gap-6">
        
        <div className="flex justify-between items-center bg-[#181818] p-4 rounded-2xl border border-zinc-800 shadow-lg">
          <h1 className="text-2xl font-black text-emerald-400 tracking-tighter">DOLLOKE</h1>
          <button onClick={toggleHostMode} className={`px-4 py-2 rounded-full font-bold text-sm transition-colors cursor-pointer ${isHost ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' : 'bg-zinc-800 text-zinc-400'}`}>
            {isHost ? '🖥️ Modo Palco (PC)' : '📱 Modo Controle'}
          </button>
        </div>

        <form onSubmit={handleSearch} className="flex gap-4">
          <input type="search" className="flex-1 bg-[#242424] text-white px-6 py-4 rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all text-lg shadow-inner" placeholder="O que vamos cantar?" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="submit" disabled={isSearching} className="bg-white text-black px-8 py-4 rounded-full font-bold hover:scale-105 active:scale-95 transition-transform shadow-lg cursor-pointer">{isSearching ? 'Buscando...' : 'Buscar'}</button>
        </form>

        <section>
          <h2 className="text-xl font-bold mb-4 text-zinc-300">{query ? 'Resultados no seu PC' : 'Sua Biblioteca Local'}</h2>
          <div className="flex flex-col gap-2">
            {bibliotecaFiltrada.map(item => (
              <div key={item.id} className="group flex items-center justify-between p-3 hover:bg-[#2a2a2a] rounded-xl transition-colors border border-transparent hover:border-zinc-700 cursor-default">
                <div className="flex items-center gap-4">
                  {item.thumbnailUrl ? <img src={item.thumbnailUrl} className="w-12 h-12 rounded object-cover shadow-sm" /> : <div className="w-12 h-12 bg-zinc-800 rounded flex items-center justify-center">🎵</div>}
                  <p className="font-bold text-sm md:text-base">{item.titulo}</p>
                </div>
                <button onClick={() => { const nova = { ...item, id: Date.now().toString(), status: 'pronto' }; enviarAcaoFila({ action: 'ADD', item: nova }); }} className="opacity-100 md:opacity-0 group-hover:opacity-100 bg-emerald-500 text-black px-5 py-2 rounded-full font-bold text-sm transition-transform hover:scale-105 cursor-pointer">+ Fila</button>
              </div>
            ))}
          </div>
        </section>

        {searchDone && ytResults.length > 0 && (
          <section className="bg-[#181818] p-6 rounded-3xl border border-zinc-800 mt-4 animate-in fade-in slide-in-from-bottom-4 duration-500 shadow-xl">
            <h2 className="text-xl font-bold mb-6 text-emerald-400">Resultados Online</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              
              <div>
                <h3 className="text-xs font-black text-zinc-500 mb-3 uppercase tracking-widest">1. Selecione o Áudio</h3>
                <div className="flex flex-col gap-2 max-h-[350px] overflow-y-auto custom-scrollbar pr-2">
                  {ytResults.map(yt => (
                    <div key={yt.id} onClick={() => setSelectedYt(yt)} className={`flex gap-3 p-3 rounded-xl cursor-pointer transition-all border ${selectedYt?.id === yt.id ? 'bg-emerald-950/40 border-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.1)]' : 'bg-zinc-900/50 border-transparent hover:border-zinc-700'}`}>
                      <img src={yt.thumbnail} className="w-16 h-12 object-cover rounded-lg shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold line-clamp-1">{yt.title}</p>
                        <p className="text-[10px] text-zinc-500 mt-1 truncate">{yt.author} • <span className="font-mono text-zinc-400">{yt.durationText}</span></p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-black text-zinc-500 mb-3 uppercase tracking-widest">2. Selecione a Letra</h3>
                <div className="flex flex-col gap-2 max-h-[350px] overflow-y-auto custom-scrollbar pr-2">
                  {lrcResults.map(lrc => (
                    <div key={lrc.id} onClick={() => setSelectedLrc(lrc)} className={`p-4 rounded-xl cursor-pointer transition-all border ${selectedLrc?.id === lrc.id ? 'bg-emerald-950/40 border-emerald-500' : 'bg-zinc-900/50 border-transparent hover:border-zinc-700'}`}>
                      <div className="flex justify-between items-start">
                        <p className="text-sm font-bold truncate flex-1">{lrc.trackName}</p>
                        {lrc.syncedLyrics && <span className="text-[8px] font-black bg-emerald-500 text-black px-1.5 py-0.5 rounded ml-2">SYNC</span>}
                      </div>
                      <p className="text-[10px] text-zinc-500 mt-1 truncate">{lrc.artistName} • {formatarTempo(lrc.duration)}</p>
                    </div>
                  ))}

                  {selectedYt && (
                    <div className="mt-4 flex flex-col gap-3">
                      {lrcResults.length > 0 && <div className="h-px bg-zinc-800 w-full my-2"></div>}
                      <button onClick={() => setShowModal(true)} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 py-3 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2">
                        ✍️ Adicionar letra manualmente
                      </button>
                      <button onClick={() => dispararProcessamento("", selectedYt.title)} className="bg-zinc-800/50 hover:bg-zinc-800 text-zinc-500 py-3 rounded-xl text-xs font-bold transition-colors">
                        🔇 Continuar sem letra
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            
            {selectedYt && selectedLrc && (
              <button onClick={() => dispararProcessamento(selectedLrc.syncedLyrics || selectedLrc.plainLyrics || "", selectedLrc.trackName)} className="w-full mt-8 bg-emerald-500 text-black py-4 rounded-2xl font-black text-lg hover:scale-[1.02] active:scale-95 transition-all shadow-xl shadow-emerald-500/10 cursor-pointer">
                ↓ Baixar e Adicionar à Fila
              </button>
            )}
          </section>
        )}
      </div>

      <div className="w-full md:w-[400px] flex flex-col gap-6 lg:sticky lg:top-8 h-fit max-h-[90vh] overflow-y-auto custom-scrollbar pr-2">
        {globalState.tocando && (
          <div className="bg-indigo-900/40 border border-indigo-500/50 p-4 rounded-3xl shadow-xl flex items-center gap-3 relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-r from-indigo-500/10 to-transparent animate-pulse"></div>
            {globalState.tocando.thumbnailUrl && <img src={globalState.tocando.thumbnailUrl} className="w-14 h-14 object-cover rounded-xl shadow-md z-10" />}
            <div className="flex-1 min-w-0 z-10">
              <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest mb-1">Tocando Agora</p>
              <p className="font-bold text-sm truncate">{globalState.tocando.titulo}</p>
            </div>
            {!isHost && <button onClick={() => enviarAcaoFila({ action: 'FINISH' })} className="bg-red-500/20 text-red-400 text-xs px-4 py-3 rounded-xl font-bold hover:bg-red-500 hover:text-white transition-colors z-10">Parar</button>}
          </div>
        )}

        <div className="bg-[#181818] rounded-3xl p-6 border border-zinc-800 shadow-xl">
          <h2 className="text-xl font-bold border-b border-zinc-800 pb-4 mb-4">Próximas na Fila</h2>
          <div className="flex flex-col gap-3">
            {globalState.fila.map((item, index) => (
              <div key={item.id} className={`p-4 rounded-2xl border transition-all ${item.status === 'Baixando...' || item.status === 'Processando Áudio...' ? 'bg-amber-950/20 border-amber-900/50' : 'bg-[#242424] border-zinc-800'}`}>
                <div className="flex gap-3 items-center">
                  <span className="text-zinc-600 font-black text-lg w-4 text-center">{index + 1}</span>
                  {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-12 h-12 object-cover rounded-lg shadow-sm" />}
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm truncate">{item.titulo}</p>
                    <div className="flex items-center gap-2 mt-1">
                      {item.status !== 'pronto' && item.status !== 'Na Fila de Download' && <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></div>}
                      <p className={`text-[10px] font-bold uppercase tracking-widest ${item.status === 'pronto' ? 'text-emerald-400' : 'text-amber-400'}`}>{item.status}</p>
                    </div>
                  </div>
                </div>
                <div className="flex justify-between items-center mt-3 pt-3 border-t border-zinc-700/50">
                  <div className="flex gap-1">
                    <button onClick={() => enviarAcaoFila({ action: 'MOVE', index, direction: -1 })} className="text-zinc-400 hover:text-white bg-zinc-800 px-3 py-1.5 rounded-lg transition-colors cursor-pointer">↑</button>
                    <button onClick={() => enviarAcaoFila({ action: 'MOVE', index, direction: 1 })} className="text-zinc-400 hover:text-white bg-zinc-800 px-3 py-1.5 rounded-lg transition-colors cursor-pointer">↓</button>
                    <button onClick={() => enviarAcaoFila({ action: 'REMOVE', id: item.id })} className="text-red-400 bg-red-900/20 hover:bg-red-900/40 px-3 py-1.5 rounded-lg ml-2 transition-colors cursor-pointer">✖</button>
                  </div>
                  {item.status === 'pronto' && <button onClick={() => enviarAcaoFila({ action: 'PLAY', id: item.id })} className="bg-white text-black px-6 py-2 rounded-xl font-bold text-xs hover:scale-105 active:scale-95 transition-transform shadow-lg cursor-pointer">Tocar</button>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {globalState.historico.length > 0 && (
          <div className="bg-[#181818] rounded-3xl p-6 border border-zinc-800 opacity-80 shadow-inner">
            <h2 className="text-sm font-bold border-b border-zinc-800 pb-3 mb-3 text-zinc-500 uppercase tracking-widest">Já Tocaram</h2>
            <div className="flex flex-col gap-2">
              {globalState.historico.map((item, i) => (
                <div key={i} className="flex gap-3 items-center grayscale p-2 hover:grayscale-0 transition-all cursor-default">
                  {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-8 h-8 object-cover rounded opacity-50" />}
                  <p className="font-bold text-xs text-zinc-500 truncate">{item.titulo}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-[#181818] w-full max-w-2xl rounded-3xl border border-zinc-800 p-8 shadow-2xl scale-in-center">
            <h2 className="text-2xl font-bold mb-2">Adicionar Letra Manual</h2>
            <p className="text-zinc-500 text-sm mb-6">Cole o texto da letra abaixo. Se tiver tempos no formato [00:00.00], o karaokê será sincronizado automaticamente!</p>
            
            <textarea 
              className="w-full h-80 bg-[#242424] border border-zinc-800 rounded-2xl p-6 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 mb-6 custom-scrollbar resize-none font-sans"
              placeholder="Cole aqui a letra da música..."
              value={manualLyrics}
              onChange={(e) => setManualLyrics(e.target.value)}
            />

            <div className="flex gap-4">
              <button onClick={() => setShowModal(false)} className="flex-1 py-4 rounded-2xl font-bold text-zinc-400 hover:bg-zinc-800 transition-colors">Cancelar</button>
              <button onClick={() => dispararProcessamento(manualLyrics, selectedYt.title)} className="flex-2 px-12 py-4 rounded-2xl font-bold bg-emerald-500 text-black hover:bg-emerald-400 transition-colors shadow-lg shadow-emerald-500/20">
                Confirmar e Adicionar
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}