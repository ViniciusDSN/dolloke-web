// "Iniciar Dolloke" (atalho na área de trabalho): o jeito do dia a dia, sem terminal.
// 1. Já está rodando (porta 3000 ocupada)? Só abre o navegador.
// 2. Código mudou desde o último build? Faz o build (uns minutos, só nessas vezes).
// 3. Sobe a produção (server.mjs) e abre o navegador no endereço seguro (ou no localhost).
// Fechar esta janela desliga o Dolloke.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { certValido, lerConfig } from './duckdns.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTA = 3000;

const portaOcupada = () =>
  new Promise(ok => {
    const s = net.connect(PORTA, '127.0.0.1');
    s.once('connect', () => {
      s.destroy();
      ok(true);
    });
    s.once('error', () => ok(false));
  });

async function endereco() {
  const cfg = lerConfig();
  if (cfg && (await certValido(cfg.host))) return `https://${cfg.host}:${PORTA}`;
  return `https://localhost:${PORTA}`;
}

const abrir = url => spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();

/** arquivo mais novo do código (o que entra no build) */
function maisNovo(p) {
  let t = 0;
  const st = fs.statSync(p, { throwIfNoEntry: false });
  if (!st) return 0;
  if (!st.isDirectory()) return st.mtimeMs;
  for (const n of fs.readdirSync(p)) t = Math.max(t, maisNovo(path.join(p, n)));
  return t;
}

function precisaBuild() {
  const id = path.join(raiz, '.next', 'BUILD_ID');
  if (!fs.existsSync(id)) return true;
  const feito = fs.statSync(id).mtimeMs;
  const fontes = ['app', 'lib', 'public', 'next.config.ts', 'package.json', 'postcss.config.mjs', 'tsconfig.json'];
  return fontes.some(f => maisNovo(path.join(raiz, f)) > feito);
}

const url = await endereco();
if (await portaOcupada()) {
  console.log(`O Dolloke já está rodando. Abrindo ${url}`);
  abrir(url);
  process.exit(0);
}

if (precisaBuild()) {
  console.log('O código mudou desde a última vez: preparando o Dolloke (leva alguns minutos, só desta vez)...');
  const next = path.join(raiz, 'node_modules', 'next', 'dist', 'bin', 'next');
  const r = spawnSync(process.execPath, [next, 'build'], { cwd: raiz, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error('\nO build falhou (veja o erro acima). O Dolloke não foi iniciado.');
    process.exit(1);
  }
}

console.log('\nIniciando o Dolloke... (feche esta janela para desligar)\n');
const srv = spawn(process.execPath, ['--max-http-header-size=131072', path.join(raiz, 'server.mjs')], { cwd: raiz, stdio: 'inherit' });
srv.on('exit', c => process.exit(c ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => srv.kill(s));

// abre o navegador quando o servidor responder
for (let i = 0; i < 60; i++) {
  await new Promise(r => setTimeout(r, 1000));
  if (await portaOcupada()) {
    console.log(`\nAbrindo ${url}\n`);
    abrir(url);
    break;
  }
}
