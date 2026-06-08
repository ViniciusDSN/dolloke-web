"use client";
import React, { useState, useEffect, useRef, useCallback } from 'react';
import KaraokePlayer from './components/KaraokePlayer';
import MicrofoneCelular from './components/MicrofoneCelular';
import { formatTime } from './utils/audio';

// ==========================================
// TIPOS
// ==========================================
type FilaItem = {
  id: string;
  titulo: string;
  thumbnailUrl: string | null;
  instrumentalUrl?: string;
  vocalsUrl?: string;
  lrcText?: string;
  status: string;
  ytUrl?: string;
  fase?: 'lobby' | 'cantando';
};

type GlobalState = {
  fila: FilaItem[];
  historico: FilaItem[];
  tocando: FilaItem | null;
  jogadores?: any[];
  config?: any;
};

// ==========================================
// COMPONENTE: FILA DE MÚSICAS
// ==========================================
function FilaMusicas({ fila, onAction }: { fila: FilaItem[]; onAction: (body: any) => void }) {
  const handleRetry = async (item: any) => {
    // Limpar a pasta de erro no backend antes de reprocessar
    try {
      await fetch('/api/limpar-erro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titulo: item.titulo })
      });
    } catch {}
    onAction({ action: 'UPDATE_DATA', id: item.id, status: 'Na Fila de Download' });
  };

  return (
    <div className="bg-[#121214] rounded-4xl md:rounded-[2.5rem] p-5 md:p-8 border border-zinc-800 shadow-xl">
      <h2 className="text-xl md:text-2xl font-black border-b border-zinc-800 pb-4 md:pb-6 mb-4 md:mb-6 text-white flex items-center gap-3">
        Fila de Músicas
        {fila.length > 0 && <span className="text-xs font-bold bg-zinc-800 text-zinc-400 px-2.5 py-1 rounded-full">{fila.length}</span>}
      </h2>
      {fila.length === 0 && <p className="text-zinc-600 text-center py-8 md:py-10 font-bold">Fila vazia.</p>}
      <div className="flex flex-col gap-3 md:gap-4">
        {fila.map((item: any, index: number) => {
          const isError = item.status?.startsWith('Erro');
          const isProcessing = item.status === 'Baixando...' || item.status === 'Processando Áudio...';

          return (
          <div key={item.id} className={`p-3 md:p-4 rounded-xl md:rounded-2xl border transition-all ${isError ? 'bg-red-950/20 border-red-900/50' : isProcessing ? 'bg-amber-950/10 border-amber-900/30' : 'bg-zinc-900 border-zinc-800'}`}>
            <div className="flex gap-3 md:gap-4 items-center">
              <span className="text-zinc-600 font-black text-lg md:text-xl w-5 md:w-6 text-center">{index + 1}</span>
              {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-12 h-12 md:w-14 md:h-14 object-cover rounded-lg md:rounded-xl shadow-sm" />}
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm truncate text-zinc-200">{item.titulo}</p>
                <div className="flex items-center gap-2 mt-1.5 md:mt-2">
                  {isError ? (
                    <div className="w-2 h-2 rounded-full bg-red-500"></div>
                  ) : isProcessing ? (
                    <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></div>
                  ) : item.status === 'pronto' ? null : (
                    item.status !== 'Na Fila de Download' && <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></div>
                  )}
                  <p className={`text-[9px] md:text-[10px] font-black uppercase tracking-widest ${
                    isError ? 'text-red-400' : item.status === 'pronto' ? 'text-emerald-500' : 'text-amber-500'
                  }`}>
                    {isError ? 'ERRO NO PROCESSAMENTO' : item.status}
                  </p>
                </div>
              </div>
            </div>

            {/* Mensagem de erro expandida */}
            {isError && (
              <div className="mt-3 mx-1">
                <p className="text-[10px] md:text-xs text-red-300/80 bg-red-950/40 p-3 rounded-lg border border-red-900/30 leading-relaxed wrap-break-word">
                  {item.status.replace('Erro: ', '')}
                </p>
              </div>
            )}

            <div className="flex justify-between items-center mt-3 md:mt-4 pt-3 md:pt-4 border-t border-zinc-800/50">
              <div className="flex gap-1.5 md:gap-2">
                {isError ? (
                  <button onClick={() => handleRetry(item)} className="text-amber-400 bg-amber-500/10 hover:bg-amber-500 hover:text-black px-4 md:px-5 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer font-bold text-xs flex items-center gap-1.5">
                    ↻ Tentar Novamente
                  </button>
                ) : (
                  <>
                    <button onClick={() => onAction({ action: 'MOVE', index, direction: -1 })} className="text-zinc-400 hover:text-white bg-zinc-800 px-3 md:px-4 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer text-sm">↑</button>
                    <button onClick={() => onAction({ action: 'MOVE', index, direction: 1 })} className="text-zinc-400 hover:text-white bg-zinc-800 px-3 md:px-4 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer text-sm">↓</button>
                  </>
                )}
              </div>
              <button onClick={() => onAction({ action: 'REMOVE', id: item.id })} className="text-red-400 bg-red-500/10 hover:bg-red-500 hover:text-white px-4 md:px-5 py-1.5 md:py-2 rounded-lg md:rounded-xl transition-colors cursor-pointer font-bold text-xs">Remover</button>
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
}

// ==========================================
// COMPONENTE: HISTÓRICO
// ==========================================
function Historico({ historico }: { historico: any[] }) {
  if (historico.length === 0) return null;
  return (
    <div className="bg-[#121214] rounded-4xl md:rounded-[2.5rem] p-5 md:p-8 border border-zinc-800 shadow-xl">
      <h2 className="text-lg md:text-xl font-black border-b border-zinc-800 pb-3 md:pb-4 mb-4 md:mb-6 text-white">Já Tocaram</h2>
      <div className="flex flex-col gap-2.5 md:gap-3">
        {historico.slice(0, 10).map((item: any, i: number) => (
          <div key={i} className="flex gap-3 md:gap-4 items-center bg-zinc-900/50 p-2.5 md:p-3 rounded-xl md:rounded-2xl border border-zinc-800/50">
            {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-10 h-10 md:w-12 md:h-12 object-cover rounded-lg grayscale opacity-60" />}
            <div className="flex-1 min-w-0">
              <p className="font-bold text-xs md:text-sm text-zinc-400 truncate">{item.titulo}</p>
              {item.leaderboard && item.leaderboard.length > 0 && (
                <p className="text-[9px] md:text-[10px] text-amber-500 font-bold mt-1">🏆 {item.leaderboard[0].nome} ({item.leaderboard[0].score} pts)</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ==========================================
// PÁGINA PRINCIPAL
// ==========================================
export default function Home() {
  const [globalState, setGlobalState] = useState<GlobalState>({ fila: [], historico: [], tocando: null, jogadores: [] });

  const [modo, setModo] = useState<'celular' | 'tv' | 'pc'>('celular');

  const [localPlayers, setLocalPlayers] = useState<any[]>([]);
  const [mobilePlayer, setMobilePlayer] = useState<{ id: string; nome: string; foto: string | null } | null>(null);

  const [showReg, setShowReg] = useState(false);
  const [tempNome, setTempNome] = useState('');
  const [isCapturing, setIsCapturing] = useState(false);

  const [audioDevices, setAudioDevices] = useState<{ deviceId: string; label: string }[]>([]);
  const [selectedMic, setSelectedMic] = useState('');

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
  const [ordemTipo, setOrdemTipo] = useState<'adicao' | 'alfabetica'>('adicao');
  const [ordemDirecao, setOrdemDirecao] = useState<'desc' | 'asc'>('desc');
  const pollingRef = useRef<NodeJS.Timeout | null>(null);
  const sseRef = useRef<EventSource | null>(null);
  const sseReconnectRef = useRef<NodeJS.Timeout | null>(null);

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

  // SSE com auto-reconexão
  const connectSSE = useCallback(() => {
    if (sseRef.current) sseRef.current.close();

    const sse = new EventSource('/api/sse');
    sseRef.current = sse;

    sse.onmessage = (event) => {
      try { setGlobalState(JSON.parse(event.data)); } catch {}
    };

    sse.onerror = () => {
      sse.close();
      sseRef.current = null;
      // Auto-reconexão com delay de 2s
      if (sseReconnectRef.current) clearTimeout(sseReconnectRef.current);
      sseReconnectRef.current = setTimeout(connectSSE, 2000);
    };
  }, []);

  useEffect(() => {
    const isMobile = typeof window !== 'undefined' && (window.innerWidth < 768 || /Mobi|Android/i.test(navigator.userAgent));
    const savedModo = localStorage.getItem('dolloke_modo') as 'celular' | 'tv' | 'pc';
    if (savedModo) setModo(savedModo);
    else setModo(isMobile ? 'celular' : 'pc');

    const savedPlayer = localStorage.getItem('mobilePlayer');
    if (savedPlayer) setMobilePlayer(JSON.parse(savedPlayer));

    carregarBiblioteca();
    connectSSE();

    return () => {
      sseRef.current?.close();
      if (sseReconnectRef.current) clearTimeout(sseReconnectRef.current);
    };
  }, [connectSSE]);

  const alterarModo = (novoModo: 'celular' | 'tv' | 'pc') => {
    setModo(novoModo);
    localStorage.setItem('dolloke_modo', novoModo);
  };

  const enviarAcaoFila = useCallback(async (body: any) => {
    try {
      await fetch('/api/fila', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    } catch (error) {
      console.error('Erro de conexão:', error);
    }
  }, []);

  const carregarBiblioteca = async () => {
    try {
      const res = await fetch('/api/biblioteca');
      setBibliotecaLocal(await res.json());
    } catch {}
  };

  const handleCantar = async () => {
    const prox = globalState.fila.find(m => m.status === 'pronto');
    if (!prox) return alert("Nenhuma música está pronta na fila ainda!");

    // Unificado: SET_HOST_TYPE + PLAY em uma sequência com await
    const hostType = modo === 'pc' ? 'pc' : 'tv';
    await enviarAcaoFila({ action: 'SET_HOST_TYPE', type: hostType });
    await enviarAcaoFila({ action: 'PLAY', id: prox.id });
  };

  // Mapeamento de Microfones para o PC
  const abrirRegistro = async () => {
    setShowReg(true);
    if (modo === 'pc') {
      try {
        await navigator.mediaDevices.getUserMedia({ audio: true });
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioInputs = devices.filter(d => d.kind === 'audioinput');
        setAudioDevices(audioInputs);
        if (audioInputs.length > 0) setSelectedMic(audioInputs[0].deviceId);
      } catch (err) {
        console.error("Erro ao listar microfones", err);
      }
    }
  };

  const tirarFoto = async () => {
    setIsCapturing(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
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
    const p = {
      id: Date.now().toString(),
      nome: tempNome || 'Voz Misteriosa',
      foto,
      deviceId: modo === 'pc' ? selectedMic : undefined
    };

    if (modo === 'pc') {
      const novaLista = [...localPlayers, p];
      setLocalPlayers(novaLista);
      if (globalState.tocando?.fase === 'lobby') {
        enviarAcaoFila({ action: 'JOIN_LOBBY', player: p });
      }
    } else {
      setMobilePlayer(p);
      localStorage.setItem('mobilePlayer', JSON.stringify(p));
      if (globalState.tocando?.fase === 'lobby') {
        enviarAcaoFila({ action: 'JOIN_LOBBY', player: p });
      }
    }

    setShowReg(false);
    setIsCapturing(false);
    setTempNome('');
  };

  const iniciarMonitoramento = async (idItem: string, pastaDaMusica: string) => {
    const startTime = Date.now();
    const TIMEOUT_MS = 10 * 60 * 1000; // 10 minutos

    pollingRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/status?folder=${encodeURIComponent(pastaDaMusica)}`);
        const data = await res.json();

        // Erro detectado pelo backend (erro.json do Python)
        if (data.erro) {
          console.error(`[Dolloke] Erro no processamento de "${pastaDaMusica}": ${data.erro}`);
          await enviarAcaoFila({ action: 'UPDATE_DATA', id: idItem, status: `Erro: ${data.erro}` });
          if (pollingRef.current) clearInterval(pollingRef.current);
          return;
        }

        if (data.pronto) {
          await enviarAcaoFila({ action: 'UPDATE_DATA', id: idItem, status: 'pronto' });
          carregarBiblioteca();
          if (pollingRef.current) clearInterval(pollingRef.current);
          return;
        }

        // Timeout client-side como safety net
        if (Date.now() - startTime > TIMEOUT_MS) {
          console.error(`[Dolloke] Timeout de 10 minutos no processamento de "${pastaDaMusica}"`);
          await enviarAcaoFila({ action: 'UPDATE_DATA', id: idItem, status: 'Erro: Tempo limite excedido (10 min). O processo pode ter travado.' });
          if (pollingRef.current) clearInterval(pollingRef.current);
          return;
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
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ytUrl: nextItem.ytUrl, lyrics: nextItem.lrcText, titulo: nextItem.titulo })
        });
        const data = await response.json();
        if (data.success && data.folder) {
          await enviarAcaoFila({
            action: 'UPDATE_DATA', id: nextItem.id, status: 'Processando Áudio...',
            instrumentalUrl: `/api/stream?folder=${data.folder}&type=instrumental`,
            vocalsUrl: `/api/stream?folder=${data.folder}&type=vocal`
          });
          iniciarMonitoramento(nextItem.id, data.folder);
        } else {
          await enviarAcaoFila({ action: 'UPDATE_DATA', id: nextItem.id, status: 'Erro: O servidor falhou ao iniciar o processamento.' });
        }
      } catch {
        await enviarAcaoFila({ action: 'UPDATE_DATA', id: nextItem.id, status: 'Erro: Sem conexão com o servidor.' });
      }
    };
    processarFilaDeDownload();
  }, [globalState.fila, modo, enviarAcaoFila]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query) return;
    setIsSearching(true); setSearchDone(false); setSelectedYt(null); setSelectedLrc(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      setYtResults(data.videos || []);
      setLrcResults(data.lyrics || []);
      setSearchDone(true);
    } catch {
      alert("Erro na busca.");
    } finally {
      setIsSearching(false);
    }
  };

  const dispararProcessamento = async (letra: string, titulo: string) => {
    if (!selectedYt) return;
    const nova: FilaItem = { id: Date.now().toString(), titulo, thumbnailUrl: selectedYt.thumbnail, status: 'Na Fila de Download', lrcText: letra, ytUrl: selectedYt.url };
    await enviarAcaoFila({ action: 'ADD', item: nova });
    setShowModal(false); setManualLyrics(''); setSelectedYt(null); setSelectedLrc(null); setQuery(''); setYtResults([]); setLrcResults([]); setSearchDone(false);
  };

  const toggleOrdemDirecao = () => {
    setOrdemDirecao(prev => prev === 'desc' ? 'asc' : 'desc');
  };

  // ==========================================
  // SEÇÃO DE RESULTADOS ONLINE (reutilizável)
  // ==========================================
  const renderSearchResults = () => {
    if (!searchDone || ytResults.length === 0) return null;
    return (
      <section className="bg-[#121214] p-5 md:p-8 rounded-4xl md:rounded-[2.5rem] border border-zinc-800 mt-4 fade-scale shadow-2xl">
        <h2 className="text-xl md:text-2xl font-black mb-6 md:mb-8 text-white">Resultados Online</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
          <div>
            <h3 className="text-[10px] md:text-xs font-black text-zinc-500 mb-3 md:mb-4 uppercase tracking-widest">1. Selecione o Áudio</h3>
            <div className="flex flex-col gap-2.5 md:gap-3 max-h-[350px] md:max-h-[400px] overflow-y-auto custom-scrollbar pr-2">
              {ytResults.map(yt => (
                <div key={yt.id} onClick={() => setSelectedYt(yt)} className={`flex gap-3 md:gap-4 p-2.5 md:p-3 rounded-xl md:rounded-2xl cursor-pointer transition-all border ${selectedYt?.id === yt.id ? 'bg-emerald-500/10 border-emerald-500' : 'bg-zinc-900 border-transparent hover:border-zinc-700'}`}>
                  <img src={yt.thumbnail} className="w-16 h-11 md:w-20 md:h-14 object-cover rounded-lg md:rounded-xl shrink-0" />
                  <div className="flex-1 min-w-0 flex flex-col justify-center">
                    <p className="text-xs md:text-sm font-bold line-clamp-1 text-zinc-200">{yt.title}</p>
                    <p className="text-[9px] md:text-[10px] text-zinc-500 mt-1 truncate">{yt.author} • <span className="font-mono text-zinc-400">{yt.durationText}</span></p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-[10px] md:text-xs font-black text-zinc-500 mb-3 md:mb-4 uppercase tracking-widest">2. Selecione a Letra</h3>
            <div className="flex flex-col gap-2.5 md:gap-3 max-h-[350px] md:max-h-[400px] overflow-y-auto custom-scrollbar pr-2">
              {lrcResults.map(lrc => (
                <div key={lrc.id} onClick={() => setSelectedLrc(lrc)} className={`p-4 md:p-5 rounded-xl md:rounded-2xl cursor-pointer transition-all border ${selectedLrc?.id === lrc.id ? 'bg-emerald-500/10 border-emerald-500' : 'bg-zinc-900 border-transparent hover:border-zinc-700'}`}>
                  <div className="flex justify-between items-start">
                    <p className="text-xs md:text-sm font-bold truncate flex-1 text-zinc-200">{lrc.trackName}</p>
                    {lrc.syncedLyrics && <span className="text-[8px] md:text-[9px] font-black bg-emerald-500 text-black px-2 py-0.5 md:py-1 rounded-md ml-2">SYNC</span>}
                  </div>
                  <p className="text-[10px] md:text-[11px] text-zinc-500 mt-1.5 md:mt-2 truncate">{lrc.artistName} • {formatTime(lrc.duration)}</p>
                </div>
              ))}
              {selectedYt && (
                <div className="mt-3 md:mt-4 flex flex-col gap-2.5 md:gap-3 pt-3 md:pt-4 border-t border-zinc-800">
                  <button onClick={() => setShowModal(true)} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 py-3 md:py-4 rounded-xl text-xs md:text-sm font-bold transition-colors cursor-pointer">✍️ Adicionar letra manualmente</button>
                  <button onClick={() => dispararProcessamento("", selectedYt.title)} className="bg-zinc-900 hover:bg-zinc-800 text-zinc-500 py-3 md:py-4 rounded-xl text-xs md:text-sm font-bold transition-colors cursor-pointer">🔇 Continuar sem letra</button>
                </div>
              )}
            </div>
          </div>
        </div>
        {selectedYt && selectedLrc && (
          <button onClick={() => dispararProcessamento(selectedLrc.syncedLyrics || selectedLrc.plainLyrics || "", selectedLrc.trackName)} className="w-full mt-6 md:mt-8 bg-white text-black py-4 md:py-5 rounded-xl md:rounded-2xl font-black text-base md:text-xl hover:scale-[1.02] active:scale-95 transition-all shadow-xl cursor-pointer">↓ Baixar e Adicionar à Fila</button>
        )}
      </section>
    );
  };

  // ==========================================
  // MODAIS SOBREPOSTOS
  // ==========================================
  if (showReg) {
    return (
      <div className="fixed inset-0 z-200 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 md:p-6 font-sans">
        <div className="bg-zinc-900 p-6 md:p-10 rounded-4xl md:rounded-[3rem] border border-zinc-800 w-full max-w-md shadow-2xl text-center fade-scale">
          <h2 className="text-2xl md:text-3xl font-black mb-6 md:mb-8 text-white">Adicionar Cantor</h2>
          {isCapturing ? (
            <div className="flex flex-col gap-4 fade-scale">
              <video ref={videoRef} autoPlay playsInline className="w-full h-56 md:h-64 object-cover rounded-2xl md:rounded-3xl border-4 border-emerald-500 mb-2 shadow-[0_0_30px_rgba(16,185,129,0.3)]" />
              <button onClick={capturarCanvas} className="w-full py-4 md:py-5 bg-emerald-500 text-black rounded-xl md:rounded-2xl font-black text-lg md:text-xl hover:scale-105 transition-transform shadow-xl cursor-pointer">📸 CAPTURAR</button>
              <button onClick={() => { setIsCapturing(false); (videoRef.current?.srcObject as MediaStream)?.getTracks().forEach(t => t.stop()); }} className="text-zinc-500 font-bold hover:text-white transition-colors cursor-pointer">Cancelar Câmera</button>
            </div>
          ) : (
            <div className="flex flex-col gap-4 fade-scale">
              <input className="w-full bg-zinc-950 border border-zinc-800 p-4 md:p-5 rounded-xl md:rounded-2xl mb-2 md:mb-4 text-center text-lg md:text-xl font-bold text-white outline-none focus:border-emerald-500 transition-colors" value={tempNome} onChange={e => setTempNome(e.target.value)} placeholder="Nome Artístico" />

              {modo === 'pc' && (
                <div className="mb-2 md:mb-4 text-left">
                  <label className="text-[9px] md:text-[10px] font-black uppercase text-zinc-500 tracking-widest px-2">Microfone do Jogador</label>
                  <select value={selectedMic} onChange={e => setSelectedMic(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-800 p-3 md:p-4 rounded-xl text-white outline-none focus:border-emerald-500">
                    {audioDevices.map(d => (
                      <option key={d.deviceId} value={d.deviceId}>{d.label || `Microfone ${d.deviceId.slice(0, 5)}...`}</option>
                    ))}
                  </select>
                </div>
              )}

              <button onClick={tirarFoto} className="w-full py-4 md:py-5 bg-indigo-600 text-white rounded-xl md:rounded-2xl font-black text-base md:text-lg hover:scale-105 transition-transform shadow-xl cursor-pointer">TIRAR FOTO 📸</button>
              <button onClick={() => registrarPlayer(null)} className="w-full py-4 md:py-5 bg-zinc-800 text-zinc-300 hover:text-white rounded-xl md:rounded-2xl font-black text-base md:text-lg transition-colors cursor-pointer">CANTAR SEM FOTO</button>
              <button onClick={() => setShowReg(false)} className="mt-2 md:mt-4 text-zinc-600 font-bold hover:text-zinc-400 cursor-pointer">Cancelar</button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // TELA DA TV / PC (O PALCO ATIVO)
  // ==========================================
  if ((modo === 'tv' || modo === 'pc') && globalState.tocando) {
    const isLobbyPhase = globalState.tocando.fase === 'lobby';
    return (
      <div className="h-screen w-full bg-black flex overflow-hidden font-sans">
        {/* SIDEBAR */}
        <div className="tv-sidebar bg-zinc-950 border-r border-zinc-800 flex flex-col h-full shrink-0">
          <div className="p-4 md:p-6 border-b border-zinc-800">
            <h2 className="text-lg md:text-xl font-black text-emerald-400 tracking-tighter mb-3 md:mb-4">DOLLOKE {modo.toUpperCase()}</h2>
            <button onClick={() => enviarAcaoFila({ action: 'FINISH' })} className="w-full bg-red-500/10 text-red-500 border border-red-500/30 hover:bg-red-500 hover:text-white py-2.5 md:py-3 rounded-xl font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 text-sm">
              <svg className="w-4 h-4 md:w-5 md:h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" /></svg>
              Encerrar Atual
            </button>
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar p-3 md:p-4 flex flex-col gap-4 md:gap-6">
            <div>
              <h3 className="text-[10px] md:text-xs font-black text-zinc-500 uppercase tracking-widest mb-2 md:mb-3">Próximas na Fila</h3>
              {globalState.fila.filter(i => i.status === 'pronto').length === 0 && <p className="text-zinc-600 text-xs md:text-sm">Nenhuma pronta.</p>}
              {globalState.fila.map((item, idx) => (
                <div key={item.id} className="flex gap-2 md:gap-3 items-center mb-2 md:mb-3 opacity-70">
                  <span className="text-zinc-600 font-bold text-[10px] md:text-xs w-3">{idx + 1}</span>
                  {item.thumbnailUrl && <img src={item.thumbnailUrl} className="w-7 h-7 md:w-8 md:h-8 rounded object-cover" />}
                  <p className="text-[10px] md:text-xs font-bold text-white truncate flex-1">{item.titulo}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ÁREA PRINCIPAL */}
        <div className="flex-1 flex flex-col items-center justify-center p-4 md:p-8 relative">
          {isLobbyPhase ? (
            <div className="text-center w-full max-w-4xl fade-scale">
              {/* Capa da música no lobby */}
              {globalState.tocando.thumbnailUrl && (
                <div className="w-32 h-32 md:w-40 md:h-40 mx-auto mb-6 md:mb-8 rounded-2xl md:rounded-3xl overflow-hidden shadow-2xl border-2 border-zinc-800">
                  <img src={globalState.tocando.thumbnailUrl} className="w-full h-full object-cover" />
                </div>
              )}
              <h1 className="text-zinc-500 font-black uppercase tracking-[0.3em] md:tracking-[0.5em] mb-3 md:mb-4 text-base md:text-xl">Lobby de Entrada</h1>
              <h2 className="text-3xl md:text-5xl font-black text-white mb-8 md:mb-12 drop-shadow-2xl">{globalState.tocando.titulo}</h2>

              <div className="flex flex-wrap gap-6 md:gap-8 justify-center mb-8 md:mb-12 min-h-[120px] md:min-h-[150px]">
                {globalState.jogadores?.map((j: any) => (
                  <div key={j.id} className="flex flex-col items-center slide-up">
                    <div className="w-16 h-16 md:w-24 md:h-24 rounded-full bg-linear-to-tr from-emerald-400 to-indigo-500 p-0.5 md:p-1">
                      <div className="w-full h-full bg-zinc-900 rounded-full flex items-center justify-center text-2xl md:text-3xl overflow-hidden">
                        {j.foto ? <img src={j.foto} className="w-full h-full object-cover" /> : '👤'}
                      </div>
                    </div>
                    <p className="mt-2 md:mt-3 font-black text-emerald-400 text-sm md:text-base">{j.nome}</p>
                    {j.deviceId && <span className="text-[8px] md:text-[9px] bg-zinc-800 px-2 py-0.5 mt-1 rounded text-zinc-400 uppercase tracking-widest">Mic Físico</span>}
                  </div>
                ))}
                {globalState.jogadores?.length === 0 && <p className="text-zinc-600 text-xl md:text-2xl font-bold italic animate-pulse">Aguardando cantores...</p>}
              </div>

              {modo === 'pc' && (
                <div className="flex flex-col sm:flex-row gap-3 md:gap-4 justify-center mt-6 md:mt-8">
                  <button onClick={abrirRegistro} className="bg-zinc-800 text-white border border-zinc-700 px-6 md:px-10 py-4 md:py-5 rounded-full font-bold text-base md:text-xl hover:bg-zinc-700 transition-colors shadow-lg cursor-pointer">
                    + Adicionar Cantor Local
                  </button>
                  {globalState.jogadores && globalState.jogadores.length > 0 && (
                    <button onClick={() => enviarAcaoFila({ action: 'START_SONG' })} className="bg-emerald-500 text-black px-10 md:px-16 py-4 md:py-5 rounded-full font-black text-base md:text-xl hover:scale-105 transition-all shadow-[0_10px_40px_rgba(16,185,129,0.3)] cursor-pointer">
                      COMEÇAR O SHOW 🎤
                    </button>
                  )}
                </div>
              )}
              {modo === 'tv' && (
                <p className="text-zinc-500 font-bold text-base md:text-xl animate-pulse mt-6 md:mt-8">Pressione &quot;Começar o Show&quot; no seu celular...</p>
              )}
            </div>
          ) : (
            <KaraokePlayer
              lrcText={globalState.tocando.lrcText!}
              instrumentalUrl={globalState.tocando.instrumentalUrl!}
              vocalsUrl={globalState.tocando.vocalsUrl!}
              thumbnailUrl={globalState.tocando.thumbnailUrl || undefined}
              jogadores={globalState.jogadores || []}
              modo={modo}
              tocando={globalState.tocando}
              config={globalState.config}
              onFinish={() => enviarAcaoFila({ action: 'FINISH' })}
            />
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // TELA PRINCIPAL (CENTRAL DE COMANDO)
  // ==========================================
  const hasPronto = globalState.fila.some(i => i.status === 'pronto');

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 font-sans p-3 md:p-8 flex flex-col md:flex-row gap-6 md:gap-8 pb-32">

      <div className="flex-1 flex flex-col gap-5 md:gap-6">
        {/* HEADER */}
        <div className="bg-[#121214] p-3 md:p-4 rounded-2xl md:rounded-3xl border border-zinc-800 shadow-lg flex flex-col sm:flex-row justify-between items-center gap-3 md:gap-4">
          <h1 className="text-2xl md:text-3xl font-black text-white tracking-tighter">DOLLOKE</h1>
          <div className="flex gap-1.5 md:gap-2 bg-zinc-950 p-1.5 md:p-2 rounded-xl md:rounded-2xl border border-zinc-800">
            <button onClick={() => alterarModo('tv')} className={`px-3 md:px-4 py-2.5 md:py-3 rounded-lg md:rounded-xl font-black text-xs md:text-sm transition-all flex items-center gap-1.5 md:gap-2 cursor-pointer ${modo === 'tv' ? 'bg-indigo-500/20 border border-indigo-500 text-indigo-400 shadow-[0_0_15px_rgba(99,102,241,0.4)]' : 'text-zinc-500 hover:text-zinc-300'}`}>📺 TV</button>
            <button onClick={() => alterarModo('pc')} className={`px-3 md:px-4 py-2.5 md:py-3 rounded-lg md:rounded-xl font-black text-xs md:text-sm transition-all flex items-center gap-1.5 md:gap-2 cursor-pointer ${modo === 'pc' ? 'bg-emerald-500/20 border border-emerald-500 text-emerald-400 shadow-[0_0_15px_rgba(52,211,153,0.4)]' : 'text-zinc-500 hover:text-zinc-300'}`}>🎤 PC</button>
            <button onClick={() => alterarModo('celular')} className={`px-3 md:px-4 py-2.5 md:py-3 rounded-lg md:rounded-xl font-black text-xs md:text-sm transition-all flex items-center gap-1.5 md:gap-2 cursor-pointer ${modo === 'celular' ? 'bg-amber-500/20 border border-amber-500 text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.4)]' : 'text-zinc-500 hover:text-zinc-300'}`}>📱 Celular</button>
          </div>
        </div>

        {/* BOTÃO CANTAR */}
        {hasPronto && !globalState.tocando && (
          <button onClick={handleCantar} className="w-full bg-emerald-500 text-black py-6 md:py-8 rounded-4xl md:rounded-[2.5rem] font-black text-xl md:text-3xl hover:scale-[1.02] active:scale-95 transition-all shadow-[0_20px_50px_rgba(16,185,129,0.3)] cursor-pointer uppercase tracking-widest">
            Cantar Agora 🎤
          </button>
        )}

        {/* BUSCA */}
        <form onSubmit={handleSearch} className="flex gap-3 md:gap-4">
          <input type="search" className="flex-1 bg-[#121214] border border-zinc-800 text-white px-4 md:px-6 py-4 md:py-5 rounded-xl md:rounded-2xl focus:outline-none focus:border-emerald-500 transition-all text-base md:text-lg shadow-inner" placeholder="Buscar no YouTube..." value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="submit" disabled={isSearching} className="bg-white text-black px-6 md:px-10 py-4 md:py-5 rounded-xl md:rounded-2xl font-bold hover:scale-105 active:scale-95 transition-transform shadow-lg cursor-pointer text-sm md:text-base">{isSearching ? '...' : 'Buscar'}</button>
        </form>

        {/* MOBILE: Resultados ANTES da fila (item 4 do plano) */}
        <div className="block md:hidden">
          {renderSearchResults()}
          <div className="mt-4">
            <FilaMusicas fila={globalState.fila} onAction={enviarAcaoFila} />
          </div>
        </div>

        {/* BIBLIOTECA LOCAL */}
        <section>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 md:mb-6 px-2 gap-3 md:gap-4 mt-1 md:mt-0">
            <h2 className="text-lg md:text-xl font-bold text-zinc-400">{query ? 'Resultados no PC' : 'Sua Biblioteca Local'}</h2>
            {!query && (
              <div className="flex items-center gap-1.5 md:gap-2 bg-zinc-950 p-1 md:p-1.5 rounded-lg md:rounded-xl border border-zinc-800">
                <span className="text-[9px] md:text-[10px] font-black text-zinc-600 uppercase tracking-widest px-1.5 md:px-2 hidden sm:block">Ordenar</span>
                <button onClick={() => setOrdemTipo('adicao')} className={`flex items-center gap-1.5 md:gap-2 px-2.5 md:px-3 py-1.5 md:py-2 rounded-lg text-[10px] md:text-xs font-bold transition-all cursor-pointer ${ordemTipo === 'adicao' ? 'bg-emerald-500/20 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'}`}>
                  Recentes
                </button>
                <button onClick={() => setOrdemTipo('alfabetica')} className={`flex items-center gap-1.5 md:gap-2 px-2.5 md:px-3 py-1.5 md:py-2 rounded-lg text-[10px] md:text-xs font-bold transition-all cursor-pointer ${ordemTipo === 'alfabetica' ? 'bg-emerald-500/20 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'}`}>
                  A-Z
                </button>
                {/* BOTÃO DE INVERTER DIREÇÃO */}
                <button
                  onClick={toggleOrdemDirecao}
                  title={ordemDirecao === 'desc' ? 'Invertendo: mais antigos / Z-A primeiro' : 'Invertendo: mais recentes / A-Z primeiro'}
                  className="p-1.5 md:p-2 rounded-lg text-zinc-500 hover:text-emerald-400 hover:bg-zinc-900 transition-all cursor-pointer"
                >
                  <svg
                    className={`w-3.5 h-3.5 md:w-4 md:h-4 transition-transform duration-300 ${ordemDirecao === 'asc' ? 'rotate-180' : ''}`}
                    fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2.5 md:gap-3">
            {bibliotecaProcessada.map(item => (
              <div key={item.id} className="group flex items-center justify-between p-3 md:p-4 bg-[#121214] hover:bg-[#18181b] rounded-xl md:rounded-2xl transition-colors border border-zinc-800/50 hover:border-zinc-700 cursor-default">
                <div className="flex items-center gap-3 md:gap-4 min-w-0 flex-1">
                  {item.thumbnailUrl
                    ? <img src={item.thumbnailUrl} className="w-12 h-12 md:w-14 md:h-14 rounded-lg md:rounded-xl object-cover shadow-sm shrink-0" />
                    : <div className="w-12 h-12 md:w-14 md:h-14 bg-zinc-800 rounded-lg md:rounded-xl flex items-center justify-center shrink-0">🎵</div>
                  }
                  <p className="font-bold text-sm md:text-base text-zinc-200 truncate">{item.titulo}</p>
                </div>
                <button onClick={() => { const nova = { ...item, id: Date.now().toString(), status: 'pronto' }; enviarAcaoFila({ action: 'ADD', item: nova }); }} className="opacity-100 md:opacity-0 group-hover:opacity-100 bg-zinc-800 text-white hover:bg-emerald-500 hover:text-black px-4 md:px-6 py-2.5 md:py-3 rounded-lg md:rounded-xl font-bold text-xs md:text-sm transition-all cursor-pointer shrink-0 ml-3">+ Fila</button>
              </div>
            ))}
          </div>
        </section>

        {/* DESKTOP: Resultados online */}
        <div className="hidden md:block">
          {renderSearchResults()}
        </div>

        {/* MOBILE: Histórico */}
        <div className="block md:hidden">
          <Historico historico={globalState.historico} />
        </div>
      </div>

      {/* SIDEBAR DESKTOP */}
      <div className="hidden md:flex w-full md:w-[420px] lg:w-[450px] flex-col gap-6 lg:sticky lg:top-8 h-fit max-h-[90vh] overflow-y-auto custom-scrollbar pr-2">
        <FilaMusicas fila={globalState.fila} onAction={enviarAcaoFila} />
        <Historico historico={globalState.historico} />
      </div>

      {/* MODAL DE LETRA MANUAL */}
      {showModal && (
        <div className="fixed inset-0 z-300 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm fade-scale">
          <div className="bg-[#18181b] w-full max-w-2xl rounded-2xl md:rounded-3xl border border-zinc-800 p-6 md:p-8 shadow-2xl">
            <h2 className="text-xl md:text-2xl font-bold mb-2">Letra Manual</h2>
            <textarea className="w-full h-60 md:h-80 bg-zinc-900 border border-zinc-800 rounded-xl md:rounded-2xl p-4 md:p-6 text-zinc-100 focus:outline-none focus:border-emerald-500 mb-4 md:mb-6 custom-scrollbar resize-none font-sans" value={manualLyrics} onChange={(e) => setManualLyrics(e.target.value)} />
            <div className="flex gap-3 md:gap-4">
              <button onClick={() => setShowModal(false)} className="flex-1 py-3 md:py-4 rounded-xl md:rounded-2xl font-bold text-zinc-400 hover:bg-zinc-800 cursor-pointer">Cancelar</button>
              <button onClick={() => dispararProcessamento(manualLyrics, selectedYt.title)} className="flex-2 px-8 md:px-12 py-3 md:py-4 rounded-xl md:rounded-2xl font-bold bg-emerald-500 text-black hover:bg-emerald-400 shadow-xl cursor-pointer">Adicionar</button>
            </div>
          </div>
        </div>
      )}

      {/* BARRA FIXA DO CELULAR */}
      {globalState.tocando && modo === 'celular' && (
        <div className="fixed bottom-0 left-0 right-0 p-4 md:p-6 z-100 bg-linear-to-t from-black via-[#09090b] to-transparent pt-10 md:pt-12 pointer-events-none">
          <div className="pointer-events-auto max-w-md mx-auto w-full">
            {globalState.tocando.fase === 'lobby' ? (
              !mobilePlayer ? (
                <button onClick={abrirRegistro} className="w-full bg-emerald-500 text-black py-5 md:py-6 rounded-2xl md:rounded-3xl font-black text-lg md:text-xl shadow-[0_10px_40px_rgba(16,185,129,0.3)] hover:scale-105 transition-all cursor-pointer">ENTRAR NO LOBBY 🎤</button>
              ) : (
                globalState.jogadores?.find((j: any) => j.id === mobilePlayer.id) ? (
                  <button onClick={() => enviarAcaoFila({ action: 'START_SONG' })} className="w-full py-5 md:py-6 rounded-2xl md:rounded-3xl font-black text-lg md:text-xl bg-emerald-500 text-black shadow-[0_10px_40px_rgba(16,185,129,0.3)] hover:scale-105 transition-all cursor-pointer">
                    COMEÇAR O SHOW 🎤
                  </button>
                ) : (
                  <button onClick={() => enviarAcaoFila({ action: 'JOIN_LOBBY', player: mobilePlayer })} className="w-full py-5 md:py-6 rounded-2xl md:rounded-3xl font-black text-lg md:text-xl bg-indigo-600 text-white hover:scale-105 shadow-[0_10px_40px_rgba(79,70,229,0.3)] transition-all cursor-pointer">
                    CONFIRMAR PRESENÇA
                  </button>
                )
              )
            ) : (
              globalState.jogadores?.find((j: any) => j.id === mobilePlayer?.id) ? (
                <MicrofoneCelular
                  tocando={globalState.tocando}
                  playerId={mobilePlayer!.id}
                  jogador={mobilePlayer}
                  config={globalState.config}
                />
              ) : (
                <div className="bg-zinc-900 p-5 md:p-6 rounded-2xl md:rounded-3xl text-center text-zinc-400 font-bold border border-zinc-800 shadow-xl">Partida em andamento... aguarde a próxima!</div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}