"use client";
import { useState, useEffect, useRef } from 'react';
import KaraokePlayer from './components/KaraokePlayer';
import MicrofoneCelular from './components/MicrofoneCelular';

type FilaItem = { id: string, titulo: string, thumbnailUrl: string | null, instrumentalUrl?: string, vocalsUrl?: string, lrcText?: string, status: string, ytUrl?: string, fase?: 'lobby' | 'cantando' };
type GlobalState = { fila: FilaItem[], historico: FilaItem[], tocando: FilaItem | null, jogadores?: any[], config?: { hostType: 'tv' | 'pc' } };

const formatarTempo = (segundos: number) => {
  if (isNaN(segundos) || !isFinite(segundos)) return "0:00";
  const m = Math.floor(segundos / 60);
  const s = Math.floor(segundos % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export default function Home() {
  const [globalState, setGlobalState] = useState<GlobalState>({ fila: [], historico: [], tocando: null, jogadores: [] });
  
  const [modo, setModo] = useState<'celular' | 'tv' | 'pc'>('celular');
  const [playerInfo, setPlayerInfo] = useState<{id: string, nome: string, foto: string | null} | null>(null);
  
  const [showReg, setShowReg] = useState(false);
  const [askLobby, setAskLobby] = useState(false); 
  const [tempNome, setTempNome] = useState('');
  const [isCapturing, setIsCapturing] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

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
  
  // ==========================================
  // ESTADOS DE ORDENAÇÃO
  // ==========================================
  const [ordemTipo, setOrdemTipo] = useState<'adicao' | 'alfabetica'>('adicao');
  const [ordemDirecao, setOrdemDirecao] = useState<'desc' | 'asc'>('desc'); // desc = Recente/Z-A, asc = Antigo/A-Z
  
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  const bibliotecaProcessada = [...bibliotecaLocal]
    .filter(m => query ? m.titulo.toLowerCase().includes(query.toLowerCase()) : true)
    .sort((a, b) => {
      if (ordemTipo === 'alfabetica') {
        const val = a.titulo.localeCompare(b.titulo);
        return ordemDirecao === 'asc' ? val : -val;
      } else {
        const timeA = a.createdAt || 0;
        const timeB = b.createdAt || 0;
        return ordemDirecao === 'desc' ? timeB - timeA : timeA - timeB;
      }
    });

  useEffect(() => {
    const isMobile = typeof window !== 'undefined' && (window.innerWidth < 768 || /Mobi|Android/i.test(navigator.userAgent));
    const savedModo = localStorage.getItem('dolloke_modo') as 'celular' | 'tv' | 'pc';
    if (savedModo) setModo(savedModo);
    else setModo(isMobile ? 'celular' : 'pc'); 

    const savedPlayer = localStorage.getItem('playerInfo');
    if (savedPlayer) setPlayerInfo(JSON.parse(savedPlayer));

    carregarBiblioteca();
    
    const sse = new EventSource('/api/sse');
    sse.onmessage = (event) => { try { setGlobalState(JSON.parse(event.data)); } catch (e) {} };
    sse.onerror = () => sse.close();
    return () => sse.close();
  }, []);

  const alterarModo = (novoModo: 'celular' | 'tv' | 'pc') => {
    setModo(novoModo);
    localStorage.setItem('dolloke_modo', novoModo);
  };

  const enviarAcaoFila = async (body: any) => {
    try { await fetch('/api/fila', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } 
    catch (error) { console.error('Erro de conexão:', error); }
  };

  const carregarBiblioteca = async () => {
    try {
      const res = await fetch('/api/biblioteca');
      setBibliotecaLocal(await res.json());
    } catch (e) {}
  };

  const handleCantar = () => {
    const prox = globalState.fila.find(m => m.status === 'pronto');
    if (!prox) return alert("Nenhuma música está pronta na fila ainda!");
    if (modo === 'pc') {
      if (!playerInfo) setShowReg(true); 
      else setAskLobby(true); 
    } else {
      enviarAcaoFila({ action: 'SET_HOST_TYPE', type: 'tv' });
      enviarAcaoFila({ action: 'PLAY', id: prox.id });
    }
  };

  const tirarFoto = async () => {
    setIsCapturing(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (err) {
      alert("Sem acesso à câmera!");
      setIsCapturing(false);
    }
  };

  const capturarCanvas = () => {
    const canvas = document.createElement('canvas');
    if (videoRef.current) {
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      canvas.getContext('2d')?.drawImage(videoRef.current, 0, 0);
      const data = canvas.toDataURL('image/jpeg', 0.8);
      (videoRef.current.srcObject as MediaStream)?.getTracks().forEach(t => t.stop());
      registrarPlayer(data);
    }
  };

  const registrarPlayer = (foto: string | null) => {
    const p = { id: Date.now().toString(), nome: tempNome || 'Voz Misteriosa', foto };
    setPlayerInfo(p);
    localStorage.setItem('playerInfo', JSON.stringify(p));
    setShowReg(false);
    setIsCapturing(false);
    if (modo === 'pc') setAskLobby(true);
  };

  const handleLobbyDecision = async (maisAlguem: boolean) => {
    setAskLobby(false);
    const prox = globalState.fila.find(m => m.status === 'pronto');
    if (!prox) return;

    if (maisAlguem) {
      await enviarAcaoFila({ action: 'SET_HOST_TYPE', type: 'tv' });
      await enviarAcaoFila({ action: 'PLAY', id: prox.id });
      await enviarAcaoFila({ action: 'JOIN_LOBBY', player: playerInfo });
    } else {
      await enviarAcaoFila({ action: 'SET_HOST_TYPE', type: 'pc' }); // Se está sozinho, host é PC (liga mic nativo)
      await enviarAcaoFila({ action: 'PLAY', id: prox.id });
      await enviarAcaoFila({ action: 'JOIN_LOBBY', player: playerInfo });
      await enviarAcaoFila({ action: 'START_SONG' });
    }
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

  useEffect(() => {
    if (modo === 'celular') return; 
    const processarFilaDeDownload = async () => {
      const isBusy = globalState.fila.some((item: any) => item.status === 'Baixando...' || item.status === 'Processando Áudio...');
      if (isBusy) return;

      const nextItem = globalState.fila.find((item: any) => item.status === 'Na Fila de Download');
      if (!nextItem || !nextItem.ytUrl) return;

      await enviarAcaoFila({ action: 'UPDATE_DATA', id: nextItem.id, status: 'Baixando...' });
      try {
        const response = await fetch('/api/processar', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ytUrl: nextItem.ytUrl, lyrics: nextItem.lrcText, titulo: nextItem.titulo })
        });
        const data = await response.json();
        if (data.success && data.folder) {
          await enviarAcaoFila({ 
            action: 'UPDATE_DATA', id: nextItem.id, status: 'Processando Áudio...',
            instrumentalUrl: `/api/stream?folder=${data.folder}&type=instrumental`, vocalsUrl: `/api/stream?folder=${data.folder}&type=vocal`
          });
          iniciarMonitoramento(nextItem.id, data.folder);
        } else { await enviarAcaoFila({ action: 'UPDATE_DATA', id: nextItem.id, status: 'Erro' }); }
      } catch (e) { await enviarAcaoFila({ action: 'UPDATE_DATA', id: nextItem.id, status: 'Erro' }); }
    };
    processarFilaDeDownload();
  }, [globalState.fila, modo]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault(); 
    if (!query) return;
    setIsSearching(true); setSearchDone(false); setSelectedYt(null); setSelectedLrc(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      setYtResults(data.videos || []); setLrcResults(data.lyrics || []);
      setSearchDone(true);
    } catch { alert("Erro na busca."); } finally { setIsSearching(false); }
  };

  const dispararProcessamento = async (letra: string, titulo: string) => {
    if (!selectedYt) return;
    const nova: FilaItem = { id: Date.now().toString(), titulo, thumbnailUrl: selectedYt.thumbnail, status: 'Na Fila de Download', lrcText: letra, ytUrl: selectedYt.url };
    await enviarAcaoFila({ action: 'ADD', item: nova });
    setShowModal(false); setManualLyrics(''); setSelectedYt(null); setSelectedLrc(null); setQuery(''); setYtResults([]); setLrcResults([]); setSearchDone(false);
  };

  if (showReg) {
    return (
      <div className="fixed inset-0 z-[200] bg-black flex items-center justify-center p-6 font-sans">
        <div className="bg-zinc-900 p-10 rounded-[3rem] border border-zinc-800 w-full max-w-md shadow-2xl text-center">
          <h2 className="text-3xl font-black mb-8 text-white">Criar Avatar</h2>
          {isCapturing ? (
            <div className="flex flex-col gap-4 animate-in fade-in zoom-in">
              <video ref={videoRef} autoPlay playsInline className="w-full h-64 object-cover rounded-3xl border-4 border-emerald-500 mb-2 shadow-[0_0_30px_rgba(16,185,129,0.3)]" />
              <button onClick={capturarCanvas} className="w-full py-5 bg-emerald-500 text-black rounded-2xl font-black text-xl hover:scale-105 transition-transform shadow-xl cursor-pointer">📸 CAPTURAR</button>
              <button onClick={() => {setIsCapturing(false); (videoRef.current?.srcObject as MediaStream)?.getTracks().forEach(t => t.stop());}} className="text-zinc-500 font-bold hover:text-white transition-colors cursor-pointer">Cancelar Câmera</button>
            </div>
          ) : (
            <div className="flex flex-col gap-4 animate-in fade-in">
              <input className="w-full bg-zinc-950 border border-zinc-800 p-5 rounded-2xl mb-4 text-center text-xl font-bold text-white outline-none focus:border-emerald-500 transition-colors" value={tempNome} onChange={e => setTempNome(e.target.value)} placeholder="Seu Nome Artístico" />
              <button onClick={tirarFoto} className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black text-lg hover:scale-105 transition-transform shadow-xl cursor-pointer">TIRAR FOTO 📸</button>
              <button onClick={() => registrarPlayer(null)} className="w-full py-5 bg-zinc-800 text-zinc-300 hover:text-white rounded-2xl font-black text-lg transition-colors cursor-pointer">CANTAR SEM FOTO</button>
              <button onClick={() => setShowReg(false)} className="mt-4 text-zinc-600 font-bold hover:text-zinc-400 cursor-pointer">Voltar</button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (askLobby) {
    return (
      <div className="fixed inset-0 z-[200] bg-black/90 backdrop-blur-sm flex items-center justify-center p-6 font-sans">
        <div className="bg-zinc-900 p-10 rounded-[3rem] border border-zinc-800 w-full max-w-lg shadow-2xl text-center animate-in zoom-in-95 duration-300">
          <h2 className="text-3xl font-black mb-4 text-white">Modo Multijogador?</h2>
          <p className="text-zinc-400 text-lg mb-8">Mais alguém vai entrar nesta música pelo celular para cantar consigo?</p>
          <div className="flex gap-4">
            <button onClick={() => handleLobbyDecision(true)} className="flex-1 py-6 bg-indigo-600 text-white rounded-2xl font-black text-xl hover:scale-105 transition-transform shadow-xl cursor-pointer">SIM, ABRIR LOBBY</button>
            <button onClick={() => handleLobbyDecision(false)} className="flex-1 py-6 bg-emerald-500 text-black rounded-2xl font-black text-xl hover:scale-105 transition-transform shadow-xl cursor-pointer">NÃO, SÓ EU</button>
          </div>
          <button onClick={() => setAskLobby(false)} className="mt-6 text-zinc-600 font-bold hover:text-zinc-400 cursor-pointer">Cancelar Música</button>
        </div>
      </div>
    );
  }

  if ((modo === 'tv' || modo === 'pc') && globalState.tocando) {
    const isLobbyPhase = globalState.tocando.fase === 'lobby';
    return (
      <div className="h-screen w-full bg-black flex overflow-hidden font-sans">
        <div className="w-80 bg-zinc-950 border-r border-zinc-800 flex flex-col h-full shrink-0">
          <div className="p-6 border-b border-zinc-800">
            <h2 className="text-xl font-black text-emerald-400 tracking-tighter mb-4">DOLLOKE {modo.toUpperCase()}</h2>
            <button onClick={() => enviarAcaoFila({ action: 'FINISH' })} className="w-full bg-red-500/10 text-red-500 border border-red-500/30 hover:bg-red-500 hover:text-white py-3 rounded-xl font-bold transition-colors cursor-pointer flex items-center justify-center gap-2">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" /></svg>
              Encerrar Atual
            </button>
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar p-4 flex flex-col gap-6">
            <div>
              <h3 className="text-xs font-black text-zinc-500 uppercase tracking-widest mb-3">Próximas na Fila</h3>
              {globalState.fila.filter(i => i.status === 'pronto').length === 0 && <p className="text-zinc-600 text-sm">Nenhuma pronta.</p>}
              {globalState.fila.map((item, idx) => (
                <div key={item.id} className="flex gap-3 items-center mb-3 opacity-70">
                  <span className="text-zinc-600 font-bold text-xs w-3">{idx + 1}</span>
                  {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-8 h-8 rounded object-cover" />}
                  <p className="text-xs font-bold text-white truncate flex-1">{item.titulo}</p>
                </div>
              ))}
            </div>
            <div>
              <h3 className="text-xs font-black text-zinc-500 uppercase tracking-widest mb-3">Histórico</h3>
              {globalState.historico.slice(0, 5).map((item, idx) => (
                <div key={idx} className="flex gap-3 items-center mb-3 opacity-40 grayscale">
                  {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-8 h-8 rounded object-cover" />}
                  <p className="text-xs font-bold text-white truncate flex-1">{item.titulo}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-8 relative">
          {isLobbyPhase ? (
            <div className="text-center w-full max-w-4xl animate-in zoom-in duration-700">
              <h1 className="text-zinc-500 font-black uppercase tracking-[0.5em] mb-4 text-xl">Lobby de Entrada</h1>
              <h2 className="text-5xl font-black text-white mb-12 drop-shadow-2xl">{globalState.tocando.titulo}</h2>
              <div className="flex flex-wrap gap-8 justify-center mb-12 min-h-[150px]">
                {globalState.jogadores?.map((j: any) => (
                  <div key={j.id} className="flex flex-col items-center animate-bounce-slow">
                    <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-emerald-400 to-indigo-500 p-1">
                      <div className="w-full h-full bg-zinc-900 rounded-full flex items-center justify-center text-3xl overflow-hidden">
                        {j.foto ? <img src={j.foto} className="w-full h-full object-cover" /> : '👤'}
                      </div>
                    </div>
                    <p className="mt-3 font-black text-emerald-400">{j.nome}</p>
                  </div>
                ))}
                {globalState.jogadores?.length === 0 && <p className="text-zinc-600 text-2xl font-bold italic animate-pulse">Aguardando cantores...</p>}
              </div>
              {globalState.jogadores && globalState.jogadores.length > 0 && (
                <button onClick={() => enviarAcaoFila({action:'START_SONG'})} className="bg-white text-black px-16 py-5 rounded-full font-black text-2xl hover:scale-105 transition-all shadow-xl cursor-pointer">
                  COMEÇAR O SHOW 🎤
                </button>
              )}
            </div>
          ) : (
            <KaraokePlayer 
              lrcText={globalState.tocando.lrcText!} 
              instrumentalUrl={globalState.tocando.instrumentalUrl!} 
              vocalsUrl={globalState.tocando.vocalsUrl!}
              thumbnailUrl={globalState.tocando.thumbnailUrl || undefined}
              jogadores={globalState.jogadores || []}
              isMicEnabled={modo === 'pc' && globalState.jogadores?.some((j:any) => j.id === playerInfo?.id)} 
              playerId={playerInfo?.id}
              onFinish={() => enviarAcaoFila({ action: 'FINISH' })}
            />
          )}
        </div>
      </div>
    );
  }

  const hasPronto = globalState.fila.some(i => i.status === 'pronto');

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 font-sans p-4 md:p-8 flex flex-col md:flex-row gap-8 pb-32">
      
      {/* A MÁGICA DA ORDEM NA TELA INICIAL
        No Mobile (Padrão): A Biblioteca fica na ordem 2 (em baixo), A Fila fica na ordem 1 (em cima).
        No Desktop (md): A Biblioteca volta a ser order-1 (Esquerda) e Fila order-2 (Direita).
      */}
      <div className="flex-1 flex flex-col gap-6 order-2 md:order-1">
        <div className="bg-[#121214] p-4 rounded-3xl border border-zinc-800 shadow-lg flex flex-col sm:flex-row justify-between items-center gap-4">
          <h1 className="text-3xl font-black text-white tracking-tighter">DOLLOKE</h1>
          <div className="flex gap-2 bg-zinc-950 p-2 rounded-2xl border border-zinc-800">
            <button onClick={() => alterarModo('tv')} className={`px-4 py-3 rounded-xl font-black text-sm transition-all flex items-center gap-2 cursor-pointer ${modo === 'tv' ? 'bg-indigo-500/20 border border-indigo-500 text-indigo-400 shadow-[0_0_15px_rgba(99,102,241,0.4)]' : 'text-zinc-500 hover:text-zinc-300'}`}>📺 Modo TV</button>
            <button onClick={() => alterarModo('pc')} className={`px-4 py-3 rounded-xl font-black text-sm transition-all flex items-center gap-2 cursor-pointer ${modo === 'pc' ? 'bg-emerald-500/20 border border-emerald-500 text-emerald-400 shadow-[0_0_15px_rgba(52,211,153,0.4)]' : 'text-zinc-500 hover:text-zinc-300'}`}>🎤 Modo PC</button>
            <button onClick={() => alterarModo('celular')} className={`px-4 py-3 rounded-xl font-black text-sm transition-all flex items-center gap-2 cursor-pointer ${modo === 'celular' ? 'bg-amber-500/20 border border-amber-500 text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.4)]' : 'text-zinc-500 hover:text-zinc-300'}`}>📱 Celular</button>
          </div>
        </div>

        {hasPronto && !globalState.tocando && (
          <button onClick={handleCantar} className="w-full bg-emerald-500 text-black py-8 rounded-[2.5rem] font-black text-3xl hover:scale-[1.02] active:scale-95 transition-all shadow-[0_20px_50px_rgba(16,185,129,0.3)] cursor-pointer uppercase tracking-widest">
            Cantar Agora 🎤
          </button>
        )}

        <form onSubmit={handleSearch} className="flex gap-4">
          <input type="search" className="flex-1 bg-[#121214] border border-zinc-800 text-white px-6 py-5 rounded-2xl focus:outline-none focus:border-emerald-500 transition-all text-lg shadow-inner" placeholder="Buscar no YouTube..." value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="submit" disabled={isSearching} className="bg-white text-black px-10 py-5 rounded-2xl font-bold hover:scale-105 active:scale-95 transition-transform shadow-lg cursor-pointer">{isSearching ? '...' : 'Buscar'}</button>
        </form>

        <section>
          {/* ORDENAÇÃO COM ÍCONES E DIRECIONAL */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 px-2 gap-4">
            <h2 className="text-xl font-bold text-zinc-400">{query ? 'Resultados no seu PC' : 'Sua Biblioteca Local'}</h2>
            
            {!query && (
              <div className="flex items-center gap-2 bg-zinc-950 p-1.5 rounded-xl border border-zinc-800">
                <span className="text-[10px] font-black text-zinc-600 uppercase tracking-widest px-2 hidden sm:block">Ordenar por</span>
                
                {/* Botão de Data (Relógio) */}
                <button 
                  onClick={() => setOrdemTipo('adicao')} 
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${ordemTipo === 'adicao' ? 'bg-emerald-500/20 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'}`}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  Recentes
                </button>

                {/* Botão de Ordem Alfabética (A-Z) */}
                <button 
                  onClick={() => setOrdemTipo('alfabetica')} 
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${ordemTipo === 'alfabetica' ? 'bg-emerald-500/20 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'}`}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M3 4h18M3 12h18M3 20h18" /></svg>
                  A-Z
                </button>

                <div className="w-px h-6 bg-zinc-800 mx-1"></div>

                {/* Botão Direcional (Seta Cima/Baixo) */}
                <button 
                  onClick={() => setOrdemDirecao(prev => prev === 'desc' ? 'asc' : 'desc')} 
                  className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Inverter Ordem"
                >
                  {ordemDirecao === 'asc' ? (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" /></svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
                  )}
                </button>
              </div>
            )}
          </div>
          
          <div className="flex flex-col gap-3">
            {bibliotecaProcessada.map(item => (
              <div key={item.id} className="group flex items-center justify-between p-4 bg-[#121214] hover:bg-[#18181b] rounded-2xl transition-colors border border-zinc-800/50 hover:border-zinc-700 cursor-default">
                <div className="flex items-center gap-4">
                  {item.thumbnailUrl ? <img src={item.thumbnailUrl} className="w-14 h-14 rounded-xl object-cover shadow-sm" /> : <div className="w-14 h-14 bg-zinc-800 rounded flex items-center justify-center">🎵</div>}
                  <p className="font-bold text-base text-zinc-200">{item.titulo}</p>
                </div>
                <button onClick={() => { const nova = { ...item, id: Date.now().toString(), status: 'pronto' }; enviarAcaoFila({ action: 'ADD', item: nova }); }} className="opacity-100 md:opacity-0 group-hover:opacity-100 bg-zinc-800 text-white hover:bg-emerald-500 hover:text-black px-6 py-3 rounded-xl font-bold text-sm transition-all cursor-pointer">+ Adicionar à Fila</button>
              </div>
            ))}
          </div>
        </section>

        {searchDone && ytResults.length > 0 && (
          <section className="bg-[#121214] p-8 rounded-[2.5rem] border border-zinc-800 mt-4 animate-in fade-in shadow-2xl">
            <h2 className="text-2xl font-black mb-8 text-white">Resultados Online</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div>
                <h3 className="text-xs font-black text-zinc-500 mb-4 uppercase tracking-widest">1. Selecione o Áudio</h3>
                <div className="flex flex-col gap-3 max-h-[400px] overflow-y-auto custom-scrollbar pr-2">
                  {ytResults.map(yt => (
                    <div key={yt.id} onClick={() => setSelectedYt(yt)} className={`flex gap-4 p-3 rounded-2xl cursor-pointer transition-all border ${selectedYt?.id === yt.id ? 'bg-emerald-500/10 border-emerald-500' : 'bg-zinc-900 border-transparent hover:border-zinc-700'}`}>
                      <img src={yt.thumbnail} className="w-20 h-14 object-cover rounded-xl shrink-0" />
                      <div className="flex-1 min-w-0 flex flex-col justify-center">
                        <p className="text-sm font-bold line-clamp-1 text-zinc-200">{yt.title}</p>
                        <p className="text-[10px] text-zinc-500 mt-1 truncate">{yt.author} • <span className="font-mono text-zinc-400">{yt.durationText}</span></p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="text-xs font-black text-zinc-500 mb-4 uppercase tracking-widest">2. Selecione a Letra</h3>
                <div className="flex flex-col gap-3 max-h-[400px] overflow-y-auto custom-scrollbar pr-2">
                  {lrcResults.map(lrc => (
                    <div key={lrc.id} onClick={() => setSelectedLrc(lrc)} className={`p-5 rounded-2xl cursor-pointer transition-all border ${selectedLrc?.id === lrc.id ? 'bg-emerald-500/10 border-emerald-500' : 'bg-zinc-900 border-transparent hover:border-zinc-700'}`}>
                      <div className="flex justify-between items-start">
                        <p className="text-sm font-bold truncate flex-1 text-zinc-200">{lrc.trackName}</p>
                        {lrc.syncedLyrics && <span className="text-[9px] font-black bg-emerald-500 text-black px-2 py-1 rounded-md ml-2">SYNC</span>}
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-2 truncate">{lrc.artistName} • {formatarTempo(lrc.duration)}</p>
                    </div>
                  ))}
                  {selectedYt && (
                    <div className="mt-4 flex flex-col gap-3 pt-4 border-t border-zinc-800">
                      <button onClick={() => setShowModal(true)} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 py-4 rounded-xl text-sm font-bold transition-colors cursor-pointer">✍️ Adicionar letra manualmente</button>
                      <button onClick={() => dispararProcessamento("", selectedYt.title)} className="bg-zinc-900 hover:bg-zinc-800 text-zinc-500 py-4 rounded-xl text-sm font-bold transition-colors cursor-pointer">🔇 Continuar sem letra</button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            {selectedYt && selectedLrc && (
              <button onClick={() => dispararProcessamento(selectedLrc.syncedLyrics || selectedLrc.plainLyrics || "", selectedLrc.trackName)} className="w-full mt-8 bg-white text-black py-5 rounded-2xl font-black text-xl hover:scale-[1.02] active:scale-95 transition-all shadow-xl cursor-pointer">↓ Baixar e Adicionar à Fila</button>
            )}
          </section>
        )}
      </div>

      <div className="w-full md:w-[450px] flex flex-col gap-6 lg:sticky lg:top-8 h-fit max-h-[90vh] overflow-y-auto custom-scrollbar pr-2 order-1 md:order-2">
        <div className="bg-[#121214] rounded-[2.5rem] p-8 border border-zinc-800 shadow-xl">
          <h2 className="text-2xl font-black border-b border-zinc-800 pb-6 mb-6 text-white">Fila de Músicas</h2>
          {globalState.fila.length === 0 && <p className="text-zinc-600 text-center py-10 font-bold">Fila vazia.</p>}
          <div className="flex flex-col gap-4">
            {globalState.fila.map((item: any, index: any) => (
              <div key={item.id} className={`p-4 rounded-2xl border transition-all ${item.status === 'Baixando...' || item.status === 'Processando Áudio...' ? 'bg-amber-950/10 border-amber-900/30' : 'bg-zinc-900 border-zinc-800'}`}>
                <div className="flex gap-4 items-center">
                  <span className="text-zinc-600 font-black text-xl w-6 text-center">{index + 1}</span>
                  {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-14 h-14 object-cover rounded-xl shadow-sm" />}
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm truncate text-zinc-200">{item.titulo}</p>
                    <div className="flex items-center gap-2 mt-2">
                      {item.status !== 'pronto' && item.status !== 'Na Fila de Download' && <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></div>}
                      <p className={`text-[10px] font-black uppercase tracking-widest ${item.status === 'pronto' ? 'text-emerald-500' : 'text-amber-500'}`}>{item.status}</p>
                    </div>
                  </div>
                </div>
                <div className="flex justify-between items-center mt-4 pt-4 border-t border-zinc-800/50">
                  <div className="flex gap-2">
                    <button onClick={() => enviarAcaoFila({ action: 'MOVE', index, direction: -1 })} className="text-zinc-400 hover:text-white bg-zinc-800 px-4 py-2 rounded-xl transition-colors cursor-pointer">↑</button>
                    <button onClick={() => enviarAcaoFila({ action: 'MOVE', index, direction: 1 })} className="text-zinc-400 hover:text-white bg-zinc-800 px-4 py-2 rounded-xl transition-colors cursor-pointer">↓</button>
                  </div>
                  <button onClick={() => enviarAcaoFila({ action: 'REMOVE', id: item.id })} className="text-red-400 bg-red-500/10 hover:bg-red-500 hover:text-white px-5 py-2 rounded-xl transition-colors cursor-pointer font-bold text-xs">Remover</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {globalState.historico.length > 0 && (
          <div className="bg-[#121214] rounded-[2.5rem] p-8 border border-zinc-800 shadow-xl">
            <h2 className="text-xl font-black border-b border-zinc-800 pb-4 mb-6 text-white">Já Tocaram</h2>
            <div className="flex flex-col gap-3">
              {globalState.historico.slice(0, 10).map((item: any, i: any) => (
                <div key={i} className="flex gap-4 items-center bg-zinc-900/50 p-3 rounded-2xl border border-zinc-800/50">
                  {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-12 h-12 object-cover rounded-lg grayscale opacity-60" />}
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm text-zinc-400 truncate">{item.titulo}</p>
                    {item.leaderboard && item.leaderboard.length > 0 && (
                      <p className="text-[10px] text-amber-500 font-bold mt-1">🏆 {item.leaderboard[0].nome} ({item.leaderboard[0].score} pts)</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-[#18181b] w-full max-w-2xl rounded-3xl border border-zinc-800 p-8 shadow-2xl">
            <h2 className="text-2xl font-bold mb-2">Letra Manual</h2>
            <textarea className="w-full h-80 bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-zinc-100 focus:outline-none focus:border-emerald-500 mb-6 custom-scrollbar resize-none font-sans" value={manualLyrics} onChange={(e) => setManualLyrics(e.target.value)} />
            <div className="flex gap-4">
              <button onClick={() => setShowModal(false)} className="flex-1 py-4 rounded-2xl font-bold text-zinc-400 hover:bg-zinc-800 cursor-pointer">Cancelar</button>
              <button onClick={() => dispararProcessamento(manualLyrics, selectedYt.title)} className="flex-2 px-12 py-4 rounded-2xl font-bold bg-emerald-500 text-black hover:bg-emerald-400 shadow-xl cursor-pointer">Adicionar</button>
            </div>
          </div>
        </div>
      )}

      {globalState.tocando && modo === 'celular' && (
        <div className="fixed bottom-0 left-0 right-0 p-6 z-[100] bg-gradient-to-t from-black via-[#09090b] to-transparent pt-12 pointer-events-none">
          <div className="pointer-events-auto max-w-md mx-auto w-full">
            {globalState.tocando.fase === 'lobby' ? (
              !playerInfo ? (
                <button onClick={() => setShowReg(true)} className="w-full bg-emerald-500 text-black py-6 rounded-3xl font-black text-xl shadow-[0_10px_40px_rgba(16,185,129,0.3)] hover:scale-105 transition-all cursor-pointer">ENTRAR NO LOBBY 🎤</button>
              ) : (
                <button onClick={() => enviarAcaoFila({ action: 'JOIN_LOBBY', player: playerInfo })} className={`w-full py-6 rounded-3xl font-black text-xl shadow-2xl transition-all cursor-pointer ${globalState.jogadores?.find((j:any) => j.id === playerInfo.id) ? 'bg-zinc-800 text-emerald-500 shadow-none cursor-default' : 'bg-indigo-600 text-white hover:scale-105 shadow-[0_10px_40px_rgba(79,70,229,0.3)]'}`}>
                  {globalState.jogadores?.find((j:any) => j.id === playerInfo.id) ? 'PRONTO NO LOBBY ✅' : 'CONFIRMAR PRESENÇA'}
                </button>
              )
            ) : (
              globalState.jogadores?.find((j:any) => j.id === playerInfo?.id) ? (
                <MicrofoneCelular tocando={globalState.tocando} playerId={playerInfo.id} jogador={playerInfo} />
              ) : (
                <div className="bg-zinc-900 p-6 rounded-3xl text-center text-zinc-400 font-bold border border-zinc-800 shadow-xl">Partida em andamento... aguarde a próxima!</div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}