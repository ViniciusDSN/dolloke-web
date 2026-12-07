// Avisos discretos (no lugar do alert() do navegador, que trava a tela).
// Qualquer parte do app chama avisar(); o componente <Avisos /> do layout mostra e some sozinho.

export type TipoAviso = 'erro' | 'info' | 'ok' | 'surpresa';
export interface Aviso {
  id: number;
  texto: string;
  tipo: TipoAviso;
}

type Ouvinte = (a: Aviso) => void;
const ouvintes = new Set<Ouvinte>();
let proximo = 1;

export function avisar(texto: string, tipo: TipoAviso = 'erro'): void {
  const a = { id: proximo++, texto, tipo };
  for (const o of ouvintes) o(a);
}

export function ouvirAvisos(o: Ouvinte): () => void {
  ouvintes.add(o);
  return () => {
    ouvintes.delete(o);
  };
}
