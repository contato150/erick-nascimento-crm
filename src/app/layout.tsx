import type { Metadata, Viewport } from "next";
import { Google_Sans } from "next/font/google";
import "./globals.css";
import { ObsidianMotionProvider } from "@/components/ui/MotionPrimitives";
import { ProvedorAvisos } from "@/components/ui/Toast";
import RolagemHorizontalGlobal from "@/components/ui/RolagemHorizontalGlobal";

const googleSans = Google_Sans({
  variable: "--font-google-sans",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "700"],
});

// Aplica o tema salvo (claro ou noturno) antes da primeira pintura, sem piscar.
const SCRIPT_TEMA = `try{var t=localStorage.getItem('crm:tema');document.documentElement.setAttribute('data-theme',t==='noturno'?'noturno':'claro')}catch(e){}`;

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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F2F2F2" },
    { media: "(prefers-color-scheme: dark)", color: "#1A1A1A" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      data-theme="claro"
      suppressHydrationWarning
      className={`${googleSans.variable} antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="obsidian flex min-h-screen flex-col overflow-x-clip">
        <RolagemHorizontalGlobal />
        <ObsidianMotionProvider><ProvedorAvisos>{children}</ProvedorAvisos></ObsidianMotionProvider>
      </body>
    </html>
  );
}
