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
  const [mobilePlayer, setMobilePlayer] = useState<MobilePlayer | null>(() => {
    if (typeof window === 'undefined') return null;
    const saved = localStorage.getItem('mobilePlayer');
    return saved ? JSON.parse(saved) : null;
  });

  const videoRef = useRef<HTMLVideoElement>(null);

  const abrirRegistro = useCallback(async () => {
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

  const capturarCanvas = useCallback(() => {
    const canvas = document.createElement('canvas');
    if (videoRef.current) {
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      canvas.getContext('2d')?.drawImage(videoRef.current, 0, 0);
      const data = canvas.toDataURL('image/jpeg', 0.8);
      (videoRef.current.srcObject as MediaStream)?.getTracks().forEach(t => t.stop());
      registrarPlayer(data);
    }
  }, []);

  const registrarPlayer = useCallback((foto: string | null) => {
    const p: MobilePlayer = {
      id: Date.now().toString(),
      nome: tempNome || 'Voz Misteriosa',
      foto,
      deviceId: modo === 'pc' ? selectedMic : undefined,
    };

    if (modo === 'pc') {
      setLocalPlayers(prev => [...prev, p]);
      if (globalState.tocando?.fase === 'lobby') {
        filaActions.joinLobby(p);
      }
    } else {
      setMobilePlayer(p);
      localStorage.setItem('mobilePlayer', JSON.stringify(p));
      if (globalState.tocando?.fase === 'lobby') {
        filaActions.joinLobby(p);
      }
    }

    setShowReg(false);
    setIsCapturing(false);
    setTempNome('');
  }, [tempNome, modo, selectedMic, globalState.tocando?.fase, filaActions]);

  const cancelarCamera = useCallback(() => {
    setIsCapturing(false);
    (videoRef.current?.srcObject as MediaStream)?.getTracks().forEach(t => t.stop());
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
    videoRef,
    abrirRegistro,
    tirarFoto,
    capturarCanvas,
    registrarPlayer,
    cancelarCamera,
  };
}
