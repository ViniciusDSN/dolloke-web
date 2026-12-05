'use client';
// ==========================================
// APARELHO: id aleatório guardado no navegador
// Diz ao servidor quem pediu uma música surpresa (só esse aparelho vê o nome).
// ==========================================

const CHAVE = 'dolloke_aparelho';
let cache: string | null = null;

export function idAparelho(): string {
  if (cache) return cache;
  let id: string | null = null;
  try {
    id = localStorage.getItem(CHAVE);
  } catch { /* armazenamento bloqueado */ }
  if (!id || !/^[a-z0-9]{8,32}$/.test(id)) {
    id = (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).slice(0, 24);
    try {
      localStorage.setItem(CHAVE, id);
    } catch { /* fica só nesta aba */ }
  }
  cache = id;
  return id;
}
