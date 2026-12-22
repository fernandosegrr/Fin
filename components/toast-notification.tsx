"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export interface AccionToast {
  etiqueta: string;
  ejecutar: () => void;
}

export interface ToastMessage {
  id: string;
  texto: string;
  tipo?: "success" | "error" | "info";
  accion?: AccionToast;
}

interface Props {
  toast: ToastMessage | null;
  onCerrar: () => void;
}

/** Los errores y lo que se puede deshacer necesitan más tiempo que una simple confirmación. */
function duracion(toast: ToastMessage): number {
  return toast.accion || toast.tipo === "error" ? 8000 : 3500;
}

export function ToastNotification({ toast, onCerrar }: Props) {
  const [enPausa, setEnPausa] = useState(false);

  useEffect(() => setEnPausa(false), [toast?.id]);

  useEffect(() => {
    if (!toast || enPausa) return;
    const timer = setTimeout(onCerrar, duracion(toast));
    return () => clearTimeout(timer);
  }, [toast, onCerrar, enPausa]);

  const esExito = toast?.tipo === "success" || !toast?.tipo;
  const esError = toast?.tipo === "error";

  // La región existe siempre: los lectores de pantalla solo anuncian lo que cambia dentro de ella.
  return (
    <div role={esError ? "alert" : "status"} aria-live={esError ? "assertive" : "polite"} className="toast-region">
      {toast && (
        <div
          key={toast.id}
          onMouseEnter={() => setEnPausa(true)}
          onMouseLeave={() => setEnPausa(false)}
          onFocus={() => setEnPausa(true)}
          onBlur={() => setEnPausa(false)}
          className="toast-card animate-in fade-in slide-in-from-top-4 duration-300"
          style={{ borderLeftColor: esExito ? "var(--accent)" : esError ? "var(--danger)" : "var(--ink-soft)" }}
        >
          {esExito ? (
            <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-[#286F50] shrink-0" />
          ) : esError ? (
            <AlertCircle aria-hidden="true" className="h-5 w-5 text-[#AA524A] shrink-0" />
          ) : (
            <Info aria-hidden="true" className="h-5 w-5 text-[#475C50] shrink-0" />
          )}

          <span className="toast-text">{toast.texto}</span>

          {toast.accion && (
            <button type="button" className="toast-action" onClick={() => { onCerrar(); toast.accion!.ejecutar(); }}>
              {toast.accion.etiqueta}
            </button>
          )}

          <button type="button" onClick={onCerrar} aria-label="Cerrar notificación" className="icon-button shrink-0">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
