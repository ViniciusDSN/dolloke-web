import path from 'node:path';
import os from 'node:os';

// ==========================================
// CAMINHOS DO SISTEMA
// Código (este repositório) e dados (biblioteca, banco, fotos) ficam separados.
// Por padrão os dados ficam na pasta acima do repositório (ex.: Documentos\UVR).
// ==========================================

const REPO_DIR = process.cwd();
const LOCAL_DIR = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'Dolloke');

export const PATHS = {
  REPO_DIR,
  DATA_DIR: process.env.DOLLOKE_DATA_DIR || path.resolve(REPO_DIR, '..'),
  get BIBLIOTECA() { return path.join(this.DATA_DIR, 'biblioteca'); },
  get LIXEIRA() { return path.join(this.DATA_DIR, 'lixeira'); },
  get FOTOS() { return path.join(this.DATA_DIR, 'fotos'); },
  get JOBS_DIR() { return path.join(this.DATA_DIR, '.jobs'); },
  get DB_FILE() { return path.join(this.DATA_DIR, 'dolloke.db'); },
  get ESTADO_ANTIGO() { return path.join(this.DATA_DIR, 'estado_fila.json'); },
  get CONFIG_MOTOR() { return path.join(this.DATA_DIR, 'dolloke.config.json'); },
  RUNNER_DIR: process.env.DOLLOKE_UVR_DIR || path.join(process.env.DOLLOKE_DATA_DIR || path.resolve(REPO_DIR, '..'), 'uvr-headless-runner'),
  LOCAL_DIR,
  ENGINE_PY:
    process.env.DOLLOKE_ENGINE_PY ||
    path.join(LOCAL_DIR, 'venv', process.platform === 'win32' ? 'Scripts\\python.exe' : 'bin/python'),
  ENGINE_SCRIPT: path.join(REPO_DIR, 'engine', 'pipeline.py'),
};
