// Servidor de produção do Dolloke: "npm run build" uma vez, depois "npm start".
// HTTPS na 3000: o celular precisa dele para liberar o microfone.
// HTTP na 3001: para TVs cujo navegador recusa certificado feito em casa (a TV não usa microfone).
import { createServer as criarHttps } from 'node:https';
import { createServer as criarHttp } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import next from 'next';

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

const chave = path.join(dir, 'certificates', 'localhost-key.pem');
const cert = path.join(dir, 'certificates', 'localhost.pem');
const temCert = existsSync(chave) && existsSync(cert);

if (temCert) {
  await ouvir(criarHttps({ key: readFileSync(chave), cert: readFileSync(cert) }, atender), PORTA);
  console.log(`Dolloke HTTPS (PC e celulares): ${enderecos('https', PORTA)}`);
} else {
  console.warn('Sem certificates/localhost*.pem: só HTTP, e o microfone do celular não liga. Rode "npm run dev" uma vez para gerar o certificado.');
}
const portaHttp = temCert ? PORTA_HTTP : PORTA;
await ouvir(criarHttp(atender), portaHttp);
console.log(`Dolloke HTTP (TV): ${enderecos('http', portaHttp)}`);
