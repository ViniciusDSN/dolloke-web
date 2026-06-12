"use client";
import { useState, useRef, useCallback } from 'react';
import type { Modo, MobilePlayer, AudioDevice, GlobalState } from '../types';
import type { FilaActions } from './useFilaActions';

/**
 * Hook para registro de jogadores.
 * Encapsula captura de foto, listagem de microfones e registro.
 */
export function usePlayerRegistration(
  modo: Modo,
  filaActions: FilaActions,
  globalState: GlobalState,
) {
  const [showReg, setShowReg] = useState(false);
  const [tempNome, setTempNome] = useState('');
  const [isCapturing, setIsCapturing] = useState(false);
  const [audioDevices, setAudioDevices] = useState<AudioDevice[]>([]);
  const [selectedMic, setSelectedMic] = useState('');
  const [localPlayers, setLocalPlayers] = useState<MobilePlayer[]>([]);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [editingPlayerFoto, setEditingPlayerFoto] = useState<string | null>(null);
  const [mobilePlayer, setMobilePlayer] = useState<MobilePlayer | null>(() => {
    if (typeof window === 'undefined') return null;
    const saved = localStorage.getItem('mobilePlayer');
    return saved ? JSON.parse(saved) : null;
  });

  const videoRef = useRef<HTMLVideoElement>(null);

  const abrirRegistro = useCallback(async () => {
    setEditingPlayerId(null);
    setEditingPlayerFoto(null);
    setTempNome('');
    setShowReg(true);
    if (modo === 'pc') {
      try {
        await navigator.mediaDevices.getUserMedia({ audio: true });
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioInputs = devices.filter(d => d.kind === 'audioinput');
        setAudioDevices(audioInputs);
        if (audioInputs.length > 0) setSelectedMic(audioInputs[0].deviceId);
      } catch (err) {
        console.error('Erro ao listar microfones', err);
      }
    }
  }, [modo]);

  const tirarFoto = useCallback(async () => {
    setIsCapturing(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      alert('Sem acesso à câmera!');
      setIsCapturing(false);
    }
  }, []);

  const registrarPlayer = useCallback((foto: string | null) => {
    const fotoFinal = foto ?? editingPlayerFoto ?? null;
    const p: MobilePlayer = {
      id: editingPlayerId || Date.now().toString(),
      nome: tempNome || 'Voz Misteriosa',
      foto: fotoFinal,
      deviceId: modo === 'pc' ? selectedMic : undefined,
    };

    if (modo === 'pc') {
      if (editingPlayerId) {
        setLocalPlayers(prev => prev.map(player => player.id === editingPlayerId ? p : player));
        filaActions.send({ action: 'UPDATE_PLAYER', player: p });
      } else {
        setLocalPlayers(prev => [...prev, p]);
        if (globalState.tocando?.fase === 'lobby') {
          filaActions.joinLobby(p);
        }
      }
    } else {
      setMobilePlayer(p);
      localStorage.setItem('mobilePlayer', JSON.stringify(p));
      if (globalState.tocando?.fase === 'lobby') {
        if (editingPlayerId) {
          filaActions.send({ action: 'UPDATE_PLAYER', player: p });
        } else {
          filaActions.joinLobby(p);
        }
      }
    }

    setShowReg(false);
    setIsCapturing(false);
    setTempNome('');
    setEditingPlayerFoto(null);
    setEditingPlayerId(null);
  }, [tempNome, modo, selectedMic, editingPlayerId, editingPlayerFoto, globalState.tocando?.fase, filaActions]);

  const capturarCanvas = useCallback(() => {
    const canvas = document.createElement('canvas');
    if (videoRef.current) {
      const video = videoRef.current;
      const size = Math.min(video.videoWidth, video.videoHeight);
      canvas.width = size;
      canvas.height = size;
      
      const sx = (video.videoWidth - size) / 2;
      const sy = (video.videoHeight - size) / 2;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, sx, sy, size, size, 0, 0, size, size);
      }
      
      const data = canvas.toDataURL('image/jpeg', 0.8);
      (video.srcObject as MediaStream)?.getTracks().forEach(t => t.stop());
      registrarPlayer(data);
    }
  }, [registrarPlayer]);

  const cancelarCamera = useCallback(() => {
    setIsCapturing(false);
    (videoRef.current?.srcObject as MediaStream)?.getTracks().forEach(t => t.stop());
  }, []);

  const abrirEditarPerfil = useCallback((player: MobilePlayer | null) => {
    if (!player) return;
    setEditingPlayerId(player.id);
    setEditingPlayerFoto(player.foto || null);
    setTempNome(player.nome || '');
    setShowReg(true);
  }, []);

  return {
    showReg,
    setShowReg,
    tempNome,
    setTempNome,
    isCapturing,
    audioDevices,
    selectedMic,
    setSelectedMic,
    localPlayers,
    mobilePlayer,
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
