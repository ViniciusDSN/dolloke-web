"use client";
import { useEffect, useRef, useState } from 'react';

/**
 * Confirmação por dois toques (para botões perigosos no celular, como pular/cancelar):
 * o 1º toque arma o botão por alguns segundos; só o 2º toque executa.
 */
export function useDoisToques(acao: () => void, ms = 3000) {
  const [armado, setArmado] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const tocar = () => {
    if (timer.current) clearTimeout(timer.current);
    if (armado) {
      setArmado(false);
      acao();
      return;
    }
    setArmado(true);
    timer.current = setTimeout(() => setArmado(false), ms);
  };

  return { armado, tocar };
}
