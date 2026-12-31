"use client";

import { Banknote, CreditCard, PiggyBank, ArrowRight, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { formatearMonto } from "@/lib/format";
import { hoyISOEnMexico } from "@/lib/dates";
import { etiquetaComparacion, porcentajeConSigno, resultadoDelMes } from "@/lib/finance/month-status";
import type { BalanceMensual } from "@/lib/dashboard/balance";

/** Subir es bueno en ingresos y malo en gastos: el color sigue el efecto, no la dirección. */
function Variacion({ valor, etiqueta, subirEsBueno = false }: { valor?: number | null; etiqueta: string; subirEsBueno?: boolean }) {
  if (valor == null) return null;
  const Icono = valor > 0 ? TrendingUp : valor < 0 ? TrendingDown : Minus;
  const bueno = valor === 0 ? null : valor > 0 === subirEsBueno;
  return (
    <p className="money-delta">
      <Icono size={13} aria-hidden="true" className={bueno === null ? "" : bueno ? "text-[#286F50]" : "text-[#AA524A]"} />
      {porcentajeConSigno(valor)} {etiqueta}
    </p>
  );
}

export function FinancialOverview({
  actual,
  onVerCuentas,
  onVerTarjetas,
}: {
  actual: BalanceMensual["actual"];
  onVerCuentas?: () => void;
  onVerTarjetas?: () => void;
}) {
  const f = actual.finanzas!;
  const tc = f.tarjetasCredito;
  const deudaTarjetas = f.deudaTarjetas ?? tc?.deudaTotal ?? 0;
  const tieneTarjetas = Boolean(tc && tc.tarjetas.length > 0);
  const comp = f.comparativaMesAnterior;
  const periodo = comp ? etiquetaComparacion(comp) : "";
  const resultado = resultadoDelMes({ ingresos: actual.ingresos, balance: actual.balance, movimientos: actual.totalTransaccionesMes });
  const hoy = hoyISOEnMexico();
  const esMesEnCurso = hoy.slice(0, 7) === `${actual.anio}-${String(actual.mes).padStart(2, "0")}`;
  const futuros = esMesEnCurso ? actual.transacciones.filter(t => t.fecha > hoy).length : 0;

  return (
    <section className="finance-card money-overview" aria-label="Tu dinero">
      <div className="money-balance">
        <div className="money-heading">
          <h2>Disponible para gastar</h2>
          <span>Efectivo + cuentas principales</span>
        </div>

        <p className={`money-amount money-value ${f.disponible < 0 ? "text-[#AA524A]" : ""}`}>
          {formatearMonto(f.disponible)}
        </p>

        <dl className="money-accounts">
          <div>
            <dt><Banknote size={17} />Efectivo</dt>
            <dd className="money-value">{formatearMonto(actual.totalesEfectivo.saldo)}</dd>
          </div>
          <div>
            <dt><CreditCard size={17} />Tarjeta</dt>
            <dd className="money-value">{formatearMonto(actual.totalesTarjeta.saldo)}</dd>
          </div>
        </dl>

        <div className="money-saving-row">
          <span>
            <PiggyBank size={18} />
            Ahorro
            {f.rendimientosNetos > 0 && (
              <span className="hidden sm:inline text-xs font-medium opacity-85">
                · +<span className="money-value">{formatearMonto(f.rendimientosNetos)}</span> rendimientos
              </span>
            )}
          </span>
          <strong className="money-value">{formatearMonto(f.ahorro)}</strong>
        </div>

        {(tieneTarjetas || deudaTarjetas > 0) && (
          <button
            type="button"
            onClick={onVerTarjetas ?? onVerCuentas}
            className="mt-2.5 flex w-full items-center justify-between gap-2 rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] hover:border-[#286F50] px-3.5 py-2.5 text-left transition-colors"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-[#475C50] min-w-0">
              <CreditCard size={16} className={deudaTarjetas > 0 ? "text-[#A66E31] shrink-0" : "text-[#286F50] shrink-0"} />
              <span className="truncate">
                Deuda en tarjetas de crédito
                {tc && tc.saldoAlCorteTotal > 0 && (
                  <span className="hidden sm:inline font-normal text-[#5E7165]">
                    {" "}· al corte <span className="money-value">{formatearMonto(tc.saldoAlCorteTotal)}</span>
                  </span>
                )}
              </span>
            </span>
            <strong className={`text-sm font-bold tabular-nums money-value shrink-0 ${deudaTarjetas > 0 ? "text-[#AA524A]" : "text-[#286F50]"}`}>
              {formatearMonto(deudaTarjetas)}
            </strong>
          </button>
        )}
      </div>

      <div className="money-month">
        <dl className="money-month-totals">
          <div>
            <dt>Ingresos del mes</dt>
            <dd className="text-[#286F50] money-value">{formatearMonto(actual.ingresos)}</dd>
            <Variacion valor={comp?.deltaIngresosPct} etiqueta={periodo} subirEsBueno />
          </div>
          <div>
            <dt>Gastos del mes</dt>
            <dd className="money-value">{formatearMonto(actual.egresos)}</dd>
            <Variacion valor={comp?.deltaGastosPct} etiqueta={periodo} />
          </div>
        </dl>

        <div className={`money-result is-${resultado.tono}`}>
          <div className="money-result-heading">
            <span>{resultado.titulo}</span>
            {resultado.tono !== "neutro" && <strong className="money-value">{actual.balance > 0 ? "+" : "−"}{formatearMonto(Math.abs(actual.balance))}</strong>}
          </div>
          <p>{resultado.detalle}</p>
        </div>

        {futuros > 0 && (
          <p className="money-note">
            Incluye {futuros === 1 ? "1 movimiento" : `${futuros} movimientos`} con fecha posterior a hoy.
          </p>
        )}

        <details className="money-details">
          <summary>Ver desglose del mes</summary>
          <dl>
            <div><dt>Dinero total · con ahorro</dt><dd className="money-value">{formatearMonto(f.activos)}</dd></div>
            {(f.deuda > 0 || deudaTarjetas > 0) && (
              <>
                {deudaTarjetas > 0 && (
                  <div><dt>Deuda en tarjetas de crédito</dt><dd className="money-value">{formatearMonto(deudaTarjetas)}</dd></div>
                )}
                {f.deuda > 0 && (
                  <div><dt>Préstamos pendientes</dt><dd className="money-value">{formatearMonto(f.deuda)}</dd></div>
                )}
                <div><dt>Patrimonio neto</dt><dd className="money-value">{formatearMonto(f.patrimonio)}</dd></div>
              </>
            )}
            {(f.pagosTarjetas ?? 0) > 0 && (
              <div><dt>Pagos a tarjetas (transferencia)</dt><dd className="money-value">{formatearMonto(f.pagosTarjetas!)}</dd></div>
            )}
            {f.ingresosTrabajo > 0 && <div><dt>Trabajo</dt><dd className="money-value">{formatearMonto(f.ingresosTrabajo)}</dd></div>}
            {f.apoyos > 0 && <div><dt>Apoyos recibidos</dt><dd className="money-value">{formatearMonto(f.apoyos)}</dd></div>}
            {f.rendimientosNetos > 0 && <div><dt>Rendimientos netos</dt><dd className="money-value">{formatearMonto(f.rendimientosNetos)}</dd></div>}
            {f.aportacionesAhorro > 0 && <div><dt>Aportado al ahorro</dt><dd className="money-value">{formatearMonto(f.aportacionesAhorro)}</dd></div>}
            {f.reembolsos > 0 && (
              <>
                <div><dt>Compras antes de reembolsos</dt><dd className="money-value">{formatearMonto(f.consumo)}</dd></div>
                <div><dt>Reembolsos, ya descontados</dt><dd className="money-value">−{formatearMonto(f.reembolsos)}</dd></div>
              </>
            )}
            {f.retenciones > 0 && <div><dt>Impuestos retenidos</dt><dd className="money-value">{formatearMonto(f.retenciones)}</dd></div>}
            {f.pagosDeuda > 0 && <div><dt>Pagos de deuda</dt><dd className="money-value">{formatearMonto(f.pagosDeuda)}</dd></div>}
            {f.salidasPorIdentificar > 0 && <div><dt>Salidas por aclarar</dt><dd className="money-value">{formatearMonto(f.salidasPorIdentificar)}</dd></div>}
            {f.entradasPorIdentificar > 0 && <div><dt>Entradas por aclarar</dt><dd className="money-value">{formatearMonto(f.entradasPorIdentificar)}</dd></div>}
          </dl>
          {onVerCuentas && (
            <button type="button" onClick={onVerCuentas} className="money-link">
              Ver mis cuentas y rendimientos <ArrowRight size={16} />
            </button>
          )}
        </details>
      </div>
    </section>
  );
}
