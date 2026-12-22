"use client";

import { useEffect, useRef } from "react";
import { Ellipsis, Eye, EyeOff, Layers, LogOut, Moon, Search, Sun } from "lucide-react";
import { ExportButton } from "../export-button";
import { signOut } from "@/app/dashboard/actions";
import { olvidarUltimoVisto } from "@/lib/last-seen";
import type { CuentaFinanciera } from "@/lib/finance/types";
import { usePreferences } from "@/components/ui/preferences";

export function HeaderTools({
  anio,
  mes,
  nombreMes,
  cuentas,
  pendientes,
  onBuscar,
  onRevisar,
  onCategorias,
  onMensaje,
}: {
  anio: number;
  mes: number;
  nombreMes: string;
  cuentas?: CuentaFinanciera[];
  pendientes: number;
  onBuscar: () => void;
  onRevisar: () => void;
  onCategorias?: () => void;
  onMensaje?: (mensaje: { texto: string; tipo?: "success" | "error" | "info" }) => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const { theme, toggleTheme, privacidad, togglePrivacidad } = usePreferences();

  useEffect(() => {
    function fuera(e: PointerEvent) {
      if (e.target instanceof Node && !menu.current?.contains(e.target)) {
        menu.current?.removeAttribute("open");
      }
    }
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, []);

  return (
    <div className="header-actions">
      <button
        type="button"
        className="icon-button"
        aria-label={privacidad ? "Mostrar montos" : "Ocultar montos"}
        aria-pressed={privacidad}
        title={privacidad ? "Mostrar montos" : "Ocultar montos"}
        onClick={togglePrivacidad}
      >
        {privacidad ? <EyeOff size={19} /> : <Eye size={19} />}
      </button>

      <button
        type="button"
        className="icon-button"
        aria-label={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
        aria-pressed={theme === "dark"}
        title={theme === "dark" ? "Modo claro" : "Modo oscuro"}
        onClick={toggleTheme}
      >
        {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
      </button>

      <button
        type="button"
        className="icon-button"
        aria-label="Buscar en todo el historial"
        title="Buscar en todo el historial"
        onClick={onBuscar}
      >
        <Search size={19} />
      </button>

      {pendientes > 0 && (
        <div className="hidden sm:block">
          <button
            type="button"
            onClick={onRevisar}
            className="finance-action"
            aria-label={`Revisar ${pendientes} movimientos`}
          >
            Por revisar <span className="review-count">{pendientes}</span>
          </button>
        </div>
      )}

      <details
        ref={menu}
        className="header-tools"
        onKeyDown={e => {
          if (e.key === "Escape") {
            menu.current?.removeAttribute("open");
            menu.current?.querySelector("summary")?.focus();
          }
        }}
      >
        <summary aria-label="Más opciones" title="Más opciones" className="icon-button">
          <Ellipsis size={22} />
        </summary>
        <div className="header-tools-panel">
          <p>Tu cuenta</p>
          {pendientes > 0 && (
            <div className="sm:hidden">
              <button
                type="button"
                aria-label={`Revisar ${pendientes} movimientos`}
                onClick={() => {
                  menu.current?.removeAttribute("open");
                  onRevisar();
                }}
              >
                Revisar movimientos <span className="review-count">{pendientes}</span>
              </button>
            </div>
          )}
          {onCategorias && (
            <button
              type="button"
              onClick={() => {
                menu.current?.removeAttribute("open");
                onCategorias();
              }}
            >
              <Layers size={17} /> Gestionar categorías
            </button>
          )}
          <div className="px-1 py-1">
            <ExportButton anio={anio} mes={mes} nombreMes={nombreMes} cuentas={cuentas} onMensaje={onMensaje} />
          </div>
          <form action={signOut} onSubmit={olvidarUltimoVisto}>
            <button type="submit" aria-label="Cerrar sesión">
              <LogOut size={17} /> Cerrar sesión
            </button>
          </form>
        </div>
      </details>
    </div>
  );
}
