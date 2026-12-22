"use client";

import { memo } from "react";
import { BalanceResumen } from "@/components/balance-resumen";
import { TransactionsSection } from "@/components/transactions-section";
import { SpendingFocus } from "../finance/spending-focus";
import { QuickTemplates } from "../finance/quick-templates";
import type { ValoresInicialesMovimiento } from "../finance/transaction-form";
import { primerDiaDelMes, rangoDelMes, hoyISOEnMexico } from "@/lib/dates";
import type { RecurringExpensesProps } from "@/components/recurring/use-recurring-expenses";
import type { TabId } from "@/components/dashboard-navigation";
import type { useDashboardData } from "./use-dashboard-data";
import {
  AccountsSection, AnalyticsSummary, AsesorChat, FinancialCharts, MonthInsights, PresupuestosProgreso, RecurringExpenses, SavingsGoalCard,
} from "./diferidos";
import type { FiltrosLibro } from "@/lib/dashboard/ledger";
import { formatearMonto } from "@/lib/format";
import { calcularMargenRegistrado } from "@/lib/finance/planning";
import { proximosPagos } from "@/lib/finance/upcoming";
import { TopCategories, UpcomingPayments } from "../finance/home-cards";

export type PlanSubTab = "analisis" | "presupuestos" | "pagos";

interface Props {
  tabActiva: TabId;
  planSubTab: PlanSubTab;
  onCambiarPlanSubTab: (sub: PlanSubTab) => void;
  asesorVisitado: boolean;
  data: ReturnType<typeof useDashboardData>["datos"];
  /** El encabezado ya anuncia otro mes, pero sus datos aún no llegan. */
  mesDesfasado: boolean;
  registrarGastoRecurrente: RecurringExpensesProps["onRegistrarTransaccion"];
  onCambiarTab?: (tab: TabId) => void;
  onVerDetalle?: (filtros: FiltrosLibro) => void;
  onAbrirFormularioCon?: (valores: ValoresInicialesMovimiento) => void;
}

export const DashboardContent = memo(function DashboardContent({
  tabActiva,
  planSubTab,
  onCambiarPlanSubTab,
  asesorVisitado,
  data,
  mesDesfasado,
  registrarGastoRecurrente,
  onCambiarTab,
  onVerDetalle,
  onAbrirFormularioCon,
}: Props) {
  const { categorias, balance, presupuestos, gastosRecurrentes, clientes, meta, isPending, recargarDatos, registrarMovimiento } = data;
  const mesISO = primerDiaDelMes(balance.actual.anio, balance.actual.mes);
  const rango = rangoDelMes(balance.actual.anio, balance.actual.mes);
  const ultimoDia = new Date(`${rango.finExclusivo}T12:00:00Z`);
  ultimoDia.setUTCDate(ultimoDia.getUTCDate() - 1);
  const periodo = { desde: rango.inicio, hasta: ultimoDia.toISOString().slice(0, 10) };
  const margen = calcularMargenRegistrado(
    balance.actual.saldoTotalDisponible,
    gastosRecurrentes,
    balance.actual.recurrentesCobrados,
    balance.actual.anio,
    balance.actual.mes,
    hoyISOEnMexico(),
  );
  const pagos = proximosPagos(gastosRecurrentes, balance.actual.recurrentesCobrados, balance.actual.anio, balance.actual.mes, hoyISOEnMexico());

  // Patrón de pestañas: las flechas cambian de vista y Tab sale del grupo.
  function moverEntrePestanas(e: React.KeyboardEvent<HTMLButtonElement>) {
    const paso = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!paso) return;
    e.preventDefault();
    const pestanas = Array.from(e.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const siguiente = pestanas[(pestanas.indexOf(e.currentTarget) + paso + pestanas.length) % pestanas.length];
    siguiente.focus();
    siguiente.click();
  }

  function irAPlan(sub: PlanSubTab) {
    onCambiarPlanSubTab(sub);
    onCambiarTab?.("plan");
  }

  return (
    <div id="contenido" tabIndex={-1} aria-busy={isPending} className={`mt-1 dashboard-content${mesDesfasado ? " is-stale" : ""}`}>
      {/* Pestaña 1: INICIO */}
      {tabActiva === "inicio" && (
        <div className="space-y-4 animate-in fade-in duration-300">
          <BalanceResumen
            actual={balance.actual}
            onTransferenciaRealizada={recargarDatos}
            onVerCuentas={() => onCambiarTab?.("cuentas")}
          />

          {balance.actual.finanzas && onAbrirFormularioCon && (
            <QuickTemplates
              categorias={categorias}
              cuentas={balance.actual.finanzas.cuentas}
              transacciones={balance.actual.transacciones}
              onAbrirFormulario={onAbrirFormularioCon}
              onGuardado={recargarDatos}
              onRegistrar={registrarMovimiento}
            />
          )}

          <div className="home-grid">
            {pagos && (
              <UpcomingPayments
                pagos={pagos}
                disponible={balance.actual.saldoTotalDisponible}
                hayRecurrentes={gastosRecurrentes.length > 0}
                onVerPagos={() => irAPlan("pagos")}
              />
            )}
            <TopCategories
              categorias={balance.actual.egresosPorCategoria}
              onVerCategoria={id => onVerDetalle?.({ ...periodo, categoriaId: id })}
              onVerAnalisis={() => irAPlan("analisis")}
            />
          </div>

          {balance.actual.finanzas?.gastosDestino && (
            <SpendingFocus resumen={balance.actual.finanzas.gastosDestino} nombreMes={balance.actual.nombreMes} />
          )}

          <TransactionsSection
            key={`${balance.actual.anio}-${balance.actual.mes}`}
            initialTransacciones={balance.actual.transacciones}
            totalTransacciones={balance.actual.totalTransaccionesMes}
            categorias={categorias}
            clientes={clientes}
            cuentas={balance.actual.finanzas?.cuentas}
            onTransaccionCambiada={recargarDatos}
            onAbrirHistorial={() => onVerDetalle?.({})}
          />
        </div>
      )}

      {/* Pestaña 2: CUENTAS Y RENDIMIENTOS */}
      {tabActiva === "cuentas" && balance.actual.finanzas && (
        <AccountsSection
          finanzas={balance.actual.finanzas}
          transferencias={balance.actual.transferencias}
          onCambio={recargarDatos}
        >
          <SavingsGoalCard
            meta={meta}
            saldoActual={balance.actual.finanzas.ahorro}
            cuentas={balance.actual.finanzas.cuentas}
            onCambio={recargarDatos}
          />
        </AccountsSection>
      )}

      {/* Pestaña 3: PLAN Y ANÁLISIS (Análisis + Presupuestos + Pagos fijos) */}
      {tabActiva === "plan" && (
        <div className="space-y-4 animate-in fade-in duration-300">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="segmented-control w-full sm:w-auto" role="tablist" aria-label="Vistas de plan y análisis">
              {([
                ["analisis", "Análisis"],
                ["presupuestos", "Presupuestos"],
                ["pagos", "Pagos fijos"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={planSubTab === id}
                  tabIndex={planSubTab === id ? 0 : -1}
                  onClick={() => onCambiarPlanSubTab(id)}
                  onKeyDown={moverEntrePestanas}
                  className="flex-1 sm:flex-initial"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {planSubTab === "analisis" && (
            <div className="space-y-4">
              <MonthInsights actual={balance.actual} />
              <FinancialCharts
                egresosPorCategoria={balance.actual.egresosPorCategoria}
                ingresosTotales={balance.actual.ingresos}
                egresosTotales={balance.actual.egresos}
                tendencia6Meses={balance.actual.finanzas?.tendencia6Meses}
                comparativa={balance.actual.finanzas?.comparativaMesAnterior}
                onVerCategoria={id => onVerDetalle?.({ ...periodo, categoriaId: id })}
              />
              <AnalyticsSummary
                egresosFijos={balance.actual.egresosFijos}
                egresosVariables={balance.actual.egresosVariables}
                egresosPorCategoria={balance.actual.egresosPorCategoria}
                totalEgresos={balance.actual.egresos}
                ingresosPorCliente={balance.actual.ingresosPorCliente}
                anio={balance.actual.anio}
                mes={balance.actual.mes}
                onVerCategoria={id => onVerDetalle?.({ ...periodo, categoriaId: id })}
                onVerCliente={nombre => onVerDetalle?.({ ...periodo, busqueda: nombre, tipo: "ingreso" })}
              />
              {balance.actual.finanzas && (
                <section className="finance-card p-5">
                  <p className="eyebrow">DESDE QUE EMPEZASTE A REGISTRAR</p>
                  <h3 className="text-3xl font-bold mt-2 money-value">
                    {formatearMonto(balance.actual.finanzas.historicoIngresos.total)}
                  </h3>
                  <p className="text-xs text-[#5E7165] mt-2">
                    Ingresos históricos hasta el cierre del periodo: trabajo{" "}
                    <span className="money-value">{formatearMonto(balance.actual.finanzas.historicoIngresos.trabajo)}</span>, apoyos{" "}
                    <span className="money-value">{formatearMonto(balance.actual.finanzas.historicoIngresos.apoyos)}</span> y rendimientos{" "}
                    <span className="money-value">{formatearMonto(balance.actual.finanzas.historicoIngresos.rendimientos)}</span>.
                    Préstamos, reembolsos y ajustes se muestran aparte.
                  </p>
                  <button
                    type="button"
                    className="finance-action mt-3"
                    onClick={() => onVerDetalle?.({ tipo: "ingreso", hasta: periodo.hasta })}
                  >
                    Ver movimientos de ingresos
                  </button>
                </section>
              )}
            </div>
          )}

          {planSubTab === "presupuestos" && (
            <div className="space-y-4">
              <PresupuestosProgreso items={presupuestos} mesISO={mesISO} onPresupuestosGuardados={recargarDatos} />
              {margen && balance.actual.finanzas && (
                <section className="finance-card planning-card" aria-label="Plan para el resto del mes">
                  <h2>Tu margen para esta semana</h2>
                  <p className="planning-amount money-value">{formatearMonto(margen.ritmo7Dias)}</p>
                  <p>
                    Orientación para {Math.min(7, margen.diasRestantes)} días, reservando{" "}
                    <span className="money-value">{formatearMonto(margen.comprometido)}</span> para tus pagos pendientes.
                  </p>
                  <button type="button" className="finance-action mt-4" onClick={() => onCambiarPlanSubTab("pagos")}>
                    Ver pagos pendientes
                  </button>
                </section>
              )}
            </div>
          )}

          {planSubTab === "pagos" && (
            <RecurringExpenses
              categorias={categorias}
              cuentas={balance.actual.finanzas?.cuentas}
              initialGastosRecurrentes={gastosRecurrentes}
              recurrentesCobrados={balance.actual.recurrentesCobrados}
              anio={balance.actual.anio}
              mes={balance.actual.mes}
              onRegistrarTransaccion={registrarGastoRecurrente}
              onListaCambiada={recargarDatos}
            />
          )}
        </div>
      )}

      {/* Pestaña 4: ASESOR */}
      {asesorVisitado && (
        <div className={tabActiva === "asesor" ? "advisor-host" : "hidden"}>
          <AsesorChat
            activo={tabActiva === "asesor"}
            anio={balance.actual.anio}
            mes={balance.actual.mes}
            onDatosCambiados={recargarDatos}
          />
        </div>
      )}
    </div>
  );
});
