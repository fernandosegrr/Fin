"use client";

import { useState } from "react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import { PieChart as PieIcon, BarChart3, TrendingUp } from "lucide-react";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import { formatearMonto } from "@/lib/format";
import type { EgresoPorCategoria } from "@/lib/types";
import type { ComparativaMesAnterior, PuntoTendencia6Meses } from "@/lib/finance/trends";

interface Props {
  /** Agregado en el servidor sobre TODO el mes y ya ordenado de mayor a menor. */
  egresosPorCategoria: EgresoPorCategoria[];
  ingresosTotales: number;
  egresosTotales: number;
  tendencia6Meses?: PuntoTendencia6Meses[];
  comparativa?: ComparativaMesAnterior;
  onVerCategoria?: (id: string) => void;
}

const PALETTE = [
  "#2B7353",
  "#B8864B",
  "#4B8B8A",
  "#B8675D",
  "#758F66",
  "#746F98",
];

export function FinancialCharts({
  egresosPorCategoria,
  ingresosTotales,
  egresosTotales,
  tendencia6Meses = [],
  comparativa,
  onVerCategoria,
}: Props) {
  const tieneTendencia = tendencia6Meses.length > 0;
  const [activeTab, setActiveTab] = useState<"trend" | "pie" | "bar">(tieneTendencia ? "trend" : "pie");

  const todasCategorias = egresosPorCategoria.filter(e => e.monto > 0);
  const totalRepresentado = todasCategorias.reduce((s, e) => s + e.monto, 0);

  // En la dona, limitar a Top 5 + "Otras" para evitar ruido visual.
  const top5 = todasCategorias.slice(0, 5);
  const restoMonto = Math.round(todasCategorias.slice(5).reduce((s, e) => s + e.monto, 0) * 100) / 100;
  const pieData = [
    ...top5.map(e => ({ id: e.categoria_id, name: e.nombre, value: e.monto })),
    ...(restoMonto > 0 ? [{ id: "__otras__", name: "Otras categorías", value: restoMonto }] : []),
  ];

  const barData = [
    { name: "Ingresos", monto: ingresosTotales, fill: "#2B7353" },
    { name: "Consumo", monto: egresosTotales, fill: "#B8675D" },
  ];

  const tabActual = activeTab === "trend" && !tieneTendencia ? "pie" : activeTab;

  return (
    <section className="mt-4">
      <SpotlightCard
        spotlightColor="#C8DCCB"
        className="bg-white border border-[#DCE4DB] p-5 sm:p-7 rounded-3xl shadow-xl shadow-black/5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-500/10 border border-cyan-500/25 text-[#317D7D]">
              {tabActual === "trend" ? (
                <TrendingUp className="h-5 w-5" />
              ) : tabActual === "pie" ? (
                <PieIcon className="h-5 w-5" />
              ) : (
                <BarChart3 className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-[#1C3028]">
                {tabActual === "trend"
                  ? "Tendencia de últimos 6 meses"
                  : tabActual === "pie"
                    ? "Consumo por categoría"
                    : "Ingresos y consumo del mes"}
              </h3>
              <p className="text-xs text-[#5E7165] mt-0.5">
                {tabActual === "trend"
                  ? "Evolución mensual de ingresos, gastos y ahorro"
                  : "Compras del periodo; reembolsos y ahorro separados"}
              </p>
            </div>
          </div>

          <div className="flex rounded-xl bg-[#F7F9F5] p-1 border border-[#DCE4DB] text-xs">
            {tieneTendencia && (
              <button
                type="button"
                onClick={() => setActiveTab("trend")}
                aria-pressed={tabActual === "trend"}
                className={`px-3 py-1.5 font-bold rounded-lg transition-all ${
                  tabActual === "trend"
                    ? "bg-[#EDF5EF] text-[#286F50] shadow-sm"
                    : "text-[#5E7165] hover:text-[#1C3028]"
                }`}
              >
                Tendencia
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab("pie")}
              aria-pressed={tabActual === "pie"}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all ${
                tabActual === "pie"
                  ? "bg-[#EDF5EF] text-[#286F50] shadow-sm"
                  : "text-[#5E7165] hover:text-[#1C3028]"
              }`}
            >
              Categorías
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("bar")}
              aria-pressed={tabActual === "bar"}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all ${
                tabActual === "bar"
                  ? "bg-[#EDF5EF] text-[#286F50] shadow-sm"
                  : "text-[#5E7165] hover:text-[#1C3028]"
              }`}
            >
              Flujo
            </button>
          </div>
        </div>

        {tabActual === "trend" ? (
          <div className="space-y-4">
            {comparativa && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-3">
                  <span className="text-[#5E7165] block">Ingresos vs {comparativa.nombreMesAnterior}</span>
                  <strong className="text-sm font-bold text-[#1C3028] money-value mt-1 block">
                    {formatearMonto(comparativa.ingresosAnterior)}
                    {comparativa.deltaIngresosPct !== null && (
                      <span className={`ml-2 text-xs ${comparativa.deltaIngresosPct >= 0 ? "text-[#286F50]" : "text-[#AA524A]"}`}>
                        ({comparativa.deltaIngresosPct >= 0 ? `+${comparativa.deltaIngresosPct}%` : `${comparativa.deltaIngresosPct}%`})
                      </span>
                    )}
                  </strong>
                </div>
                <div className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-3">
                  <span className="text-[#5E7165] block">Gastos vs {comparativa.nombreMesAnterior}</span>
                  <strong className="text-sm font-bold text-[#1C3028] money-value mt-1 block">
                    {formatearMonto(comparativa.gastosAnterior)}
                    {comparativa.deltaGastosPct !== null && (
                      <span className={`ml-2 text-xs ${comparativa.deltaGastosPct <= 0 ? "text-[#286F50]" : "text-[#AA524A]"}`}>
                        ({comparativa.deltaGastosPct >= 0 ? `+${comparativa.deltaGastosPct}%` : `${comparativa.deltaGastosPct}%`})
                      </span>
                    )}
                  </strong>
                </div>
                <div className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-3">
                  <span className="text-[#5E7165] block">Rendimientos mes anterior</span>
                  <strong className="text-sm font-bold text-[#286F50] money-value mt-1 block">
                    +{formatearMonto(comparativa.rendimientoAnterior)}
                  </strong>
                </div>
              </div>
            )}

            <div className="h-64 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tendencia6Meses} margin={{ top: 10, right: 10, left: 4, bottom: 0 }}>
                  <XAxis dataKey="etiquetaCorta" stroke="#6b7d70" fontSize={12} tickLine={false} />
                  <YAxis
                    stroke="#6b7d70"
                    fontSize={12}
                    tickLine={false}
                    width={46}
                    tickFormatter={(value: number) => (value >= 1000 ? `${Math.round(value / 1000)}k` : String(value))}
                  />
                  <Tooltip
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    content={({ active, payload }: any) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as PuntoTendencia6Meses;
                      return (
                        <div className="rounded-xl border border-[#DCE4DB] bg-white p-3 shadow-lg text-xs space-y-1">
                          <p className="font-bold text-[#1C3028]">{p.nombreMes}</p>
                          <p className="text-[#286F50]">Ingresos: <strong className="money-value">{formatearMonto(p.ingresos)}</strong></p>
                          <p className="text-[#AA524A]">Gastos: <strong className="money-value">{formatearMonto(p.gastos)}</strong></p>
                          <p className="text-[#5E7165]">Ahorro neto: <strong className="money-value">{formatearMonto(p.ahorroNeto)}</strong></p>
                          {p.rendimientos > 0 && (
                            <p className="text-[#286F50]">Rendimientos: <strong className="money-value">+{formatearMonto(p.rendimientos)}</strong></p>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="ingresos" name="Ingresos" fill="#2B7353" radius={[8, 8, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="gastos" name="Gastos" fill="#B8675D" radius={[8, 8, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : tabActual === "pie" ? (
          todasCategorias.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-[#5E7165]">
              No hay egresos registrados en este periodo.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-5">
              <div className="h-60 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={64}
                      outerRadius={92}
                      paddingAngle={3}
                      stroke="none"
                      dataKey="value"
                    >
                      {pieData.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={PALETTE[index % PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      formatter={(val: any) => [formatearMonto(Number(val) || 0), "Monto"]}
                      contentStyle={{
                        backgroundColor: "#ffffff",
                        borderColor: "#dce4db",
                        borderRadius: "12px",
                        color: "#1c3028",
                        fontSize: "12px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {todasCategorias.map((entry, index) => {
                  const pct = totalRepresentado > 0 ? Math.round((entry.monto / totalRepresentado) * 100) : 0;
                  const color = index < 5 ? PALETTE[index] : PALETTE[5];
                  return (
                    <button
                      type="button"
                      onClick={() => onVerCategoria?.(entry.categoria_id)}
                      key={entry.categoria_id}
                      className="w-full text-left p-2.5 rounded-xl bg-[#F7F9F5] border border-[#DCE4DB] hover:border-[#286F50] space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                          <span className="truncate text-[#263D33] font-medium">{entry.nombre}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[#5E7165]">{pct}%</span>
                          <span className="font-semibold text-[#1C3028] tabular-nums money-value">
                            {formatearMonto(entry.monto)}
                          </span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#E8EEE7] overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )
        ) : (
          <div className="h-56 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 10, right: 10, left: 8, bottom: 0 }}>
                <XAxis dataKey="name" stroke="#6b7d70" fontSize={12} tickLine={false} />
                <YAxis
                  stroke="#6b7d70"
                  fontSize={12}
                  tickLine={false}
                  width={42}
                  tickFormatter={(value: number) => (value >= 1000 ? `${Math.round(value / 1000)}k` : String(value))}
                />
                <Tooltip
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  formatter={(val: any) => [formatearMonto(Number(val) || 0), "Monto"]}
                  contentStyle={{
                    backgroundColor: "#ffffff",
                    borderColor: "#dce4db",
                    borderRadius: "12px",
                    color: "#1c3028",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="monto" radius={[12, 12, 0, 0]} barSize={44}>
                  {barData.map((entry, index) => (
                    <Cell key={`cell-bar-${index}`} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SpotlightCard>
    </section>
  );
}
