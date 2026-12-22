"use client";

import { useEffect } from "react";
import { enReposo } from "@/components/ui/diferir";
import { guardarUltimoVisto, guionOlvidar, olvidarUltimoVisto } from "@/lib/last-seen";

/** Actualiza la copia cuando el inicio lleva un momento quieto. `datos` cambia cada vez que cambia lo que se ve. */
export function useGuardarUltimoVisto(datos: unknown, mes: string, listo: boolean): void {
  useEffect(() => {
    if (!listo) return;
    let vigente = true;
    const espera = setTimeout(() => enReposo(() => { if (vigente) guardarUltimoVisto(mes); }), 1500);
    return () => { vigente = false; clearTimeout(espera); };
  }, [datos, mes, listo]);
}

/** En la pantalla de acceso ya no hay sesión: lo que vio la persona anterior no debe quedar para la siguiente. */
export function OlvidarUltimoVisto() {
  useEffect(olvidarUltimoVisto, []);
  return <div hidden suppressHydrationWarning dangerouslySetInnerHTML={{ __html: guionOlvidar }} />;
}
