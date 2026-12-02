// "npm run dev": sobe o Next com limite maior de cabeçalho HTTP.
// O YouTube passou a responder a busca com cabeçalhos maiores que os 16 KB padrão do
// Node, e o yt-search falhava com "Header overflow" (a busca voltava sem vídeos).
// O Next só repassa para o servidor o que está em NODE_OPTIONS, por isso este script.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARQ_CERT, ARQ_CHAVE, certValido, lerConfig, rodarDuckdns } from './duckdns.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const next = path.join(raiz, 'node_modules', 'next', 'dist', 'bin', 'next');
const env = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --max-http-header-size=131072`.trim() };

// DuckDNS configurado e com certificado válido: o Next usa ele (celulares abrem sem aviso).
// Atualiza o IP do domínio e renova em segundo plano; certificado novo só vale depois de reiniciar.
const cfg = lerConfig();
const certDuck = cfg && (await certValido(cfg.host)) ? ['--experimental-https-key', ARQ_CHAVE, '--experimental-https-cert', ARQ_CERT] : [];
if (cfg) {
  rodarDuckdns().then(r => {
    if (r.ativo && !certDuck.length) console.log('[duckdns] certificado novo pronto: reinicie o Dolloke para usar o endereço seguro.');
  });
}
if (certDuck.length) {
  env.DOLLOKE_DUCK_ATIVO = '1'; // a TV mostra o endereço seguro no QR code
  console.log(`[duckdns] endereço seguro: https://${cfg.host}:3000`);
}

const filho = spawn(process.execPath, [next, 'dev', '--experimental-https', ...certDuck, '-H', '0.0.0.0', ...process.argv.slice(2)], {
  cwd: raiz,
  env,
  stdio: 'inherit',
});
filho.on('exit', codigo => process.exit(codigo ?? 0));
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => filho.kill(sinal));
