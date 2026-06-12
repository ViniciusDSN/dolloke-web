// ==========================================
// CONFIGURAÇÃO CENTRALIZADA DO BACKEND
// Todos os caminhos do sistema de arquivos
// ==========================================

import path from 'path';

// Define o diretório raiz como o pai da pasta dolloke-web por padrão (Zero-Config)
const DEFAULT_BASE_DIR = path.resolve(process.cwd(), '..');
const BASE_DIR = process.env.UVR_BASE_DIR || DEFAULT_BASE_DIR;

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

  /** Executável Python do venv do uvr-headless-runner (unifica dependências) */
  PYTHON_EXE: path.join(BASE_DIR, 'uvr-headless-runner', 'venv', 'Scripts', 'python.exe'),

  /** Pasta Scripts do venv do uvr-headless-runner */
  VENV_SCRIPTS: path.join(BASE_DIR, 'uvr-headless-runner', 'venv', 'Scripts'),

  /** Retorna o caminho de uma pasta de música na biblioteca */
  songDir: (folder: string) => path.join(BASE_DIR, 'biblioteca', folder),

  /** Retorna o caminho do notas.json de uma música */
  notasJson: (folder: string) => path.join(BASE_DIR, 'biblioteca', folder, 'notas.json'),

  /** Retorna o caminho do erro.json de uma música */
  erroJson: (folder: string) => path.join(BASE_DIR, 'biblioteca', folder, 'erro.json'),
} as const;
