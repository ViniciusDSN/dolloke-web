"use client";
import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { Mic } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLive } from '@/lib/client/live';
import { obterMotor } from '@/lib/client/motorAudio';

import { useModo } from './hooks/useModo';
import { useFilaActions } from './hooks/useFilaActions';
import { useBiblioteca } from './hooks/useBiblioteca';
import { useSearch } from './hooks/useSearch';
import { usePlayerRegistration } from './hooks/usePlayerRegistration';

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

// ==========================================
// PÁGINA PRINCIPAL
// TV/PC com música: lobby ou palco. Sem música: busca, biblioteca e fila.
// ==========================================
export default function Home() {
  const { state, jobs, conectado } = useLive();
  const [modo, alterarModo] = useModo();
  const filaActions = useFilaActions();
  const router = useRouter();

  const [query, setQuery] = useState('');
  const biblioteca = useBiblioteca(query);
  const search = useSearch(() => setQuery(''));
  const registration = usePlayerRegistration(modo, filaActions, state);

  const tocando = state?.tocando ?? null;
  const jogadores = useMemo(() => state?.jogadores ?? [], [state]);
  const fila = useMemo(() => state?.fila ?? [], [state]);
  const config = state?.config;
  const ehTela = modo === 'tv' || modo === 'pc';

  // celular inscrito na partida vai para a tela de cantar
  const mobilePlayer = registration.mobilePlayer;
  useEffect(() => {
    if (modo !== 'celular' || !tocando || tocando.fase === 'lobby' || !mobilePlayer) return;
    if (jogadores.some(j => j.id === mobilePlayer.id)) router.push('/cantar');
  }, [modo, tocando, jogadores, mobilePlayer, router]);

  // a tela que vai tocar o som já baixa e prepara a música durante o lobby
  const anfitriao = ehTela && config?.hostType === modo;
  const faseLobby = tocando?.fase === 'lobby';
  const instUrl = tocando?.instrumentalUrl;
  const vocUrl = tocando?.vocalUrl;
  useEffect(() => {
    if (!anfitriao || !faseLobby || !instUrl || !vocUrl) return;
    obterMotor().carregar(instUrl, vocUrl);
  }, [anfitriao, faseLobby, instUrl, vocUrl]);

  // qualquer toque/tecla na TV/PC já libera o som (o "Começar" pode vir do celular)
  useEffect(() => {
    if (!ehTela) return;
    const liberar = () => {
      obterMotor().liberar();
    };
    window.addEventListener('pointerdown', liberar);
    window.addEventListener('keydown', liberar);
    return () => {
      window.removeEventListener('pointerdown', liberar);
      window.removeEventListener('keydown', liberar);
    };
  }, [ehTela]);

  const handleCantar = useCallback(async () => {
    const prox = fila.find(m => m.status === 'pronto');
    if (!prox) return alert('Nenhuma música está pronta na fila ainda!');
    const r = await filaActions.play(prox.id, ehTela ? (modo as 'tv' | 'pc') : undefined);
    if (!r.ok) return alert(r.erro || 'Não foi possível abrir o lobby.');
    if (modo === 'celular' && mobilePlayer) await filaActions.joinLobby(mobilePlayer);
  }, [fila, modo, ehTela, filaActions, mobilePlayer]);

  const handleSearch = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      await search.search(query);
    },
    [query, search],
  );

  // ==========================================
  // CADASTRO DE CANTOR
  // ==========================================
  if (registration.showReg) {
    const editandoLocal = modo === 'pc' && registration.editingPlayerId;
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
        selectedCanal={registration.selectedCanal}
        onSelectedCanalChange={registration.setSelectedCanal}
        videoRef={registration.videoRef}
        onTirarFoto={registration.tirarFoto}
        onCapturar={registration.capturarCanvas}
        onRegistrarSemFoto={() => registration.registrarPlayer(null)}
        onCancelarCamera={registration.cancelarCamera}
        onClose={() => registration.setShowReg(false)}
        onEsquecer={
          editandoLocal
            ? () => {
                registration.esquecerLocal(registration.editingPlayerId!);
                registration.setShowReg(false);
              }
            : undefined
        }
      />
    );
  }

  // ==========================================
  // PRIMEIRA CONEXÃO
  // ==========================================
  if (!state || !config) {
    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center gap-4 text-zinc-500 font-sans">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        <p className="font-bold text-sm">Conectando ao Dolloke...</p>
      </div>
    );
  }

  // ==========================================
  // TV / PC COM MÚSICA (lobby ou palco)
  // ==========================================
  if (ehTela && tocando) {
    const telaModo = modo as 'tv' | 'pc';
    if (tocando.fase === 'lobby') {
      return (
        <div className="h-screen w-full bg-black flex gap-4 p-4 overflow-hidden font-sans">
          <LeftSidebar jogadores={jogadores} modo={modo} onEncerrar={() => filaActions.cancel()} isTV={modo === 'tv'} status="Pronto!" />
          <div className="flex-1 flex flex-col items-center justify-center bg-zinc-900/40 border border-zinc-800 rounded-2xl p-4 md:p-8 min-w-0 overflow-y-auto custom-scrollbar">
            <LobbyScreen
              tocando={tocando}
              jogadores={jogadores}
              modo={modo}
              filaActions={filaActions}
              onAbrirRegistro={registration.abrirRegistro}
              config={config}
              cantoresLocais={registration.localPlayers}
              onEditarLocal={registration.abrirEditarPerfil}
            />
          </div>
          <RightSidebar fila={fila} tocando={tocando} isPlaying={false} isTV={modo === 'tv'} />
        </div>
      );
    }

    return (
      <div className="h-screen w-full bg-black flex overflow-hidden font-sans">
        <KaraokePlayer key={tocando.filaId} tocando={tocando} jogadores={jogadores} modo={telaModo} config={config} fila={fila} />
      </div>
    );
  }

  // ==========================================
  // CENTRAL (busca, biblioteca, fila)
  // ==========================================
  const hasPronto = fila.some(i => i.status === 'pronto');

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
            search.selectedLrc.artistName,
          );
        }
      }}
    />
  );

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 font-sans p-3 md:p-8 flex flex-col md:flex-row gap-6 md:gap-8 pb-32">
      <div className="flex-1 flex flex-col gap-5 md:gap-6 min-w-0">
        <Header modo={modo} onModoChange={alterarModo} config={config} filaActions={filaActions} conectado={conectado} />

        {modo !== 'celular' && hasPronto && !tocando && (
          <button
            onClick={handleCantar}
            className="w-full bg-emerald-500 text-black py-6 md:py-8 rounded-4xl md:rounded-[2.5rem] font-black text-xl md:text-3xl hover:scale-[1.02] active:scale-95 transition-all shadow-[0_20px_50px_rgba(16,185,129,0.3)] cursor-pointer uppercase tracking-widest flex items-center justify-center gap-3"
          >
            Cantar Agora <Mic className="w-6 h-6 md:w-8 md:h-8" />
          </button>
        )}

        <SearchForm query={query} onQueryChange={setQuery} onSubmit={handleSearch} isSearching={search.isSearching} />

        {/* Celular: resultados + fila antes da biblioteca */}
        <div className="block md:hidden">
          {searchResultsElement}
          <div className="mt-4">
            <FilaMusicas fila={fila} jobs={jobs} filaActions={filaActions} />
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

        <div className="hidden md:block">{searchResultsElement}</div>

        <div className="block md:hidden">
          <Historico />
        </div>
      </div>

      <div className="hidden md:flex w-full md:w-[420px] lg:w-[450px] flex-col gap-6 lg:sticky lg:top-8 h-fit max-h-[90vh] overflow-y-auto custom-scrollbar pr-2">
        <FilaMusicas fila={fila} jobs={jobs} filaActions={filaActions} />
        <Historico />
      </div>

      {search.showModal && (
        <LetraManualModal
          manualLyrics={search.manualLyrics}
          onLyricsChange={search.setManualLyrics}
          onConfirm={() => search.selectedYt && search.dispararProcessamento(search.manualLyrics, search.selectedYt.title)}
          onClose={() => search.setShowModal(false)}
        />
      )}

      <MobileBottomBar
        state={state}
        modo={modo}
        mobilePlayer={mobilePlayer}
        filaActions={filaActions}
        onAbrirRegistro={registration.abrirRegistro}
        onEditarPerfil={registration.abrirEditarPerfil}
        onAbrirLobby={handleCantar}
        canOpenLobby={hasPronto}
      />
    </div>
  );
}
