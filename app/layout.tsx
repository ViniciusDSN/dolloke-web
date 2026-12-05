import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Fredoka, Geist_Mono } from "next/font/google";
import "./globals.css";
import Avisos from "./components/Avisos";

// fontes baixadas no build e servidas pelo próprio Dolloke (funciona sem internet)
const fredoka = Fredoka({
  variable: "--font-fredoka",
  subsets: ["latin"],
});

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Dolloke",
  description: "Karaokê local com separação de voz por IA, pontuação em tempo real e suporte a múltiplos microfones.",
  icons: { icon: "/logo.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#120a24",
  // a página já é escura: impede o "modo escuro forçado" de navegadores de TV
  // (escurecia o amarelo, apagava a letra e invertia fotos escuras)
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${fredoka.variable} ${bricolage.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Avisos />
      </body>
    </html>
  );
}
