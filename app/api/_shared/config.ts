// ==========================================
// CONFIGURAÇÃO CENTRALIZADA DO BACKEND
// Todos os caminhos do sistema de arquivos
// ==========================================

import path from 'path';

const BASE_DIR = process.env.UVR_BASE_DIR || String.raw`C:\Users\drdro\OneDrive\Documentos\UVR`;

export const PATHS = {
  /** Raiz do projeto UVR */
  BASE_DIR,

  /** Pasta da biblioteca de músicas processadas */
  BIBLIOTECA: path.join(BASE_DIR, 'biblioteca'),

  /** Arquivo de estado da fila (JSON) */
  STATE_FILE: path.join(BASE_DIR, 'estado_fila.json'),

  /** Pasta de output do UVR */
  OUTPUT: path.join(BASE_DIR, 'output'),

  /** Script Python principal */
  PYTHON_SCRIPT: path.join(BASE_DIR, 'main.py'),

  /** Executável Python do venv */
  PYTHON_EXE: path.join(BASE_DIR, '.venv', 'Scripts', 'python.exe'),

  /** Pasta Scripts do venv */
  VENV_SCRIPTS: path.join(BASE_DIR, '.venv', 'Scripts'),

  /** Retorna o caminho de uma pasta de música na biblioteca */
  songDir: (folder: string) => path.join(BASE_DIR, 'biblioteca', folder),

  /** Retorna o caminho do notas.json de uma música */
  notasJson: (folder: string) => path.join(BASE_DIR, 'biblioteca', folder, 'notas.json'),

  /** Retorna o caminho do erro.json de uma música */
  erroJson: (folder: string) => path.join(BASE_DIR, 'biblioteca', folder, 'erro.json'),
} as const;
