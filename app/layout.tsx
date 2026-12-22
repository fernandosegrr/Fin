import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Outfit } from "next/font/google";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import { PreferencesProvider } from "@/components/ui/preferences-context";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "NexFin Pro - Control Financiero Inteligente",
  description: "Plataforma inteligente de finanzas personales y gestión de ingresos/egresos",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "NexFin Pro",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Sin userScalable:false ni maximumScale:1: bloquear el pinch-to-zoom
  // rompe WCAG 1.4.4 (Resize Text) y afecta a quien necesita agrandar texto.
  maximumScale: 5,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#f4f6f0",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={outfit.variable} suppressHydrationWarning>
      <head>
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var d=document.documentElement;var t=localStorage.getItem("finanzas:theme");if(t==="dark"){d.classList.add("dark");d.style.colorScheme="dark";}if(localStorage.getItem("finanzas:privacidad")==="1"){d.classList.add("privacy-mode");}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="bg-[#f4f6f0] text-[#1c3028] antialiased selection:bg-[#b9d8c0] font-sans">
        <RegisterServiceWorker />
        <PreferencesProvider>
          <div className="min-h-dvh w-full">{children}</div>
        </PreferencesProvider>
      </body>
    </html>
  );
}
