// Endereço seguro pelo DuckDNS: "seunome.duckdns.org" aponta para o IP do PC na rede de casa
// e ganha um certificado de verdade (Let's Encrypt). Assim qualquer celular abre direto, sem o aviso
// de "não seguro", e o microfone libera. O tráfego continua só na rede de casa.
//
// Configuração (feita pela tela de Configurações): <dados>/duckdns.json = { "dominio": "seunome", "token": "..." }
// Arquivos gerados: <dados>/.certs/duckdns/{cert.pem, key.pem, conta.pem, status.json}
// Validação do certificado por DNS (registro TXT pela API do DuckDNS): não precisa abrir porta no roteador.
//
// Uso direto: node scripts/duckdns.mjs   (atualiza o IP e renova o certificado se faltar < 30 dias)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DADOS = process.env.DOLLOKE_DATA_DIR || path.resolve(RAIZ, '..');
const ARQ_CONFIG = path.join(DADOS, 'duckdns.json');
const PASTA = path.join(DADOS, '.certs', 'duckdns');
export const ARQ_CERT = path.join(PASTA, 'cert.pem');
export const ARQ_CHAVE = path.join(PASTA, 'key.pem');
const ARQ_CONTA = path.join(PASTA, 'conta.pem');
const ARQ_STATUS = path.join(PASTA, 'status.json');
const RENOVAR_DIAS = 30;
const ESPERA_DNS_MS = 60_000; // o TXT do DuckDNS leva até ~1 min para valer em todo lugar

/** "Seunome", "seunome.duckdns.org" ou "https://seunome.duckdns.org" viram "seunome" */
export function limparDominio(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.duckdns\.org$/, '');
}

export function lerConfig() {
  try {
    const c = JSON.parse(fs.readFileSync(ARQ_CONFIG, 'utf8'));
    const dominio = limparDominio(c.dominio);
    const token = String(c.token || '').trim();
    if (!/^[a-z0-9-]{1,63}$/.test(dominio) || !/^[0-9a-f-]{20,64}$/i.test(token)) return null;
    return { dominio, token, host: `${dominio}.duckdns.org` };
  } catch {
    return null;
  }
}

export function salvarConfig(dominio, token) {
  fs.writeFileSync(ARQ_CONFIG, JSON.stringify({ dominio: limparDominio(dominio), token: String(token).trim() }, null, 2), 'utf8');
}

export function lerStatus() {
  try {
    return JSON.parse(fs.readFileSync(ARQ_STATUS, 'utf8'));
  } catch {
    return {};
  }
}

function gravarStatus(s) {
  fs.mkdirSync(PASTA, { recursive: true });
  const atual = lerStatus();
  fs.writeFileSync(ARQ_STATUS, JSON.stringify({ ...atual, ...s, em: Date.now() }, null, 2), 'utf8');
}

/** IP do PC na rede de casa (192.168.x primeiro) */
export function ipLocal() {
  const ips = [];
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista ?? []) {
      if (i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')) ips.push(i.address);
    }
  }
  ips.sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
  return ips[0] || null;
}

/** Certificado válido (existe, é deste domínio e não vence nos próximos `dias`)? Devolve a validade ou null. */
export async function certValido(host, dias = 0) {
  if (!fs.existsSync(ARQ_CERT) || !fs.existsSync(ARQ_CHAVE)) return null;
  try {
    const { crypto } = (await import('acme-client')).default;
    const info = crypto.readCertificateInfo(fs.readFileSync(ARQ_CERT));
    const nomes = [info.domains?.commonName, ...(info.domains?.altNames || [])];
    if (host && !nomes.includes(host)) return null;
    const vence = new Date(info.notAfter).getTime();
    return vence - Date.now() > dias * 86_400_000 ? vence : null;
  } catch {
    return null;
  }
}

async function duck(cfg, extra) {
  const q = new URLSearchParams({ domains: cfg.dominio, token: cfg.token, ...extra });
  const r = await fetch(`https://www.duckdns.org/update?${q}`, { signal: AbortSignal.timeout(15_000) });
  const txt = (await r.text()).trim();
  if (!txt.startsWith('OK')) throw new Error('O DuckDNS recusou (confira o nome do domínio e o token).');
  return txt;
}

/** Aponta o domínio para o IP do PC na rede de casa */
export async function atualizarIp(cfg = lerConfig()) {
  if (!cfg) return null;
  const ip = ipLocal();
  if (!ip) throw new Error('Sem IP de rede local.');
  await duck(cfg, { ip });
  gravarStatus({ ip, dominio: cfg.host });
  return ip;
}

/** Tira (ou renova) o certificado pelo Let's Encrypt, com o desafio de DNS via TXT do DuckDNS */
export async function emitirCert(cfg = lerConfig(), log = console.log) {
  if (!cfg) return null;
  const acme = (await import('acme-client')).default;
  acme.setLogger(() => {});
  fs.mkdirSync(PASTA, { recursive: true });
  let conta;
  if (fs.existsSync(ARQ_CONTA)) conta = fs.readFileSync(ARQ_CONTA);
  else {
    conta = await acme.crypto.createPrivateKey();
    fs.writeFileSync(ARQ_CONTA, conta);
  }
  const cliente = new acme.Client({ directoryUrl: acme.directory.letsencrypt.production, accountKey: conta });
  const [chave, csr] = await acme.crypto.createCsr({ altNames: [cfg.host] });
  gravarStatus({ etapa: 'emitindo', erro: null });
  log(`[duckdns] pedindo certificado para ${cfg.host} (leva 1 a 2 minutos)...`);
  const cert = await cliente.auto({
    csr,
    termsOfServiceAgreed: true, // o usuário aceita na tela de Configurações, antes de salvar
    challengePriority: ['dns-01'],
    skipChallengeVerification: true, // o DNS do roteador pode não enxergar o TXT; esperamos a propagação
    challengeCreateFn: async (_authz, _desafio, valor) => {
      await duck(cfg, { txt: valor, verbose: 'true' });
      await new Promise(r => setTimeout(r, ESPERA_DNS_MS));
    },
    challengeRemoveFn: async () => {
      await duck(cfg, { txt: 'removido', clear: 'true' }).catch(() => {});
    },
  });
  fs.writeFileSync(ARQ_CHAVE, chave);
  fs.writeFileSync(ARQ_CERT, cert);
  const vence = await certValido(cfg.host);
  gravarStatus({ etapa: 'pronto', venceEm: vence, erro: null });
  log(`[duckdns] certificado pronto: https://${cfg.host} (vale até ${new Date(vence).toLocaleDateString('pt-BR')})`);
  return vence;
}

/** Tudo: IP + certificado (só emite se não houver ou vencer em < 30 dias). Nunca lança erro. */
export async function rodarDuckdns(log = console.log) {
  const cfg = lerConfig();
  if (!cfg) return { ativo: false };
  try {
    const ip = await atualizarIp(cfg);
    log(`[duckdns] ${cfg.host} -> ${ip}`);
    let vence = await certValido(cfg.host, RENOVAR_DIAS);
    if (!vence) vence = await emitirCert(cfg, log);
    return { ativo: true, host: cfg.host, vence };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    gravarStatus({ etapa: 'erro', erro });
    log(`[duckdns] falhou: ${erro}`);
    return { ativo: false, erro };
  }
}

// rodando direto pela linha de comando
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await rodarDuckdns();
  if (!lerConfig()) console.log('Sem duckdns.json: configure o domínio e o token na tela de Configurações.');
  process.exit(r.erro ? 1 : 0);
}
