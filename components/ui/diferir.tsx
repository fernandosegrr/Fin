"use client";

import { useEffect, useState, type ComponentType } from "react";

/** Ejecuta `tarea` cuando el navegador no tenga trabajo pendiente. Safari aún no ofrece `requestIdleCallback`. */
export function enReposo(tarea: () => void): void {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(tarea, { timeout: 4000 });
  else setTimeout(tarea, 400);
}

interface Opciones {
  /** Texto mientras se descarga. Sin él no se muestra nada (diálogos). */
  cargando?: string;
}

/**
 * Componente cuyo código se descarga aparte. A diferencia de `next/dynamic`, si
 * ya se descargó aparece en el mismo instante: Suspense retiene unos 300 ms
 * cualquier contenido que sustituya a un estado de carga. Y si la descarga
 * falla, el aviso queda en su sitio en vez de tumbar toda la pantalla.
 */
export function diferir<P extends object>(descargar: () => Promise<ComponentType<P>>, { cargando }: Opciones = {}) {
  let listo: ComponentType<P> | null = null;
  const precargar = () => descargar().then(componente => { listo = componente; });

  function Diferido(props: P) {
    const [Componente, setComponente] = useState<ComponentType<P> | null>(() => listo);
    const [fallo, setFallo] = useState(false);
    const [intento, setIntento] = useState(0);

    useEffect(() => {
      if (Componente) return;
      let vigente = true;
      precargar().then(
        () => { if (vigente) setComponente(() => listo); },
        error => {
          console.error("No se pudo descargar una parte de la app:", error);
          if (vigente) setFallo(true);
        },
      );
      return () => { vigente = false; };
    }, [Componente, intento]);

    if (Componente) return <Componente {...props} />;
    if (fallo) {
      return (
        <div role="alert" className={`carga-fallida${cargando ? "" : " carga-fallida--flotante"}`}>
          <p>No se pudo abrir esta parte. Revisa tu conexión.</p>
          <button type="button" className="finance-action" onClick={() => { setFallo(false); setIntento(n => n + 1); }}>Reintentar</button>
        </div>
      );
    }
    return cargando ? <p role="status" className="p-6 text-sm text-[#5E7165]">{cargando}</p> : null;
  }

  return Object.assign(Diferido, { precargar });
}
