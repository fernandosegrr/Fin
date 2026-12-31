"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, Layers, ArrowUpRight, ArrowDownRight, ArrowRightLeft, History } from "lucide-react";
import { formatearFechaCorta } from "@/lib/dates";
import { formatearMonto } from "@/lib/format";
import { GlowButton } from "@/components/react-bits/GlowButton";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import type { DashboardToast } from "@/components/dashboard/use-dashboard-data";
import type { Categoria, Cliente, TransaccionConCategoria } from "@/lib/types";
import { CategoryManagerModal, TransactionCaptureModal } from "./dashboard/diferidos";
import { useTransactions } from "./transactions/use-transactions";
import type { CuentaFinanciera } from "@/lib/finance/types";
import type { TarjetaCreditoResumen } from "@/lib/finance/credit-cards";
import { naturalezaDe, signoMovimiento } from "@/lib/finance/ledger";
import { NOMBRES_NATURALEZA } from "@/lib/finance/types";
import { ETIQUETA_RENDIMIENTO_AUTO } from "@/lib/finance/returns";

interface Props {
  initialTransacciones: TransaccionConCategoria[];
  /** Total real de movimientos del mes en la BD (puede ser mayor a `initialTransacciones.length`, que está limitado a 200). */
  totalTransacciones: number;
  categorias: Categoria[];
  clientes?: Cliente[];
  cuentas?: CuentaFinanciera[];
  tarjetas?: TarjetaCreditoResumen[];
  onTransaccionCambiada?: (mensajeToast?: DashboardToast) => void;
  onAbrirHistorial?: () => void;
}

export function TransactionsSection({
  initialTransacciones,
  totalTransacciones,
  categorias,
  clientes = [],
  cuentas = [],
  tarjetas = [],
  onTransaccionCambiada,
  onAbrirHistorial,
}: Props) {
  const {
    modalCapturaAbierto, setModalCapturaAbierto, modalCategoriasAbierto, setModalCategoriasAbierto,
    transaccionAEditar, busqueda, setBusqueda, filtroTipo, setFiltroTipo, filtroMetodo, setFiltroMetodo,
    filtroCuentaId, setFiltroCuentaId, hayFiltros, limpiarFiltros,
    errorEnvio, transacciones, transaccionesFiltradas, manejarEnvio, manejarEliminar, abrirEdicion,
  } = useTransactions({ initialTransacciones, categorias, clientes, onTransaccionCambiada });

  const [limiteVisible, setLimiteVisible] = useState(50);
  useEffect(() => setLimiteVisible(50), [busqueda, filtroTipo, filtroMetodo, filtroCuentaId]);

  const cuentasActivas = useMemo(() => cuentas.filter(c => !c.archivada), [cuentas]);
  const nombresCuentas = useMemo(() => new Map(cuentas.map(c => [c.id, c.nombre])), [cuentas]);
  const nombresTarjetas = useMemo(
    () => new Map(tarjetas.map(t => [t.id, t.last_four ? `${t.name} •••• ${t.last_four}` : t.name])),
    [tarjetas],
  );

  return (
    <>
      <section id="movimientos" className="mt-4 pb-8">
        <SpotlightCard
          className="bg-white border border-[#DCE4DB] p-5 sm:p-6 rounded-3xl shadow-xl shadow-black/5"
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#1C3028] tracking-tight">
                Movimientos del mes
              </h2>
              <p className="text-xs text-[#5E7165]">
                {hayFiltros
                  ? <>{transaccionesFiltradas.length} de {transacciones.length} movimientos · <button type="button" className="font-semibold text-[#286F50] underline" onClick={limpiarFiltros}>Quitar filtros</button></>
                  : `${transacciones.length} ${transacciones.length === 1 ? "movimiento" : "movimientos"}`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {onAbrirHistorial && (
                <GlowButton
                  variant="secondary"
                  onClick={onAbrirHistorial}
                  className="!py-1.5 !px-3 !text-xs"
                >
                  <History className="h-3.5 w-3.5" />
                  Todo el historial
                </GlowButton>
              )}
              <GlowButton
                variant="secondary"
                onClick={() => setModalCategoriasAbierto(true)}
                className="!py-1.5 !px-3 !text-xs"
              >
                <Layers className="h-3.5 w-3.5" />
                Categorías
              </GlowButton>
            </div>
          </div>

          {/* Búsqueda y filtros */}
          <div className="space-y-3 mb-5">
            <div className="relative">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#5E7165]" />
              <input
                type="text"
                aria-label="Buscar movimientos del mes"
                placeholder="Buscar por concepto, categoría o cliente..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="w-full rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] pl-10 pr-4 py-2.5 text-xs text-[#1C3028] placeholder:text-[#7A897D] focus:border-[#286F50] focus:outline-none transition-colors"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl bg-[#F7F9F5] p-1 border border-[#DCE4DB] text-xs">
                {(["todos", "egreso", "ingreso"] as const).map(tipo => (
                  <button
                    key={tipo}
                    type="button"
                    aria-pressed={filtroTipo === tipo}
                    onClick={() => setFiltroTipo(tipo)}
                    className={`min-h-10 px-3 py-1 rounded-lg font-semibold transition-all ${
                      filtroTipo === tipo
                        ? tipo === "egreso"
                          ? "bg-[#FCF0ED] text-[#AA524A] shadow-sm"
                          : tipo === "ingreso"
                            ? "bg-[#EDF5EF] text-[#286F50] shadow-sm"
                            : "bg-white text-[#1C3028] shadow-sm"
                        : "text-[#5E7165] hover:text-[#1C3028]"
                    }`}
                  >
                    {tipo === "todos" ? "Todos" : tipo === "egreso" ? "Gastos" : "Ingresos"}
                  </button>
                ))}
              </div>

              {cuentasActivas.length > 0 ? (
                <div className="flex flex-wrap rounded-xl bg-[#F7F9F5] p-1 border border-[#DCE4DB] text-xs gap-0.5">
                  <button
                    type="button"
                    aria-pressed={filtroCuentaId === ""}
                    onClick={() => setFiltroCuentaId("")}
                    className={`min-h-10 px-2.5 py-1 rounded-lg font-semibold transition-all ${
                      filtroCuentaId === "" ? "bg-white text-[#1C3028] shadow-sm" : "text-[#5E7165] hover:text-[#1C3028]"
                    }`}
                  >
                    Todas las cuentas
                  </button>
                  {cuentasActivas.map(c => (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={filtroCuentaId === c.id}
                      onClick={() => setFiltroCuentaId(c.id)}
                      className={`min-h-10 px-2.5 py-1 rounded-lg font-semibold transition-all ${
                        filtroCuentaId === c.id ? "bg-white text-[#286F50] shadow-sm" : "text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      {c.nombre}
                    </button>
                  ))}
                  {tarjetas.map(tc => (
                    <button
                      key={tc.id}
                      type="button"
                      aria-pressed={filtroCuentaId === tc.id}
                      onClick={() => setFiltroCuentaId(tc.id)}
                      className={`min-h-10 px-2.5 py-1 rounded-lg font-semibold transition-all ${
                        filtroCuentaId === tc.id ? "bg-white text-[#286F50] shadow-sm" : "text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      {tc.name}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex rounded-xl bg-[#F7F9F5] p-1 border border-[#DCE4DB] text-xs">
                  {(["todos", "tarjeta", "efectivo"] as const).map(m => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setFiltroMetodo(m)}
                      className={`min-h-10 px-3 py-1 rounded-lg font-semibold transition-all ${
                        filtroMetodo === m ? "bg-white text-[#1C3028] shadow-sm" : "text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      {m === "todos" ? "Todas" : m === "tarjeta" ? "Tarjeta" : "Efectivo"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {errorEnvio && (
            <p role="alert" className="mb-4 rounded-xl bg-[#FCF0ED] border border-rose-500/20 px-3.5 py-2.5 text-xs text-[#AA524A]">
              {errorEnvio}
            </p>
          )}

          {totalTransacciones > transacciones.length && (
            <p className="mb-4 rounded-xl bg-amber-500/10 border border-amber-500/20 px-3.5 py-2.5 text-xs text-[#A66E31]">
              Mostrando los {transacciones.length} movimientos más recientes de {totalTransacciones} este mes.
            </p>
          )}

          {/* Lista de transacciones */}
          {transaccionesFiltradas.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#5E7165]">
              <p>
                {transacciones.length === 0
                  ? "Todavía no hay movimientos registrados en este mes."
                  : "Ningún movimiento del mes coincide con tu búsqueda o tus filtros."}
              </p>
              {hayFiltros && transacciones.length > 0 && (
                <button type="button" className="finance-action mt-4" onClick={limpiarFiltros}>Quitar filtros</button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {transaccionesFiltradas.slice(0, limiteVisible).map((t) => {
                const naturaleza = naturalezaDe(t);
                const esPagoTarjeta = naturaleza === "credit_card_payment";
                const esTraspaso = naturaleza === "traspaso" || esPagoTarjeta;
                const esIngreso = !esTraspaso && signoMovimiento(t) > 0;
                const esAuto = naturaleza === "rendimiento" && (t.etiquetas ?? []).includes(ETIQUETA_RENDIMIENTO_AUTO);
                const nombreTarjeta =
                  (t.credit_card_id && nombresTarjetas.get(t.credit_card_id)) ||
                  (t.credit_card ? (t.credit_card.last_four ? `${t.credit_card.name} •••• ${t.credit_card.last_four}` : t.credit_card.name) : null);
                const nombreCuentaBase = (t.cuenta_id && nombresCuentas.get(t.cuenta_id)) || (t.metodo_pago === "efectivo" ? "Efectivo" : "Tarjeta");
                const nombreCuenta = esPagoTarjeta
                  ? `${nombreCuentaBase} → ${nombreTarjeta ?? "Tarjeta de crédito"}`
                  : nombreTarjeta ?? nombreCuentaBase;
                const etiquetasVisibles = (t.etiquetas ?? []).filter(e => e !== ETIQUETA_RENDIMIENTO_AUTO);

                return (
                  <button
                    key={t.id}
                    type="button"
                    data-movimiento
                    disabled={t.pendiente}
                    onClick={() => abrirEdicion(t)}
                    className={`group flex w-full items-center justify-between p-3 sm:p-3.5 gap-3 text-left rounded-xl bg-white border border-[#E6EBE3] hover:border-[#286F50] hover:-translate-y-[1px] hover:shadow-sm active:scale-[0.995] transition-all duration-200 ${
                      t.pendiente ? "opacity-75 cursor-wait" : "cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border transition-transform duration-200 group-hover:scale-105 ${
                          esTraspaso
                            ? "bg-indigo-500/10 border-indigo-500/25 text-[#62688B]"
                            : esIngreso
                              ? "bg-emerald-500/10 border-emerald-500/25 text-[#286F50]"
                              : "bg-rose-500/10 border-rose-500/25 text-[#AA524A]"
                        }`}
                      >
                        {esTraspaso ? (
                          <ArrowRightLeft className="h-5 w-5" />
                        ) : esIngreso ? (
                          <ArrowUpRight className="h-5 w-5" />
                        ) : (
                          <ArrowDownRight className="h-5 w-5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="truncate text-sm font-semibold text-[#263D33]">
                            {t.categoria?.nombre ?? "Sin categoría"}
                            {t.cliente?.nombre ? (
                              <span className="ml-1 font-medium text-[#5E7165]">· {t.cliente.nombre}</span>
                            ) : null}
                          </p>
                          {esAuto && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-[#EDF5EF] text-[#286F50] border border-emerald-500/25">
                              Automático
                            </span>
                          )}
                          {naturaleza !== "egreso" && naturaleza !== "ingreso" && !esAuto && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-[#F4F7F2] text-[#5E7165] border border-[#DCE4DB]">
                              {NOMBRES_NATURALEZA[naturaleza]}
                            </span>
                          )}
                          {t.installment_number && t.installments_total && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              {t.installment_number}/{t.installments_total} MSI
                            </span>
                          )}
                          {t.pendiente && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-[#EDF5EF] text-[#286F50]">
                              Guardando…
                            </span>
                          )}
                          {t.requiere_revision && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-amber-500/15 text-[#A66E31]">
                              Por revisar
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-[#5E7165] mt-1">
                          {/* El concepto va primero: en pantallas angostas es lo que no debe recortarse. */}
                          {t.descripcion ? `${t.descripcion} · ` : ""}
                          {formatearFechaCorta(t.fecha)}
                          {` · ${nombreCuenta}`}
                          {!!etiquetasVisibles.length && ` · ${etiquetasVisibles.join(", ")}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-sm sm:text-base font-bold tabular-nums money-value ${
                          esTraspaso ? "text-[#62688B]" : esIngreso ? "text-[#286F50]" : "text-[#1C3028]"
                        }`}
                      >
                        {esTraspaso ? "↔ " : esIngreso ? "+" : "−"}
                        {formatearMonto(t.monto)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {limiteVisible < transaccionesFiltradas.length && (
            <button type="button" className="finance-action w-full mt-4" onClick={() => setLimiteVisible(n => n + 50)}>
              Ver 50 movimientos más
            </button>
          )}
        </SpotlightCard>
      </section>

      {modalCapturaAbierto && <TransactionCaptureModal
        cuentas={cuentas}
        tarjetas={tarjetas}
        onGuardado={onTransaccionCambiada}
        onCategoriasCambiadas={() => onTransaccionCambiada?.()}
        categorias={categorias}
        clientes={clientes}
        abierto
        transaccionEditar={transaccionAEditar}
        onCerrar={() => setModalCapturaAbierto(false)}
        onEnviar={manejarEnvio}
        onEliminar={manejarEliminar}
      />}

      {modalCategoriasAbierto && <CategoryManagerModal
        onCambio={onTransaccionCambiada}
        categorias={categorias}
        abierto
        onCerrar={() => setModalCategoriasAbierto(false)}
      />}
    </>
  );
}
