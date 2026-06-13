"use client";
import React, { useState, useCallback } from 'react';
import { Mic } from 'lucide-react';

// Hooks
import { useSSE } from './hooks/useSSE';
import { useModo } from './hooks/useModo';
import { useFilaActions } from './hooks/useFilaActions';
import { useBiblioteca } from './hooks/useBiblioteca';
import { useSearch } from './hooks/useSearch';
import { usePlayerRegistration } from './hooks/usePlayerRegistration';
import { useDownloadQueue } from './hooks/useDownloadQueue';

// Componentes
import Header from './components/Header';
import SearchForm from './components/SearchForm';
import SearchResults from './components/SearchResults';
import Biblioteca from './components/Biblioteca';
import FilaMusicas from './components/FilaMusicas';
import Historico from './components/Historico';
import RegistroJogadorModal from './components/RegistroJogadorModal';
import LetraManualModal from './components/LetraManualModal';
import LobbyScreen from './components/LobbyScreen';
import LeftSidebar from './components/LeftSidebar';
import RightSidebar from './components/RightSidebar';
import MobileBottomBar from './components/MobileBottomBar';
import KaraokePlayer from './components/KaraokePlayer';

import { useRouter } from 'next/navigation';
import type { LivePitchTimelineBuffer, LivePitchUpdate } from './types';

// ==========================================
// PÁGINA PRINCIPAL — ORQUESTRADOR
// ==========================================
export default function Home() {
  const livePitchesRef = React.useRef<Record<string, number>>({});
  const livePitchEventsRef = React.useRef<Record<string, LivePitchTimelineBuffer>>({});
  const syncTimeRef = React.useRef(0);
  const syncTimestampRef = React.useRef(0);
  const isPlayingRef = React.useRef(false);

  const handlePitchUpdate = React.useCallback((data: LivePitchUpdate) => {
    livePitchesRef.current[data.playerId] = data.pitch;

    if (!isPlayingRef.current) {
      return;
    }

    if (typeof data.capturedAt !== 'number' || !Number.isFinite(data.capturedAt) || syncTimestampRef.current <= 0) {
      return;
    }

    const time = syncTimeRef.current + Math.max(0, (data.capturedAt - syncTimestampRef.current) / 1000);
    const buffer = livePitchEventsRef.current[data.playerId] || (livePitchEventsRef.current[data.playerId] = {
      events: [],
      head: 0,
      lastAcceptedTime: Number.NEGATIVE_INFINITY,
    });

    if (time < buffer.lastAcceptedTime - 0.08) {
      return;
    }

    const events = buffer.events;
    const tail = events.length - 1;
    if (tail >= buffer.head && Math.abs(events[tail].time - time) <= 0.03) {
      events[tail].pitch = data.pitch;
      if (time > buffer.lastAcceptedTime) {
        buffer.lastAcceptedTime = time;
      }
      return;
    }

    events.push({ time, pitch: data.pitch });
    if (time > buffer.lastAcceptedTime) {
      buffer.lastAcceptedTime = time;
    }

    if (buffer.head > 32 && buffer.head > events.length / 2) {
      events.splice(0, buffer.head);
      buffer.head = 0;
    }

    if (events.length - buffer.head > 96) {
      const drop = events.length - buffer.head - 96;
      buffer.head += drop;
      if (buffer.head > 32 && buffer.head > events.length / 2) {
        events.splice(0, buffer.head);
        buffer.head = 0;
      }
    }
  }, []);

  const [globalState, hasLoaded] = useSSE(handlePitchUpdate);
  const [modo, alterarModo] = useModo();
  const filaActions = useFilaActions();
  const router = useRouter();

  const [query, setQuery] = useState('');
  const biblioteca = useBiblioteca(query);
  const search = useSearch(filaActions, () => setQuery(''));
  const registration = usePlayerRegistration(modo, filaActions, globalState);

  useDownloadQueue(globalState, modo, filaActions, biblioteca.carregar);

  React.useEffect(() => {
    const tocando = globalState.tocando;
    const prevTimestamp = syncTimestampRef.current;
    syncTimeRef.current = tocando?.syncTime || 0;
    syncTimestampRef.current = tocando?.syncTimestamp || 0;
    isPlayingRef.current = tocando?.isPlaying !== false;

    if (!tocando || syncTimestampRef.current !== prevTimestamp) {
      livePitchEventsRef.current = {};
      livePitchesRef.current = {};
    }
  }, [globalState.tocando?.syncTime, globalState.tocando?.syncTimestamp, globalState.tocando?.isPlaying]);

  // Redirecionamento automático para a rota de cantar (/cantar) quando o show começar
  React.useEffect(() => {
    if (modo === 'celular') {
      const isRegisteredSinger = globalState.tocando &&
        globalState.tocando.fase !== 'lobby' &&
        registration.mobilePlayer &&
        globalState.jogadores?.some(j => j.id === registration.mobilePlayer?.id);

      if (isRegisteredSinger) {
        router.push('/cantar');
      }
    }
  }, [modo, globalState.tocando, globalState.jogadores, registration.mobilePlayer, router]);

  // Carregar biblioteca no mount
  React.useEffect(() => {
    biblioteca.carregar();
  }, [biblioteca.carregar]);

  const handleCantar = useCallback(async () => {
    const prox = globalState.fila.find(m => m.status === 'pronto');
    if (!prox) return alert('Nenhuma música está pronta na fila ainda!');
    const hostType = modo === 'pc' ? 'pc' : 'tv';
    await filaActions.setHostType(hostType);
    await filaActions.play(prox.id);
    if (modo === 'celular' && registration.mobilePlayer) {
      await filaActions.joinLobby(registration.mobilePlayer);
    }
  }, [globalState.fila, modo, filaActions, registration.mobilePlayer]);

  const handleSearch = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    await search.search(query);
  }, [query, search]);

  // ==========================================
  // MODAL DE REGISTRO
  // ==========================================
  if (registration.showReg) {
    return (
      <RegistroJogadorModal
        modo={modo}
        isEditMode={Boolean(registration.editingPlayerId)}
        editingFoto={registration.editingPlayerFoto}
        tempNome={registration.tempNome}
        onTempNomeChange={registration.setTempNome}
        isCapturing={registration.isCapturing}
        audioDevices={registration.audioDevices}
        selectedMic={registration.selectedMic}
        onSelectedMicChange={registration.setSelectedMic}
        videoRef={registration.videoRef}
        onTirarFoto={registration.tirarFoto}
        onCapturar={registration.capturarCanvas}
        onRegistrarSemFoto={() => registration.registrarPlayer(null)}
        onCancelarCamera={registration.cancelarCamera}
        onClose={() => registration.setShowReg(false)}
      />
    );
  }

  // ==========================================
  // TELA DA TV / PC (O PALCO ATIVO)
  // ==========================================
  if ((modo === 'tv' || modo === 'pc') && globalState.tocando) {
    const isLobbyPhase = globalState.tocando.fase === 'lobby';

    if (isLobbyPhase) {
      return (
        <div className="h-screen w-full bg-black flex gap-4 p-4 overflow-hidden font-sans">
          <LeftSidebar
            jogadores={globalState.jogadores || []}
            modo={modo}
            onEncerrar={() => filaActions.cancel()}
            isTV={modo === 'tv'}
          />
          <div className="flex-1 flex flex-col items-center justify-center bg-zinc-900/40 border border-zinc-800 rounded-2xl p-4 md:p-8 min-w-0 overflow-y-auto custom-scrollbar">
            <LobbyScreen
              tocando={globalState.tocando}
              jogadores={globalState.jogadores || []}
              modo={modo}
              filaActions={filaActions}
              onAbrirRegistro={registration.abrirRegistro}
            />
          </div>
          <RightSidebar 
            fila={globalState.fila} 
            tocando={globalState.tocando} 
            isPlaying={globalState.tocando?.isPlaying}
            isTV={modo === 'tv'}
          />
        </div>
      );
    }

    return (
      <div className="h-screen w-full bg-black flex overflow-hidden font-sans">
        <KaraokePlayer
          lrcText={globalState.tocando.lrcText!}
          instrumentalUrl={globalState.tocando.instrumentalUrl!}
          vocalsUrl={globalState.tocando.vocalsUrl!}
          thumbnailUrl={globalState.tocando.thumbnailUrl || undefined}
          jogadores={globalState.jogadores || []}
          modo={modo}
          tocando={globalState.tocando}
          config={globalState.config}
          livePitchesRef={livePitchesRef}
          livePitchEventsRef={livePitchEventsRef}
          onFinish={() => filaActions.finish()}
          fila={globalState.fila}
        />
      </div>
    );
  }

  // ==========================================
  // TELA PRINCIPAL (CENTRAL DE COMANDO)
  // ==========================================
  const hasPronto = globalState.fila.some(i => i.status === 'pronto');

  const searchResultsElement = (
    <SearchResults
      isSearching={search.isSearching}
      searchDone={search.searchDone}
      ytResults={search.ytResults}
      lrcResults={search.lrcResults}
      selectedYt={search.selectedYt}
      selectedLrc={search.selectedLrc}
      onSelectYt={search.setSelectedYt}
      onSelectLrc={search.setSelectedLrc}
      onShowManualModal={() => search.setShowModal(true)}
      onProcessNoLyrics={() => search.selectedYt && search.dispararProcessamento('', search.selectedYt.title)}
      onProcess={() => {
        if (search.selectedLrc) {
          search.dispararProcessamento(
            search.selectedLrc.syncedLyrics || search.selectedLrc.plainLyrics || '',
            search.selectedLrc.trackName,
          );
        }
      }}
    />
  );

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 font-sans p-3 md:p-8 flex flex-col md:flex-row gap-6 md:gap-8 pb-32">
      <div className="flex-1 flex flex-col gap-5 md:gap-6">
        <Header modo={modo} onModoChange={alterarModo} />

        {modo !== 'celular' && hasPronto && !globalState.tocando && (
          <button
            onClick={handleCantar}
            className="w-full bg-emerald-500 text-black py-6 md:py-8 rounded-4xl md:rounded-[2.5rem] font-black text-xl md:text-3xl hover:scale-[1.02] active:scale-95 transition-all shadow-[0_20px_50px_rgba(16,185,129,0.3)] cursor-pointer uppercase tracking-widest flex items-center justify-center gap-3"
          >
            Cantar Agora <Mic className="w-6 h-6 md:w-8 md:h-8" />
          </button>
        )}

        <SearchForm
          query={query}
          onQueryChange={setQuery}
          onSubmit={handleSearch}
          isSearching={search.isSearching}
        />

        {/* Mobile: resultados + fila antes da biblioteca */}
        <div className="block md:hidden">
          {searchResultsElement}
          <div className="mt-4">
            <FilaMusicas fila={globalState.fila} filaActions={filaActions} />
          </div>
        </div>

        {!(query && biblioteca.items.length === 0) && (
          <Biblioteca
            items={biblioteca.items}
            query={query}
            ordemTipo={biblioteca.ordemTipo}
            ordemDirecao={biblioteca.ordemDirecao}
            onOrdemTipoChange={biblioteca.setOrdemTipo}
            onToggleDirecao={biblioteca.toggleOrdemDirecao}
            filaActions={filaActions}
            onRefresh={biblioteca.carregar}
          />
        )}

        {/* Desktop: resultados online */}
        <div className="hidden md:block">
          {searchResultsElement}
        </div>

        {/* Mobile: Histórico */}
        <div className="block md:hidden">
          <Historico historico={globalState.historico} onClear={filaActions.clearHistory} />
        </div>
      </div>

      {/* Sidebar Desktop */}
      <div className="hidden md:flex w-full md:w-[420px] lg:w-[450px] flex-col gap-6 lg:sticky lg:top-8 h-fit max-h-[90vh] overflow-y-auto custom-scrollbar pr-2">
        <FilaMusicas fila={globalState.fila} filaActions={filaActions} />
        <Historico historico={globalState.historico} onClear={filaActions.clearHistory} />
      </div>

      {/* Modal de Letra Manual */}
      {search.showModal && (
        <LetraManualModal
          manualLyrics={search.manualLyrics}
          onLyricsChange={search.setManualLyrics}
          onConfirm={() => search.selectedYt && search.dispararProcessamento(search.manualLyrics, search.selectedYt.title)}
          onClose={() => search.setShowModal(false)}
        />
      )}

      {/* Barra Fixa do Celular */}
      <MobileBottomBar
        globalState={globalState}
        modo={modo}
        mobilePlayer={registration.mobilePlayer}
        filaActions={filaActions}
        onAbrirRegistro={registration.abrirRegistro}
        onEditarPerfil={registration.abrirEditarPerfil}
        onAbrirLobby={handleCantar}
        canOpenLobby={hasPronto}
      />
    </div>
  );
}