"use client";
import React, { useState, useCallback } from 'react';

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
import TVSidebar from './components/TVSidebar';
import MobileBottomBar from './components/MobileBottomBar';
import KaraokePlayer from './components/KaraokePlayer';

// ==========================================
// PÁGINA PRINCIPAL — ORQUESTRADOR
// ==========================================
export default function Home() {
  const livePitchesRef = React.useRef<Record<string, number>>({});
  const handlePitchUpdate = React.useCallback((data: { playerId: string; pitch: number }) => {
    livePitchesRef.current[data.playerId] = data.pitch;
  }, []);

  const globalState = useSSE(handlePitchUpdate);
  const [modo, alterarModo] = useModo();
  const filaActions = useFilaActions();

  const [query, setQuery] = useState('');
  const biblioteca = useBiblioteca(query);
  const search = useSearch(filaActions);
  const registration = usePlayerRegistration(modo, filaActions, globalState);

  useDownloadQueue(globalState, modo, filaActions, biblioteca.carregar);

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
  }, [globalState.fila, modo, filaActions]);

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

    return (
      <div className="h-screen w-full bg-black flex overflow-hidden font-sans">
        <TVSidebar fila={globalState.fila} modo={modo} filaActions={filaActions} />

        <div className="flex-1 flex flex-col items-center justify-center p-4 md:p-8 relative">
          {isLobbyPhase ? (
            <LobbyScreen
              tocando={globalState.tocando}
              jogadores={globalState.jogadores || []}
              modo={modo}
              filaActions={filaActions}
              onAbrirRegistro={registration.abrirRegistro}
            />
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
              livePitchesRef={livePitchesRef}
              onFinish={() => filaActions.finish()}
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

  const searchResultsElement = (
    <SearchResults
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

        {hasPronto && !globalState.tocando && (
          <button
            onClick={handleCantar}
            className="w-full bg-emerald-500 text-black py-6 md:py-8 rounded-4xl md:rounded-[2.5rem] font-black text-xl md:text-3xl hover:scale-[1.02] active:scale-95 transition-all shadow-[0_20px_50px_rgba(16,185,129,0.3)] cursor-pointer uppercase tracking-widest"
          >
            Cantar Agora 🎤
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
      />
    </div>
  );
}