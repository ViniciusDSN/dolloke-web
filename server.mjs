// Servidor de produção do Dolloke: "npm run build" uma vez, depois "npm start".
// HTTPS na 3000: o celular precisa dele para liberar o microfone.
// HTTP na 3001: para TVs cujo navegador recusa certificado feito em casa (a TV não usa microfone).
import { createServer as criarHttps } from 'node:https';
import { createServer as criarHttp } from 'node:http';
import { existsSync, readFileSync, watchFile } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import next from 'next';
import { ARQ_CERT, ARQ_CHAVE, certValido, lerConfig, rodarDuckdns } from './scripts/duckdns.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const HOST = process.env.HOST || '0.0.0.0';
const PORTA = Number(process.env.PORT) || 3000;
const PORTA_HTTP = Number(process.env.PORT_HTTP) || PORTA + 1;

const app = next({ dev: false, dir, hostname: HOST, port: PORTA });
const atender = app.getRequestHandler();
await app.prepare();

const ouvir = (srv, porta) =>
  new Promise((ok, falha) => {
    srv.once('error', falha);
    srv.listen(porta, HOST, () => ok());
  });

const ips = Object.values(networkInterfaces())
  .flat()
  .filter(i => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
  .map(i => i.address);
const enderecos = (proto, porta) => [`${proto}://localhost:${porta}`, ...ips.map(ip => `${proto}://${ip}:${porta}`)].join('   ');

// certificado: o do DuckDNS (válido em qualquer celular) se houver; senão o feito em casa
const chave = path.join(dir, 'certificates', 'localhost-key.pem');
const cert = path.join(dir, 'certificates', 'localhost.pem');
const duck = lerConfig();
const usarDuck = !!(duck && (await certValido(duck.host)));
const temCert = usarDuck || (existsSync(chave) && existsSync(cert));
let duckAtivo = usarDuck;
if (duckAtivo) process.env.DOLLOKE_DUCK_ATIVO = '1'; // a TV mostra o endereço seguro no QR code
const credenciais = () =>
  duckAtivo ? { key: readFileSync(ARQ_CHAVE), cert: readFileSync(ARQ_CERT) } : { key: readFileSync(chave), cert: readFileSync(cert) };

let srvHttps = null;
if (temCert) {
  srvHttps = criarHttps(credenciais(), atender);
  await ouvir(srvHttps, PORTA);
  console.log(`Dolloke HTTPS (PC e celulares): ${enderecos('https', PORTA)}`);
  if (usarDuck) console.log(`Dolloke endereço seguro: https://${duck.host}:${PORTA}`);
} else {
  console.warn('Sem certificates/localhost*.pem: só HTTP, e o microfone do celular não liga. Rode "npm run dev" uma vez para gerar o certificado.');
}
const portaHttp = temCert ? PORTA_HTTP : PORTA;
await ouvir(criarHttp(atender), portaHttp);
console.log(`Dolloke HTTP (TV): ${enderecos('http', portaHttp)}`);

// DuckDNS: aponta o domínio para o IP atual e renova o certificado; de 12 em 12 horas.
// Certificado novo (daqui ou da tela de Configurações) entra no ar sem reiniciar.
const recarregarCert = async () => {
  const cfg = lerConfig();
  if (!srvHttps || !cfg || !(await certValido(cfg.host))) return;
  duckAtivo = true;
  process.env.DOLLOKE_DUCK_ATIVO = '1';
  srvHttps.setSecureContext(credenciais());
  console.log(`Dolloke endereço seguro: https://${cfg.host}:${PORTA}`);
};
rodarDuckdns();
setInterval(rodarDuckdns, 12 * 60 * 60 * 1000).unref();
watchFile(ARQ_CERT, { interval: 5000 }, () => recarregarCert());
