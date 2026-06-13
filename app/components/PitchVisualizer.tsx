"use client";
import React, { useRef, useEffect } from 'react';
import type { NotaGabarito, AppConfig } from '../types';
import { noteFromPitch } from '../utils/audio';
import { TOLERANCIA_DIFICULDADE } from '../constants';

// Interface de um segmento de nota agrupado para renderização
interface NotaSegmento {
  start: number;
  end: number;
  midi: number;
}

// Histórico de afinação do cantor para desenhar a linha/rastro
interface PitchHistoryPoint {
  time: number;
  midi: number | null;
  matched: boolean;
}

// Partícula para efeito de faíscas ao acertar notas
interface Particula {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number; // 1.0 a 0.0
}

interface PitchVisualizerProps {
  gabarito: NotaGabarito[];
  currentTime: number;
  players: {
    id: string;
    nome: string;
    score: number;
    // Cor do cantor atribuída pelo player
    color?: string;
    deviceId?: string;
  }[];
  // Dicionário de pitches em tempo real passado como Ref para evitar re-renderizações React
  livePitchesRef: React.RefObject<Record<string, number>>;
  height?: number;
  isMobile?: boolean;
  config?: AppConfig;
}

// Paleta de cores vibrantes para os cantores caso não tenham uma definida
const PALETA_CORES = [
  '#ff6b00', // Laranja Elétrico
  '#ff007f', // Magenta Neon
  '#39ff14', // Verde Limão
  '#00f0ff', // Ciano Glacial
  '#ffb800', // Amarelo Ouro
  '#b026ff', // Roxo Neon
];

export default function PitchVisualizer({
  gabarito = [],
  currentTime = 0,
  players = [],
  livePitchesRef,
  height = 180,
  isMobile = false,
  config,
}: PitchVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playheadRatio = 0.25; // Playhead posicionado a 25% da esquerda
  
  // Refs para manter estado persistente entre ciclos de animação sem remontar React
  const segmentosRef = useRef<NotaSegmento[]>([]);
  const singerHistoriesRef = useRef<Record<string, PitchHistoryPoint[]>>({});
  const particulasRef = useRef<Particula[]>([]);
  const centerMidiRef = useRef<number>(60); // Inicia no C4 (MIDI 60)
  
  const currentTimeRef = useRef<number>(currentTime);
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  const configRef = useRef<AppConfig | undefined>(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  // --- 1. Agrupar gabarito de notas em cápsulas horizontais ---
  useEffect(() => {
    if (!gabarito || gabarito.length === 0) {
      segmentosRef.current = [];
      return;
    }

    const segments: NotaSegmento[] = [];
    let currentSegment: NotaSegmento | null = null;

    // Gabarito vem como lista de {t, f}. Agrupamos consecutivas de mesma nota MIDI
    gabarito.forEach((nota) => {
      if (nota.f <= 0) {
        if (currentSegment) {
          segments.push(currentSegment);
          currentSegment = null;
        }
        return;
      }

      const midi = noteFromPitch(nota.f);
      
      if (currentSegment && currentSegment.midi === midi && (nota.t - currentSegment.end) <= 0.25) {
        // Estende o segmento atual
        currentSegment.end = nota.t;
      } else {
        // Salva o anterior e cria um novo
        if (currentSegment) {
          segments.push(currentSegment);
        }
        currentSegment = {
          start: nota.t,
          end: nota.t + 0.1, // duração padrão de uma amostra
          midi,
        };
      }
    });

    if (currentSegment) {
      segments.push(currentSegment);
    }

    segmentosRef.current = segments;
  }, [gabarito]);

  // --- 2. Tópico principal de animação e renderização (60fps) ---
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;

    // Configurações do Viewport
    const timeWindow = isMobile ? 5 : 8; // segundos exibidos na tela
    const pixelsPerSecond = canvas.width / timeWindow;
      const pixelsPerSemitone = isMobile ? 4.5 : 5.2;

    // Achar cor estável para cada jogador com base no índice
    const getPlayerColor = (playerId: string, index: number) => {
      const player = players.find(p => p.id === playerId);
      if (player?.color) return player.color;
      return PALETA_CORES[index % PALETA_CORES.length];
    };

    const draw = () => {
      const W = canvas.width;
      const H = canvas.height;
      const currTime = currentTimeRef.current;

      const pxPerSec = W / timeWindow;
      const playheadX = W * playheadRatio;

      // Limpa a tela com fundo escuro translúcido para efeito de rastro
      ctx.fillStyle = 'rgba(9, 9, 11, 0.95)';
      ctx.fillRect(0, 0, W, H);

      // --- A. Calcular Viewport Vertical Suave (Center MIDI) ---
      // Pegar notas visíveis no momento
      const visibleNotes = segmentosRef.current.filter(
        seg => seg.end >= currTime - 2 && seg.start <= currTime + 6
      );

      let targetMidi = 60;
      if (visibleNotes.length > 0) {
        const sum = visibleNotes.reduce((acc, seg) => acc + seg.midi, 0);
        targetMidi = sum / visibleNotes.length;
      } else {
        // Se não houver notas, mantém o valor ou usa a média de toda a música
        targetMidi = centerMidiRef.current;
      }

      // Suaviza a transição da câmera vertical
      centerMidiRef.current += (targetMidi - centerMidiRef.current) * 0.11;
      const centerMidi = centerMidiRef.current;

      // --- B. Desenhar Grade de Semitons (Fundo) ---
      ctx.strokeStyle = 'rgba(63, 63, 70, 0.15)';
      ctx.lineWidth = 1;
      const minMidi = Math.floor(centerMidi - H / (2 * pixelsPerSemitone));
      const maxMidi = Math.ceil(centerMidi + H / (2 * pixelsPerSemitone));

      for (let m = minMidi; m <= maxMidi; m++) {
        const y = H / 2 - (m - centerMidi) * pixelsPerSemitone;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();

        // Nomear notas chave (C, E, G, B) nas bordas
        const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        const noteName = noteNames[m % 12];
        const octave = Math.floor(m / 12) - 1;

        if (noteName === 'C' || noteName === 'E' || noteName === 'G' || noteName === 'B') {
          ctx.fillStyle = 'rgba(113, 113, 122, 0.35)';
          ctx.font = '8px monospace';
          ctx.fillText(`${noteName}${octave}`, 6, y - 2);
        }
      }

      // --- C. Desenhar Linha do Playhead (Marcador de Tempo) ---
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.4)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playheadX, 0);
      ctx.lineTo(playheadX, H);
      ctx.stroke();
      ctx.setLineDash([]); // Reseta

      // --- D. Desenhar Cápsulas de Referência (Gabarito Azul) ---
      segmentosRef.current.forEach((seg) => {
        // Filtragem frustum culling (fora da tela)
        const xStart = playheadX + (seg.start - currTime) * pxPerSec;
        const xEnd = playheadX + (seg.end - currTime) * pxPerSec;
        
        if (xEnd < -20 || xStart > W + 20) return;

        const y = H / 2 - (seg.midi - centerMidi) * pixelsPerSemitone;
        const rectH = pixelsPerSemitone * 1.5;

        // Efeito de neon azul
        ctx.save();
        ctx.shadowBlur = 10;
        ctx.shadowColor = 'rgba(59, 130, 246, 0.7)';
        ctx.fillStyle = 'rgba(30, 58, 138, 0.85)'; // Azul escuro sólido
        ctx.strokeStyle = '#60a5fa'; // Borda azul brilhante
        ctx.lineWidth = 1.5;

        // Desenhar cápsula arredondada
        ctx.beginPath();
        ctx.roundRect(xStart, y - rectH / 2, Math.max(10, xEnd - xStart), rectH, rectH / 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      // --- E. Processar e Desenhar Afinação dos Cantores ---
      players.forEach((player, idx) => {
        const color = getPlayerColor(player.id, idx);
        const pitchHz = livePitchesRef.current?.[player.id];

        // 1. Atualizar histórico do cantor
        let history = singerHistoriesRef.current[player.id];
        if (!history) {
          history = [];
          singerHistoriesRef.current[player.id] = history;
        }

        // Converter pitch para MIDI
        let currentMidi: number | null = null;
        let matched = false;

        const currentConfig = configRef.current;
        const latencyMs = player.deviceId 
          ? (currentConfig?.latencyPC ?? 150) 
          : (currentConfig?.latencyCelular ?? 250);
        const latencySec = latencyMs / 1000;
        const adjustedTime = currTime - latencySec;

        if (pitchHz && pitchHz > 0) {
          const rawMidi = noteFromPitch(pitchHz);

          // Achar a nota guia esperada no tempo ajustado para alinhar oitavas
          const expectedNote = gabarito.find(n => Math.abs(n.t - adjustedTime) < 0.2);

          if (expectedNote && expectedNote.f > 0) {
            const expMidi = noteFromPitch(expectedNote.f);
            
            // Octave wrapping: desloca a voz do cantor em múltiplos de 12 semitons
            currentMidi = rawMidi + 12 * Math.round((expMidi - rawMidi) / 12);

            // Verificar se está batendo com a nota esperada
            let diff = (currentMidi - expMidi) % 12;
            if (diff > 6) diff -= 12;
            if (diff < -6) diff += 12;
            matched = Math.abs(diff) <= TOLERANCIA_DIFICULDADE;
          } else {
            currentMidi = rawMidi; // Sem nota de referência, usa a oitava natural
          }
        }

        // Adiciona novo ponto no histórico
        history.push({
          time: adjustedTime,
          midi: currentMidi,
          matched,
        });

        // Limpa o histórico de pontos muito antigos (fora da tela à esquerda, ex: >6s no passado)
        singerHistoriesRef.current[player.id] = history.filter(
          pt => pt.time >= currTime - 6
        );

        // 2. Desenhar a Linha de Rastro (Style Nightingale)
        ctx.save();
        ctx.lineWidth = isMobile ? 3 : 4.5;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        ctx.strokeStyle = color;
        ctx.shadowBlur = 8;
        ctx.shadowColor = color;

        ctx.beginPath();
        let drawing = false;

        history.forEach((pt) => {
          if (pt.midi === null) {
            drawing = false;
            return;
          }

          const x = playheadX + (pt.time - currTime) * pxPerSec;
          const y = H / 2 - (pt.midi - centerMidi) * pixelsPerSemitone;

          if (!drawing) {
            ctx.moveTo(x, y);
            drawing = true;
          } else {
            ctx.lineTo(x, y);
          }
        });
        ctx.stroke();
        ctx.restore();

        // 3. Desenhar o Cursor/Ponteiro no Playhead (Style Fortnite Festival)
        if (currentMidi !== null) {
          const cursorX = playheadX - latencySec * pxPerSec;
          const cursorY = H / 2 - (currentMidi - centerMidi) * pixelsPerSemitone;
          
          ctx.save();
          ctx.shadowBlur = 15;
          ctx.shadowColor = color;
          ctx.fillStyle = color;
          
          // Efeito de pulso se estiver acertando
          const radius = matched ? (isMobile ? 7 : 9) : (isMobile ? 5 : 6);
          ctx.beginPath();
          ctx.arc(cursorX, cursorY, radius, 0, Math.PI * 2);
          ctx.fill();

          // Detalhe brilhante branco no centro do cursor
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cursorX, cursorY, radius * 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // 4. Sistema de Partículas (Ao acertar a nota)
          if (matched && Math.random() < 0.6) {
            particulasRef.current.push({
              x: cursorX,
              y: cursorY,
              vx: (Math.random() - 0.7) * 2.5 - 1.5, // espalha para trás (esquerda)
              vy: (Math.random() - 0.5) * 4.5,
              color,
              size: Math.random() * 3.5 + 1.5,
              life: 1.0,
            });
          }
        }
      });

      // --- F. Atualizar e Renderizar Sistema de Partículas ---
      ctx.save();
      particulasRef.current.forEach((p, idx) => {
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 0.035; // diminui a vida a cada frame

        if (p.life <= 0) return;

        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.life;
        ctx.shadowBlur = 6;
        ctx.shadowColor = p.color;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      // Limpar partículas mortas
      particulasRef.current = particulasRef.current.filter(p => p.life > 0);

      animId = requestAnimationFrame(draw);
    };

    // Ajusta o tamanho do canvas para o CSS
    const resizeCanvas = () => {
      canvas.width = canvas.parentElement?.clientWidth || W;
      canvas.height = height;
    };
    
    // Configura tamanho inicial e escuta resize
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // Inicia loop
    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [players, livePitchesRef, height, isMobile, gabarito]);

  // Canvas responsivo
  return (
    <div className="w-full overflow-hidden bg-zinc-950/80 rounded-2xl border border-zinc-800 shadow-inner relative select-none">
      <canvas ref={canvasRef} className="block w-full" style={{ height }} />
      {/* Marcador visual 'AGORA' no playhead */}
      <div 
        className="absolute top-2 text-[8px] font-black tracking-widest text-blue-400/70 select-none uppercase pointer-events-none" 
        style={{ left: `calc(${playheadRatio * 100}% + 6px)` }}
      >
        Cantar
      </div>
    </div>
  );
}

// Reset dos tipos auxiliares no Window para NextJS compiladores
const W = 800;
