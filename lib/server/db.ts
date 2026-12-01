import fs from 'node:fs';
import { PATHS } from './paths';

// ==========================================
// BANCO LOCAL (SQLite embutido no Node 24, sem dependência extra)
// ==========================================

type Row = Record<string, unknown>;
interface Statement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): Row | undefined;
  all(...params: unknown[]): Row[];
}
interface Database {
  exec(sql: string): void;
  prepare(sql: string): Statement;
}

const g = globalThis as unknown as { __dollokeDb?: Database };

function abrir(): Database {
  // carregado em tempo de execução: o empacotador do Next não entende node:sqlite
  const silenciar = process.emitWarning;
  process.emitWarning = ((w: string | Error, ...rest: unknown[]) => {
    const msg = typeof w === 'string' ? w : w?.message;
    if (msg && msg.includes('SQLite')) return;
    return (silenciar as (...a: unknown[]) => void).call(process, w, ...rest);
  }) as typeof process.emitWarning;
  const { DatabaseSync } = (process as unknown as { getBuiltinModule(id: string): unknown }).getBuiltinModule(
    'node:sqlite',
  ) as { DatabaseSync: new (file: string) => Database };
  process.emitWarning = silenciar;

  fs.mkdirSync(PATHS.DATA_DIR, { recursive: true });
  const db = new DatabaseSync(PATHS.DB_FILE);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS kv (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS historico (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      data INTEGER NOT NULL,
      song_id TEXT NOT NULL,
      titulo TEXT NOT NULL,
      capa_url TEXT,
      jogadores TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL,
      song_id TEXT,
      fila_id TEXT,
      titulo TEXT NOT NULL,
      params TEXT NOT NULL,
      status TEXT NOT NULL,
      progresso INTEGER NOT NULL DEFAULT 0,
      etapa TEXT NOT NULL DEFAULT '',
      erro TEXT,
      criado_em INTEGER NOT NULL,
      atualizado_em INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, criado_em);
  `);
  return db;
}

export function db(): Database {
  if (!g.__dollokeDb) g.__dollokeDb = abrir();
  return g.__dollokeDb;
}

export function kvGet<T>(k: string): T | null {
  const row = db().prepare('SELECT v FROM kv WHERE k = ?').get(k);
  if (!row) return null;
  try {
    return JSON.parse(String(row.v)) as T;
  } catch {
    return null;
  }
}

export function kvSet(k: string, v: unknown): void {
  db().prepare('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, JSON.stringify(v));
}
