"use client";

import { Loader2, AlertTriangle } from "lucide-react";
import { useEscapeKey } from "@/lib/use-escape-key";
import { GlowButton } from "@/components/react-bits/GlowButton";

interface ConfirmDialogProps {
  abierto: boolean;
  titulo: string;
  descripcion: string;
  confirmarTexto?: string;
  cancelarTexto?: string;
  variante?: "danger" | "primary";
  cargando?: boolean;
  onConfirmar: () => void | Promise<void>;
  onCancelar: () => void;
}

export function ConfirmDialog({
  abierto,
  titulo,
  descripcion,
  confirmarTexto = "Confirmar",
  cancelarTexto = "Cancelar",
  variante = "danger",
  cargando = false,
  onConfirmar,
  onCancelar,
}: ConfirmDialogProps) {
  useEscapeKey(abierto && !cargando, onCancelar);

  if (!abierto) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#14251D]/50 backdrop-blur-sm"
      onClick={e => {
        if (e.target === e.currentTarget && !cargando) onCancelar();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        className="w-full max-w-sm rounded-3xl border border-[#DCE4DB] bg-white p-5 sm:p-6 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          {variante === "danger" && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FCF0ED] border border-rose-500/20 text-[#AA524A]">
              <AlertTriangle className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <h3 id="confirm-dialog-title" className="text-base font-bold text-[#1C3028]">
              {titulo}
            </h3>
            <p id="confirm-dialog-desc" className="mt-1.5 text-xs leading-relaxed text-[#5E7165]">
              {descripcion}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <GlowButton type="button" variant="secondary" disabled={cargando} onClick={onCancelar}>
            {cancelarTexto}
          </GlowButton>
          <GlowButton
            type="button"
            variant={variante === "danger" ? "danger" : "primary"}
            disabled={cargando}
            onClick={() => void onConfirmar()}
          >
            {cargando && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmarTexto}
          </GlowButton>
        </div>
      </div>
    </div>
  );
}
