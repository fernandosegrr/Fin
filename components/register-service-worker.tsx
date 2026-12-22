"use client";

import { useEffect } from "react";

/** Registra el SW de iconos. Falla en silencio si el navegador no lo soporta (Safari viejo, http local). */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const registrar = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Sin SW la app sigue funcionando; no merece un toast.
      });
    };
    // Descarga iconos al instalarse: que no compita con la primera carga.
    if (document.readyState === "complete") { registrar(); return; }
    window.addEventListener("load", registrar, { once: true });
    return () => window.removeEventListener("load", registrar);
  }, []);
  return null;
}
