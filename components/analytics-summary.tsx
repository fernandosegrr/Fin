"use client";

import { Calendar, PieChart, Receipt, Activity, Users } from "lucide-react";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import { formatearMonto } from "@/lib/format";
import { diasTranscurridosEnMes } from "@/lib/dates";
import type { EgresoPorCategoria, IngresoPorCliente } from "@/lib/types";

interface Props {
  /** Ya agregados en el servidor sobre TODO el mes (no sobre la lista recortada a 200 filas). */
  egresosFijos: number;
  egresosVariables: number;
  egresosPorCategoria: EgresoPorCategoria[];
  totalEgresos: number;
  ingresosPorCliente?: IngresoPorCliente[];
  anio: number;
  mes: number;
  onVerCategoria?: (id: string) => void;
  onVerCliente?: (nombre: string) => void;
}

export function AnalyticsSummary({
  egresosFijos,
  egresosVariables,
  egresosPorCategoria,
  totalEgresos,
  ingresosPorCliente = [],
  anio,
  mes,
  onVerCategoria,
  onVerCliente,
}: Props) {
  // Promedio diario: días transcurridos DEL MES QUE SE ESTÁ VIENDO, no de hoy
  // (si no, ver enero muestra el gasto total de enero dividido entre el día
  // de hoy en agosto).
  const diasTranscurridos = diasTranscurridosEnMes(anio, mes);
  const promedioDiario = totalEgresos > 0 ? Math.round(totalEgresos / Math.max(1, diasTranscurridos) * 100) / 100 : 0;

  // `egresosPorCategoria` ya llega ordenado de mayor a menor desde el servidor.
  const topCategoria = egresosPorCategoria[0] ?? { nombre: "Sin egresos", monto: 0 };

  // Se reparten entre sí (compras clasificadas) para que siempre sumen 100%.
  const clasificado = egresosFijos + egresosVariables;
  const porcentajeFijo = clasificado > 0 ? Math.round((egresosFijos / clasificado) * 100) : 0;
  const porcentajeVariable = clasificado > 0 ? 100 - porcentajeFijo : 0;

  return (
    <section className="mt-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#5E7165] flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-[#286F50]" />
          Métricas Financieras
        </h3>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {/* Promedio Diario */}
        <SpotlightCard className="p-3 sm:p-4 bg-white border-[#DCE4DB] rounded-2xl">
          <div className="flex items-center gap-1.5 text-[#5E7165] text-[11px] font-semibold">
            <Calendar className="h-3.5 w-3.5 text-[#317D7D] shrink-0" />
            <span className="truncate">Promedio Diario</span>
          </div>
          <p className="mt-1.5 text-base sm:text-lg font-bold text-[#1C3028] tabular-nums money-value">
            {formatearMonto(promedioDiario)}
          </p>
          <p className="mt-0.5 text-xs text-[#5E7165] truncate">en {diasTranscurridos} {diasTranscurridos === 1 ? "día" : "días"}</p>
        </SpotlightCard>

        {/* Categoria Top */}
        <SpotlightCard className="p-3 sm:p-4 bg-white border-[#DCE4DB] rounded-2xl">
          <div className="flex items-center gap-1.5 text-[#5E7165] text-[11px] font-semibold">
            <Receipt className="h-3.5 w-3.5 text-[#62688B] shrink-0" />
            <span className="truncate">Mayor Gasto</span>
          </div>
          <p className="mt-1.5 text-xs sm:text-sm font-bold text-[#1C3028] truncate" title={topCategoria.nombre}>
            {topCategoria.nombre}
          </p>
          <p className="mt-0.5 text-xs text-[#62688B] font-bold tabular-nums money-value">
            {formatearMonto(topCategoria.monto)}
          </p>
          {topCategoria.categoria_id && onVerCategoria && <button className="text-[11px] underline text-[#286F50] mt-1" onClick={() => onVerCategoria(topCategoria.categoria_id)}>Ver movimientos</button>}
        </SpotlightCard>

        {/* Fijo vs Variable */}
        <SpotlightCard className="p-3 sm:p-4 bg-white border-[#DCE4DB] rounded-2xl col-span-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#5E7165] mb-1.5">
            <span className="flex items-center gap-1.5">
              <PieChart className="h-3.5 w-3.5 text-[#A66E31] shrink-0" />
              Gastos Fijos vs Variables
            </span>
            <span className="text-xs font-bold text-[#263D33]">
              {porcentajeFijo}% Fijo / {porcentajeVariable}% Var.
            </span>
          </div>

          {/* Progress bar dual */}
          <div className="h-2 w-full bg-[#E8EEE7] rounded-full overflow-hidden flex mt-2">
            <div
              className="h-full bg-[#286F50] transition-all duration-500"
              style={{ width: `${porcentajeFijo}%` }}
            />
            <div
              className="h-full bg-[#D3A266] transition-all duration-500"
              style={{ width: `${porcentajeVariable}%` }}
            />
          </div>

          <div className="mt-2 flex items-center justify-between text-xs text-[#5E7165]">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#286F50] shrink-0" /> Fijo: <span className="money-value">{formatearMonto(egresosFijos)}</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#D3A266] shrink-0" /> Var: <span className="money-value">{formatearMonto(egresosVariables)}</span>
            </span>
          </div>
        </SpotlightCard>
      </div>

      {ingresosPorCliente.length > 0 && (
        <SpotlightCard className="mt-2.5 p-3 sm:p-4 bg-white border-[#DCE4DB] rounded-2xl">
          <div className="flex items-center gap-1.5 text-[#5E7165] text-[11px] font-semibold mb-2">
            <Users className="h-3.5 w-3.5 text-[#286F50] shrink-0" />
            Ingresos por cliente / proyecto
          </div>
          <div className="space-y-1.5">
            {ingresosPorCliente.map((c) => (
              <div key={c.cliente_id ?? "sin"} className="flex items-center justify-between text-xs">
                <button type="button" onClick={() => onVerCliente?.(c.nombre)} className="truncate text-[#475C50] text-left hover:underline">{c.nombre}</button>
                <span className="font-semibold tabular-nums text-[#286F50] shrink-0 pl-2 money-value">{formatearMonto(c.monto)}</span>
              </div>
            ))}
          </div>
        </SpotlightCard>
      )}
    </section>
  );
}
