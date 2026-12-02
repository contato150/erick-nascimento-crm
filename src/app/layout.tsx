import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ObsidianMotionProvider } from "@/components/ui/MotionPrimitives";
import { ProvedorAvisos } from "@/components/ui/Toast";
import RolagemHorizontalGlobal from "@/components/ui/RolagemHorizontalGlobal";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Erick Nascimento | CRM",
  description: "Gestão de clientes, contratos, financeiro e agenda audiovisual.",
  // Verificação do Google Search Console: só aparece quando a variável existe no Vercel.
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#09090B",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
    >
      <body className="obsidian flex min-h-screen flex-col overflow-x-clip">
        <RolagemHorizontalGlobal />
        <ObsidianMotionProvider><ProvedorAvisos>{children}</ProvedorAvisos></ObsidianMotionProvider>
      </body>
    </html>
  );
}
