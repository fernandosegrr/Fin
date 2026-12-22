"use client";

import { LayoutDashboard, PieChart, Sparkles, ChevronRight, Wallet, Plus } from "lucide-react";
import { BrandLogo } from "./brand-logo";

export type TabId = "inicio" | "cuentas" | "plan" | "asesor";

export interface NavigationSection {
  id: TabId;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof LayoutDashboard;
}

export const sections: readonly NavigationSection[] = [
  {
    id: "inicio",
    label: "Inicio",
    shortLabel: "Inicio",
    description: "Tu dinero, tus gastos y movimientos del mes.",
    icon: LayoutDashboard,
  },
  {
    id: "cuentas",
    label: "Cuentas",
    shortLabel: "Cuentas",
    description: "Saldos, rendimientos automáticos, traspasos y meta.",
    icon: Wallet,
  },
  {
    id: "plan",
    label: "Plan y análisis",
    shortLabel: "Plan",
    description: "Tendencias, presupuestos y pagos fijos.",
    icon: PieChart,
  },
  {
    id: "asesor",
    label: "Asesor",
    shortLabel: "Asesor",
    description: "Consultas y registro rápido con tus datos reales.",
    icon: Sparkles,
  },
] as const;

export function DashboardNavigation({
  active,
  onChange,
  onNuevo,
}: {
  active: TabId;
  onChange: (tab: TabId) => void;
  onNuevo?: () => void;
}) {
  return (
    <aside className="desktop-sidebar select-none">
      {/* Brand Logo oficial */}
      <div className="px-2 pt-1 pb-5 border-b border-[#DCE4DB]">
        <BrandLogo variant="full" withLink />
      </div>

      {onNuevo && (
        <div className="mt-5">
          <button
            type="button"
            onClick={onNuevo}
            aria-keyshortcuts="N"
            title="Nuevo movimiento (tecla N)"
            className="finance-action-primary w-full justify-center shadow-sm"
          >
            <Plus size={17} />
            Nuevo movimiento
          </button>
        </div>
      )}

      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#7A897D] mt-6 mb-3 px-3">
        Tu espacio
      </p>

      {/* Lista de navegación principal */}
      <nav aria-label="Navegación principal" className="space-y-1.5 flex-1">
        {sections.map(({ id, label, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? "page" : undefined}
              onClick={() => onChange(id)}
              className={`group relative flex w-full items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium transition-colors duration-200 ${
                isActive
                  ? "bg-[#E7F1E8] text-[#245C42] border border-[#D0E1D1]"
                  : "text-[#5E7165] hover:text-[#263D33] hover:bg-[#F4F7F2] border border-transparent"
              }`}
            >
              {isActive && <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-[#245C42]" />}

              <div
                className={`p-1.5 rounded-lg transition-colors ${
                  isActive
                    ? "bg-white text-[#245C42]"
                    : "text-[#5E7165] group-hover:text-[#263D33] group-hover:bg-[#E8EEE7]"
                }`}
              >
                <Icon size={17} />
              </div>

              <span>{label}</span>

              {isActive ? (
                <span className="ml-auto flex h-1.5 w-1.5 rounded-full bg-[#245C42]" />
              ) : (
                <ChevronRight
                  size={14}
                  className="ml-auto opacity-0 -translate-x-1 group-hover:opacity-40 group-hover:translate-x-0 transition-all text-[#5E7165]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Tarjeta inferior de estado */}
      <div className="mt-auto pt-4">
        <div className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-[#245C42]" />
            <span className="text-[11px] font-bold text-[#263D33]">Tus finanzas</span>
          </div>
          <p className="mt-1 text-[11px] text-[#5E7165] leading-relaxed">
            Rendimientos, gastos y metas en un mismo lugar.
          </p>
        </div>
      </div>
    </aside>
  );
}
