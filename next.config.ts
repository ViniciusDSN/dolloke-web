import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // celulares pela rede de casa (IP ou endereço seguro do DuckDNS)
  allowedDevOrigins: ['192.168.10.160', 'bulldozer-punctual-kindling.ngrok-free.dev', '*.duckdns.org'],
};

export default nextConfig;
