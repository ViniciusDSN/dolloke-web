import os from 'node:os';
import QRCode from 'qrcode';
import { statusDuckdns } from '@/lib/server/duckdns';

// Endereço do Dolloke na rede de casa, para a TV mostrar "entre pelo celular"
// (texto + QR code em SVG, gerado aqui para não pesar a TV)
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const porta = url.port || (url.protocol === 'https:' ? '443' : '80');
  const ips: string[] = [];
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista ?? []) {
      if (i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')) ips.push(i.address);
    }
  }
  // rede de casa primeiro (192.168.x / 10.x)
  ips.sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
  const enderecos = ips.map(ip => `${url.protocol}//${ip}${porta === '443' || porta === '80' ? '' : `:${porta}`}`);
  // endereço seguro (DuckDNS) primeiro, quando o servidor já está usando o certificado dele
  const duck = statusDuckdns();
  if (duck.certificado && duck.host && process.env.DOLLOKE_DUCK_ATIVO === '1') {
    enderecos.unshift(`https://${duck.host}:${process.env.PORT || 3000}`);
  }
  const qr = enderecos[0]
    ? await QRCode.toString(enderecos[0], { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#170f30', light: '#ffffff' } })
    : null;
  return Response.json({ enderecos, qr }, { headers: { 'Cache-Control': 'no-store' } });
}
