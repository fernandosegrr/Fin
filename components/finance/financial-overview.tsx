"use client";

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  ChevronDown,
  CreditCard,
  Minus,
  PiggyBank,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { AnimatedNumber } from "@/components/react-bits/AnimatedNumber";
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
      <span className="truncate">{porcentajeConSigno(valor)} {etiqueta}</span>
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

  const mostrarMedidor = actual.ingresos > 0 || actual.egresos > 0;
  const porcentajeUsado = actual.ingresos > 0
    ? Math.round((actual.egresos / actual.ingresos) * 100)
    : actual.egresos > 0
      ? 100
      : 0;
  const anchoBarra = Math.max(actual.egresos > 0 ? 4 : 0, Math.min(100, porcentajeUsado));
  const tonoBarra = porcentajeUsado > 100 ? "is-over" : porcentajeUsado >= 80 ? "is-warn" : "";

  const etiquetaEstado =
    resultado.tono === "favor"
      ? "En positivo"
      : resultado.tono === "contra"
        ? "Por arriba"
        : "Sin balance";

  return (
    <section className="finance-card money-overview home-hero" aria-label="Tu dinero">
      {/* Zona izquierda: Bóveda botánica de liquidez */}
      <div className="hero-vault">
        <div>
          <div className="hero-vault-top">
            <div>
              <h2 className="hero-badge">
                <span className="hero-badge-dot" aria-hidden="true" />
                Disponible para gastar
              </h2>
              <p className="hero-subtitle">Efectivo + cuentas principales</p>
            </div>

            {onVerCuentas && (
              <button
                type="button"
                onClick={onVerCuentas}
                className="hero-cta-chip"
                aria-label="Ver mis cuentas"
              >
                <span>Cuentas</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <p className={`hero-amount money-value ${f.disponible < 0 ? "is-negative" : ""}`}>
            <AnimatedNumber value={f.disponible} />
          </p>
        </div>

        <dl className="hero-subtiles">
          <div className="hero-subtile">
            <dt><Banknote size={15} aria-hidden="true" />Efectivo</dt>
            <dd className="money-value"><AnimatedNumber value={actual.totalesEfectivo.saldo} /></dd>
          </div>
          <div className="hero-subtile">
            <dt><CreditCard size={15} aria-hidden="true" />Tarjeta</dt>
            <dd className="money-value"><AnimatedNumber value={actual.totalesTarjeta.saldo} /></dd>
          </div>
        </dl>

        <div className="hero-pills">
          {onVerCuentas ? (
            <button
              type="button"
              onClick={onVerCuentas}
              className="hero-pill hero-pill--saving"
            >
              <span className="hero-pill-left">
                <PiggyBank size={17} className="shrink-0 text-[#8ef3be]" aria-hidden="true" />
                <span className="truncate">
                  Ahorro
                  {f.rendimientosNetos > 0 && (
                    <span className="hidden sm:inline hero-pill-meta">
                      {" "}· +<span className="money-value">{formatearMonto(f.rendimientosNetos)}</span> rendimientos
                    </span>
                  )}
                </span>
              </span>
              <strong className="hero-pill-right money-value">
                <AnimatedNumber value={f.ahorro} />
                <ArrowRight size={14} className="hero-pill-arrow" aria-hidden="true" />
              </strong>
            </button>
          ) : (
            <div className="hero-pill hero-pill--saving">
              <span className="hero-pill-left">
                <PiggyBank size={17} className="shrink-0 text-[#8ef3be]" aria-hidden="true" />
                <span className="truncate">
                  Ahorro
                  {f.rendimientosNetos > 0 && (
                    <span className="hidden sm:inline hero-pill-meta">
                      {" "}· +<span className="money-value">{formatearMonto(f.rendimientosNetos)}</span> rendimientos
                    </span>
                  )}
                </span>
              </span>
              <strong className="hero-pill-right money-value">
                <AnimatedNumber value={f.ahorro} />
              </strong>
            </div>
          )}

          {(tieneTarjetas || deudaTarjetas > 0) && (
            <button
              type="button"
              onClick={onVerTarjetas ?? onVerCuentas}
              className="hero-pill hero-pill--credit"
            >
              <span className="hero-pill-left">
                <CreditCard
                  size={16}
                  aria-hidden="true"
                  className={deudaTarjetas > 0 ? "text-[#f2c47c] shrink-0" : "text-[#8ef3be] shrink-0"}
                />
                <span className="truncate">
                  Deuda en tarjetas de crédito
                  {tc && tc.saldoAlCorteTotal > 0 && (
                    <span className="hidden sm:inline hero-pill-meta">
                      {" "}· al corte <span className="money-value">{formatearMonto(tc.saldoAlCorteTotal)}</span>
                    </span>
                  )}
                </span>
              </span>
              <strong className={`hero-pill-right money-value ${deudaTarjetas > 0 ? "text-[#ffbbb3]" : "text-[#8ef3be]"}`}>
                <AnimatedNumber value={deudaTarjetas} />
                <ArrowRight size={14} className="hero-pill-arrow" aria-hidden="true" />
              </strong>
            </button>
          )}
        </div>
      </div>

      {/* Zona derecha: Flujo y resultado del mes */}
      <div className="hero-flow">
        <div>
          <div className="hero-flow-header">
            <h3>Resumen del mes</h3>
            <span className={`flow-status-pill is-${resultado.tono}`}>
              {etiquetaEstado}
            </span>
          </div>

          <dl className="flow-kpis">
            <div className="flow-kpi flow-kpi--in">
              <dt>
                <span className="flow-kpi-icon flow-kpi-icon--in" aria-hidden="true">
                  <ArrowUpRight size={14} />
                </span>
                <span className="truncate">Ingresos</span>
              </dt>
              <dd className="money-value"><AnimatedNumber value={actual.ingresos} /></dd>
              <Variacion valor={comp?.deltaIngresosPct} etiqueta={periodo} subirEsBueno />
            </div>

            <div className="flow-kpi">
              <dt>
                <span className="flow-kpi-icon flow-kpi-icon--out" aria-hidden="true">
                  <ArrowDownRight size={14} />
                </span>
                <span className="truncate">Gastos</span>
              </dt>
              <dd className="money-value"><AnimatedNumber value={actual.egresos} /></dd>
              <Variacion valor={comp?.deltaGastosPct} etiqueta={periodo} />
            </div>
          </dl>

          {mostrarMedidor && (
            <div className="flow-meter" aria-label="Relación de gastos respecto a ingresos">
              <div className="flow-meter-head">
                <span>
                  {actual.ingresos > 0 ? "Ritmo de gasto del mes" : "Gastos sin ingresos aún"}
                </span>
                <strong>
                  {actual.ingresos > 0 ? `${porcentajeUsado}% del ingreso` : "100%"}
                </strong>
              </div>
              <div className="flow-meter-track" aria-hidden="true">
                <span
                  key={`${actual.anio}-${actual.mes}-${anchoBarra}`}
                  className={`flow-meter-fill ${tonoBarra}`}
                  style={{ width: `${anchoBarra}%` }}
                />
              </div>
            </div>
          )}

          <div className={`money-result is-${resultado.tono}`}>
            <div className="money-result-heading">
              <span>{resultado.titulo}</span>
              {resultado.tono !== "neutro" && (
                <strong className="money-value">
                  {actual.balance > 0 ? "+" : "−"}
                  <AnimatedNumber value={Math.abs(actual.balance)} />
                </strong>
              )}
            </div>
            <p>{resultado.detalle}</p>
          </div>

          {futuros > 0 && (
            <p className="money-note">
              Incluye {futuros === 1 ? "1 movimiento" : `${futuros} movimientos`} con fecha posterior a hoy.
            </p>
          )}
        </div>

        <details className="money-details">
          <summary>
            <span>Ver desglose del mes</span>
            <ChevronDown size={16} className="money-details-chevron" aria-hidden="true" />
          </summary>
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
              Ver mis cuentas y rendimientos <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </details>
      </div>
    </section>
  );
}
