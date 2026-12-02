import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { PATHS } from './paths';

// ==========================================
// ENDEREÇO SEGURO (DuckDNS) do lado do Next
// O trabalho pesado (IP + certificado) fica em scripts/duckdns.mjs; aqui só lemos/gravamos
// a configuração e disparamos o script em segundo plano.
// ==========================================

const ARQ_CONFIG = () => path.join(PATHS.DATA_DIR, 'duckdns.json');
const ARQ_STATUS = () => path.join(PATHS.DATA_DIR, '.certs', 'duckdns', 'status.json');
const ARQ_CERT = () => path.join(PATHS.DATA_DIR, '.certs', 'duckdns', 'cert.pem');

export function limparDominio(s: string): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.duckdns\.org$/, '');
}

export const dominioValido = (d: string) => /^[a-z0-9-]{1,63}$/.test(d);
export const tokenValido = (t: string) => /^[0-9a-f-]{20,64}$/i.test(t);

export function lerDuckdns(): { dominio: string; host: string } | null {
  try {
    const c = JSON.parse(fs.readFileSync(ARQ_CONFIG(), 'utf8'));
    const dominio = limparDominio(c.dominio);
    if (!dominioValido(dominio) || !tokenValido(String(c.token || ''))) return null;
    return { dominio, host: `${dominio}.duckdns.org` };
  } catch {
    return null;
  }
}

export interface StatusDuckdns {
  configurado: boolean;
  host?: string;
  ip?: string;
  etapa?: 'emitindo' | 'pronto' | 'erro';
  erro?: string | null;
  venceEm?: number;
  /** certificado já existe (endereço seguro funcionando ou pronto para funcionar) */
  certificado: boolean;
}

export function statusDuckdns(): StatusDuckdns {
  const cfg = lerDuckdns();
  let st: Record<string, unknown> = {};
  try {
    st = JSON.parse(fs.readFileSync(ARQ_STATUS(), 'utf8'));
  } catch { /* ainda não rodou */ }
  const certificado = !!cfg && fs.existsSync(ARQ_CERT()) && st.dominio === cfg.host && typeof st.venceEm === 'number';
  return {
    configurado: !!cfg,
    host: cfg?.host,
    ip: typeof st.ip === 'string' ? st.ip : undefined,
    etapa: st.etapa as StatusDuckdns['etapa'],
    erro: (st.erro as string | null) ?? null,
    venceEm: typeof st.venceEm === 'number' ? st.venceEm : undefined,
    certificado,
  };
}

export function salvarDuckdns(dominio: string, token: string) {
  fs.writeFileSync(ARQ_CONFIG(), JSON.stringify({ dominio: limparDominio(dominio), token: token.trim() }, null, 2), 'utf8');
}

/** Tira o domínio da configuração (o arquivo vai para a lixeira do Dolloke, não é apagado) */
export function removerDuckdns() {
  if (!fs.existsSync(ARQ_CONFIG())) return;
  fs.mkdirSync(PATHS.LIXEIRA, { recursive: true });
  fs.renameSync(ARQ_CONFIG(), path.join(PATHS.LIXEIRA, `duckdns-${Date.now()}.json`));
}

/** Roda scripts/duckdns.mjs em segundo plano (IP + certificado); o andamento sai no status.json */
export function dispararDuckdns() {
  const filho = spawn(process.execPath, [path.join(PATHS.REPO_DIR, 'scripts', 'duckdns.mjs')], {
    cwd: PATHS.REPO_DIR,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, NODE_OPTIONS: '', DOLLOKE_DATA_DIR: PATHS.DATA_DIR },
  });
  filho.unref();
}
