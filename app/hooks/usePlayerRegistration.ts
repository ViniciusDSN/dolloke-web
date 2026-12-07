"use client";
import { useState, useRef, useCallback, useEffect } from 'react';
import type { Modo, MobilePlayer, AudioDevice, LiveState } from '../types';
import type { FilaActions } from './useFilaActions';
import { avisar } from '@/lib/client/aviso';

const CHAVE_CELULAR = 'mobilePlayer';
const CHAVE_PC = 'dolloke_cantores_pc';
const LADO_FOTO = 256;

function ler<T>(chave: string, padrao: T): T {
  try {
    const s = localStorage.getItem(chave);
    return s ? (JSON.parse(s) as T) : padrao;
  } catch {
    return padrao;
  }
}

function gravar(chave: string, v: unknown) {
  try {
    localStorage.setItem(chave, JSON.stringify(v));
  } catch { /* armazenamento cheio/bloqueado */ }
}

/** Recorta o centro em quadrado e reduz para 256 px (JPEG ~20 KB) */
function desenharQuadrado(fonte: CanvasImageSource, w: number, h: number): string | null {
  const lado = Math.min(w, h);
  if (!lado) return null;
  const canvas = document.createElement('canvas');
  canvas.width = LADO_FOTO;
  canvas.height = LADO_FOTO;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(fonte, (w - lado) / 2, (h - lado) / 2, lado, lado, 0, 0, LADO_FOTO, LADO_FOTO);
  return canvas.toDataURL('image/jpeg', 0.82);
}

/** Fotos antigas (tamanho da câmera) são reduzidas na primeira leitura */
function reduzirFoto(dataUrl: string): Promise<string> {
  if (dataUrl.length < 60_000) return Promise.resolve(dataUrl);
  return new Promise(res => {
    const img = new Image();
    img.onload = () => res(desenharQuadrado(img, img.naturalWidth, img.naturalHeight) ?? dataUrl);
    img.onerror = () => res(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Cadastro de cantores: celular (um perfil guardado no aparelho) e
 * PC (vários cantores, cada um com seu microfone e canal).
 */
export function usePlayerRegistration(modo: Modo, filaActions: FilaActions, state: LiveState | null) {
  const [showReg, setShowReg] = useState(false);
  const [tempNome, setTempNome] = useState('');
  const [isCapturing, setIsCapturing] = useState(false);
  const [audioDevices, setAudioDevices] = useState<AudioDevice[]>([]);
  const [selectedMic, setSelectedMic] = useState('');
  const [selectedCanal, setSelectedCanal] = useState<'mix' | 'L' | 'R'>('mix');
  const [localPlayers, setLocalPlayers] = useState<MobilePlayer[]>([]);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [editingPlayerFoto, setEditingPlayerFoto] = useState<string | null>(null);
  const [mobilePlayer, setMobilePlayer] = useState<MobilePlayer | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fase = state?.tocando?.fase;

  // perfis guardados no aparelho
  useEffect(() => {
    const cel = ler<MobilePlayer | null>(CHAVE_CELULAR, null);
    // localStorage só existe no navegador: lido depois da hidratação
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobilePlayer(cel);
    if (cel?.foto && cel.foto.length >= 60_000) {
      reduzirFoto(cel.foto).then(foto => {
        const novo = { ...cel, foto };
        setMobilePlayer(novo);
        gravar(CHAVE_CELULAR, novo);
      });
    }
    setLocalPlayers(ler<MobilePlayer[]>(CHAVE_PC, []));
  }, []);

  const salvarLocais = useCallback((lista: MobilePlayer[]) => {
    setLocalPlayers(lista);
    gravar(CHAVE_PC, lista);
  }, []);

  const listarMics = useCallback(async () => {
    try {
      // a permissão é necessária para os nomes dos aparelhos aparecerem
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach(t => t.stop());
      const devices = await navigator.mediaDevices.enumerateDevices();
      const entradas = devices
        .filter(d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
        .map(d => ({ deviceId: d.deviceId, label: d.label }));
      setAudioDevices(entradas);
      return entradas;
    } catch (err) {
      console.error('Erro ao listar microfones', err);
      return [];
    }
  }, []);

  const abrirRegistro = useCallback(async () => {
    setEditingPlayerId(null);
    setEditingPlayerFoto(null);
    setTempNome('');
    setSelectedCanal('mix');
    setShowReg(true);
    if (modo === 'pc') {
      const entradas = await listarMics();
      if (entradas.length) setSelectedMic(m => m || entradas[0].deviceId);
    }
  }, [modo, listarMics]);

  const tirarFoto = useCallback(async () => {
    setIsCapturing(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      avisar('Sem acesso à câmera!');
      setIsCapturing(false);
    }
  }, []);

  const registrarPlayer = useCallback(
    (foto: string | null) => {
      const editando = editingPlayerId
        ? (modo === 'pc' ? localPlayers.find(p => p.id === editingPlayerId) : mobilePlayer) ?? null
        : null;
      const p: MobilePlayer = {
        id: editingPlayerId || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        nome: tempNome.trim() || editando?.nome || 'Voz Misteriosa',
        foto: foto ?? editingPlayerFoto ?? null,
        deviceId: modo === 'pc' ? selectedMic || undefined : undefined,
        canal: modo === 'pc' ? selectedCanal : undefined,
        ...(modo !== 'pc' && editando?.semPontos ? { semPontos: true } : {}),
      };

      if (modo === 'pc') {
        salvarLocais(editingPlayerId ? localPlayers.map(x => (x.id === editingPlayerId ? p : x)) : [...localPlayers, p]);
        const naPartida = state?.jogadores.some(j => j.id === p.id);
        if (naPartida) filaActions.updatePlayer(p);
        else if (fase === 'lobby') filaActions.joinLobby(p);
      } else {
        setMobilePlayer(p);
        gravar(CHAVE_CELULAR, p);
        const naPartida = state?.jogadores.some(j => j.id === p.id);
        if (naPartida) filaActions.updatePlayer(p);
        else if (fase === 'lobby') filaActions.joinLobby(p);
      }

      setShowReg(false);
      setIsCapturing(false);
      setTempNome('');
      setEditingPlayerFoto(null);
      setEditingPlayerId(null);
    },
    [tempNome, modo, selectedMic, selectedCanal, editingPlayerId, editingPlayerFoto, localPlayers, mobilePlayer, state, fase, filaActions, salvarLocais],
  );

  const capturarCanvas = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const data = desenharQuadrado(video, video.videoWidth, video.videoHeight);
    (video.srcObject as MediaStream | null)?.getTracks().forEach(t => t.stop());
    registrarPlayer(data);
  }, [registrarPlayer]);

  const cancelarCamera = useCallback(() => {
    setIsCapturing(false);
    (videoRef.current?.srcObject as MediaStream | null)?.getTracks().forEach(t => t.stop());
  }, []);

  const abrirEditarPerfil = useCallback(
    async (player: MobilePlayer | null) => {
      if (!player) return;
      setEditingPlayerId(player.id);
      setEditingPlayerFoto(player.foto || null);
      setTempNome(player.nome || '');
      setSelectedCanal(player.canal ?? 'mix');
      if (player.deviceId) setSelectedMic(player.deviceId);
      setShowReg(true);
      if (modo === 'pc') await listarMics();
    },
    [modo, listarMics],
  );

  /** Celular: liga/desliga a pontuação da própria voz (fica guardado no aparelho) */
  const definirSemPontos = useCallback(
    (semPontos: boolean) => {
      if (!mobilePlayer) return;
      const p: MobilePlayer = { ...mobilePlayer, semPontos };
      setMobilePlayer(p);
      gravar(CHAVE_CELULAR, p);
      if (state?.jogadores.some(j => j.id === p.id)) filaActions.updatePlayer(p);
    },
    [mobilePlayer, state, filaActions],
  );

  /** Remove um cantor salvo neste PC */
  const esquecerLocal = useCallback(
    (id: string) => salvarLocais(localPlayers.filter(p => p.id !== id)),
    [localPlayers, salvarLocais],
  );

  return {
    showReg,
    setShowReg,
    tempNome,
    setTempNome,
    isCapturing,
    audioDevices,
    selectedMic,
    setSelectedMic,
    selectedCanal,
    setSelectedCanal,
    localPlayers,
    esquecerLocal,
    mobilePlayer,
    definirSemPontos,
    editingPlayerId,
    editingPlayerFoto,
    videoRef,
    abrirRegistro,
    abrirEditarPerfil,
    tirarFoto,
    capturarCanvas,
    registrarPlayer,
    cancelarCamera,
  };
}
