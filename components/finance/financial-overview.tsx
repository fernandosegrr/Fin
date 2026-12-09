"use client";

import { Banknote, CreditCard, PiggyBank, ArrowRight, TrendingUp, TrendingDown } from "lucide-react";
import { formatearMonto } from "@/lib/format";
import type { BalanceMensual } from "@/lib/dashboard/balance";

export function FinancialOverview({ actual, onVerCuentas }: { actual: BalanceMensual["actual"]; onVerCuentas?: () => void }) {
  const f = actual.finanzas!;
  const comp = f.comparativaMesAnterior;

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
      </div>

      <div className="money-month">
        <dl className="money-month-totals">
          <div>
            <dt>Ingresos del mes</dt>
            <dd className="text-[#286F50] money-value">{formatearMonto(actual.ingresos)}</dd>
            {comp && comp.deltaIngresosPct !== null && (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#5E7165]">
                {comp.deltaIngresosPct >= 0 ? <TrendingUp size={12} className="text-[#286F50]" /> : <TrendingDown size={12} className="text-[#AA524A]" />}
                {comp.deltaIngresosPct >= 0 ? `+${comp.deltaIngresosPct}%` : `${comp.deltaIngresosPct}%`} vs mes ant.
              </p>
            )}
          </div>
          <div>
            <dt>Gastos del mes</dt>
            <dd className="money-value">{formatearMonto(f.consumo)}</dd>
            {comp && comp.deltaGastosPct !== null && (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#5E7165]">
                {comp.deltaGastosPct <= 0 ? <TrendingDown size={12} className="text-[#286F50]" /> : <TrendingUp size={12} className="text-[#AA524A]" />}
                {comp.deltaGastosPct >= 0 ? `+${comp.deltaGastosPct}%` : `${comp.deltaGastosPct}%`} vs mes ant.
              </p>
            )}
          </div>
        </dl>

        <details className="money-details">
          <summary>Ver desglose del mes</summary>
          <dl>
            <div><dt>Dinero total · con ahorro</dt><dd className="money-value">{formatearMonto(f.activos)}</dd></div>
            {f.deuda > 0 && (
              <>
                <div><dt>Deuda pendiente</dt><dd className="money-value">{formatearMonto(f.deuda)}</dd></div>
                <div><dt>Patrimonio neto</dt><dd className="money-value">{formatearMonto(f.patrimonio)}</dd></div>
              </>
            )}
            {f.ingresosTrabajo > 0 && <div><dt>Trabajo</dt><dd className="money-value">{formatearMonto(f.ingresosTrabajo)}</dd></div>}
            {f.apoyos > 0 && <div><dt>Apoyos recibidos</dt><dd className="money-value">{formatearMonto(f.apoyos)}</dd></div>}
            {f.rendimientosNetos > 0 && <div><dt>Rendimientos netos</dt><dd className="money-value">{formatearMonto(f.rendimientosNetos)}</dd></div>}
            {f.aportacionesAhorro > 0 && <div><dt>Aportado al ahorro</dt><dd className="money-value">{formatearMonto(f.aportacionesAhorro)}</dd></div>}
            {f.reembolsos > 0 && <div><dt>Reembolsos</dt><dd className="money-value">{formatearMonto(f.reembolsos)}</dd></div>}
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
