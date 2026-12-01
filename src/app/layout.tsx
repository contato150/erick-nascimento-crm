import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ObsidianMotionProvider } from "@/components/ui/MotionPrimitives";
import { ProvedorAvisos } from "@/components/ui/Toast";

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
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="obsidian min-h-full flex flex-col overflow-x-clip">
        <ObsidianMotionProvider><ProvedorAvisos>{children}</ProvedorAvisos></ObsidianMotionProvider>
      </body>
    </html>
  );
}
