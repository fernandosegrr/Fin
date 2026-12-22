"use client";

import { useEffect, useRef, useState } from "react";
import { formatearMonto } from "@/lib/format";

interface Props {
  value: number;
  className?: string;
}

const DURACION_MS = 450;

/** Anima el cambio de un importe. El último cuadro siempre muestra el valor exacto. */
export function AnimatedNumber({ value, className = "" }: Props) {
  const [mostrado, setMostrado] = useState(value);
  const mostradoRef = useRef(value);

  useEffect(() => {
    const desde = mostradoRef.current;
    if (desde === value) return;
    const pintar = (n: number) => { mostradoRef.current = n; setMostrado(n); };
    if (document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      pintar(value);
      return;
    }
    const inicio = performance.now();
    let cuadro = requestAnimationFrame(function avanzar(ahora: number) {
      const t = Math.min(1, Math.max(0, (ahora - inicio) / DURACION_MS));
      pintar(t === 1 ? value : desde + (value - desde) * (1 - (1 - t) ** 3));
      if (t < 1) cuadro = requestAnimationFrame(avanzar);
    });
    return () => cancelAnimationFrame(cuadro);
  }, [value]);

  return <span className={className}>{formatearMonto(mostrado)}</span>;
}
