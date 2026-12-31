"use client";

import { memo, type CSSProperties } from "react";
import { AlertTriangle, CreditCard } from "lucide-react";
import { BalanceResumen } from "@/components/balance-resumen";
import { TransactionsSection } from "@/components/transactions-section";
import { SpendingFocus } from "../finance/spending-focus";
import { QuickTemplates } from "../finance/quick-templates";
import type { ValoresInicialesMovimiento } from "../finance/transaction-form";
import { formatearFechaCorta, primerDiaDelMes, rangoDelMes, hoyISOEnMexico } from "@/lib/dates";
import type { RecurringExpensesProps } from "@/components/recurring/use-recurring-expenses";
import type { TabId } from "@/components/dashboard-navigation";
import type { useDashboardData } from "./use-dashboard-data";
import {
  AccountsSection, AnalyticsSummary, AsesorChat, CreditCardsSection, FinancialCharts, MonthInsights, PresupuestosProgreso, RecurringExpenses, SavingsGoalCard,
} from "./diferidos";
import type { FiltrosLibro } from "@/lib/dashboard/ledger";
import { formatearMonto } from "@/lib/format";
import { calcularMargenRegistrado } from "@/lib/finance/planning";
import { proximosPagos } from "@/lib/finance/upcoming";
import { TopCategories, UpcomingPayments } from "../finance/home-cards";

export type PlanSubTab = "analisis" | "presupuestos" | "pagos";
export type CuentasSubTab = "cuentas" | "tarjetas";

interface Props {
  tabActiva: TabId;
  cuentasSubTab: CuentasSubTab;
  onCambiarCuentasSubTab: (sub: CuentasSubTab) => void;
  tarjetaPagarId?: string | null;
  onAbrirPagoTarjeta?: (cardId?: string) => void;
  onLimpiarTarjetaPagar?: () => void;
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
  cuentasSubTab,
  onCambiarCuentasSubTab,
  tarjetaPagarId,
  onAbrirPagoTarjeta,
  onLimpiarTarjetaPagar,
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

  const alertasTarjetas = balance.actual.finanzas?.tarjetasCredito?.alertasPago ?? [];
  const tarjetasResumen = balance.actual.finanzas?.tarjetasCredito;

  function irACuentas(sub: CuentasSubTab) {
    onCambiarCuentasSubTab(sub);
    onCambiarTab?.("cuentas");
  }

  return (
    <div id="contenido" tabIndex={-1} aria-busy={isPending} className={`mt-1 dashboard-content${mesDesfasado ? " is-stale" : ""}`}>
      {/* Pestaña 1: INICIO */}
      {tabActiva === "inicio" && (
        <div className="space-y-4">
          {/* Recordatorio de pago próximo de tarjeta de crédito (<= 5 días o vencido) */}
          {alertasTarjetas.length > 0 && (
            <section
              aria-label="Recordatorio de pago de tarjeta de crédito"
              className="space-y-2 home-stagger"
              style={{ "--stagger": 0 } as CSSProperties}
            >
              {alertasTarjetas.map(card => (
                <div
                  key={card.id}
                  className={`home-alert-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                    card.pagoVencido
                      ? "bg-[#FCF0ED] border-rose-500/30 text-[#7F2D27]"
                      : "bg-amber-50 border-amber-500/30 text-[#6E4919]"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`home-alert-icon mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        card.pagoVencido ? "bg-rose-500/15 text-[#AA524A]" : "bg-amber-500/15 text-[#A66E31]"
                      }`}
                    >
                      <AlertTriangle size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold">
                        {card.pagoVencido
                          ? `Pago vencido en ${card.name}`
                          : card.diasParaPago === 0
                            ? `Hoy es la fecha límite de ${card.name}`
                            : card.diasParaPago === 1
                              ? `Mañana vence el pago de ${card.name}`
                              : `Faltan ${card.diasParaPago} días para pagar ${card.name}`}
                      </p>
                      <p className="text-xs mt-0.5 opacity-90">
                        Pago para no generar intereses:{" "}
                        <strong className="money-value">{formatearMonto(card.saldoAlCorte)}</strong> · Límite{" "}
                        <strong>{formatearFechaCorta(card.fechaLimitePago)}</strong>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => (onAbrirPagoTarjeta ? onAbrirPagoTarjeta(card.id) : irACuentas("tarjetas"))}
                    className="finance-action-primary !py-2 shrink-0"
                  >
                    <CreditCard size={14} /> Pagar tarjeta
                  </button>
                </div>
              ))}
            </section>
          )}

          <div className="home-stagger" style={{ "--stagger": alertasTarjetas.length > 0 ? 1 : 0 } as CSSProperties}>
            <BalanceResumen
              actual={balance.actual}
              onTransferenciaRealizada={recargarDatos}
              onVerCuentas={() => irACuentas("cuentas")}
              onVerTarjetas={() => irACuentas("tarjetas")}
            />
          </div>

          {balance.actual.finanzas && onAbrirFormularioCon && (
            <div className="home-stagger" style={{ "--stagger": alertasTarjetas.length > 0 ? 2 : 1 } as CSSProperties}>
              <QuickTemplates
                categorias={categorias}
                cuentas={balance.actual.finanzas.cuentas}
                transacciones={balance.actual.transacciones}
                onAbrirFormulario={onAbrirFormularioCon}
                onGuardado={recargarDatos}
                onRegistrar={registrarMovimiento}
              />
            </div>
          )}

          <div className="home-grid home-stagger" style={{ "--stagger": alertasTarjetas.length > 0 ? 3 : 2 } as CSSProperties}>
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
            <div className="home-stagger" style={{ "--stagger": alertasTarjetas.length > 0 ? 4 : 3 } as CSSProperties}>
              <SpendingFocus resumen={balance.actual.finanzas.gastosDestino} nombreMes={balance.actual.nombreMes} />
            </div>
          )}

          <div className="home-stagger" style={{ "--stagger": alertasTarjetas.length > 0 ? 5 : 4 } as CSSProperties}>
            <TransactionsSection
              key={`${balance.actual.anio}-${balance.actual.mes}`}
              initialTransacciones={balance.actual.transacciones}
              totalTransacciones={balance.actual.totalTransaccionesMes}
              categorias={categorias}
              clientes={clientes}
              cuentas={balance.actual.finanzas?.cuentas}
              tarjetas={tarjetasResumen?.tarjetas}
              onTransaccionCambiada={recargarDatos}
              onAbrirHistorial={() => onVerDetalle?.({})}
            />
          </div>
        </div>
      )}

      {/* Pestaña 2: CUENTAS, RENDIMIENTOS Y TARJETAS DE CRÉDITO */}
      {tabActiva === "cuentas" && balance.actual.finanzas && (
        <div className="space-y-4 animate-in fade-in duration-300">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="segmented-control w-full sm:w-auto" role="tablist" aria-label="Vistas de cuentas y tarjetas">
              {([
                ["cuentas", "Cuentas y ahorro"],
                [
                  "tarjetas",
                  tarjetasResumen && tarjetasResumen.tarjetas.length > 0
                    ? `Tarjetas de crédito (${tarjetasResumen.tarjetas.length})`
                    : "Tarjetas de crédito",
                ],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={cuentasSubTab === id}
                  tabIndex={cuentasSubTab === id ? 0 : -1}
                  onClick={() => onCambiarCuentasSubTab(id)}
                  onKeyDown={moverEntrePestanas}
                  className="flex-1 sm:flex-initial"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {cuentasSubTab === "cuentas" ? (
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
          ) : (
            <CreditCardsSection
              resumen={
                tarjetasResumen ?? {
                  tarjetas: [],
                  tarjetasArchivadas: [],
                  deudaTotal: 0,
                  saldoAlCorteTotal: 0,
                  limiteTotal: 0,
                  disponibleTotal: 0,
                  alertasPago: [],
                }
              }
              cuentas={balance.actual.finanzas.cuentas}
              tarjetaInicialPagarId={tarjetaPagarId}
              onLimpiarTarjetaInicial={onLimpiarTarjetaPagar}
              onCambio={recargarDatos}
            />
          )}
        </div>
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
              tarjetas={tarjetasResumen?.tarjetas}
              initialGastosRecurrentes={gastosRecurrentes}
              recurrentesCobrados={balance.actual.recurrentesCobrados}
              recurrentesAdelantados={balance.actual.recurrentesAdelantados}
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
