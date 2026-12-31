"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRightLeft,
  Calendar,
  Check,
  CheckCircle2,
  CreditCard,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  eliminarTarjetaCredito,
  guardarTarjetaCredito,
  pagarTarjetaCredito,
  restaurarTarjetaCredito,
} from "@/app/dashboard/actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatearFechaCorta, hoyISOEnMexico } from "@/lib/dates";
import { errorDeMonto, formatearMonto, parsearMonto } from "@/lib/format";
import { naturalezaDe } from "@/lib/finance/ledger";
import type {
  CicloFacturacion,
  ResumenTarjetasCredito,
  TarjetaCredito,
  TarjetaCreditoResumen,
} from "@/lib/finance/credit-cards";
import type { CuentaConSaldo } from "@/lib/finance/types";
import { useEscapeKey } from "@/lib/use-escape-key";

const campo =
  "mt-1 w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5 text-sm focus:border-[#286F50] focus:outline-none";

const PALETA_TARJETAS = [
  { hex: "#1F4B38", label: "Verde bosque" },
  { hex: "#5B2C8D", label: "Morado Nu" },
  { hex: "#153E75", label: "Azul banco" },
  { hex: "#1E293B", label: "Grafito" },
  { hex: "#8B2635", label: "Borgoña" },
  { hex: "#0F766E", label: "Esmeralda" },
];

type Avisar = (mensaje?: { texto: string; tipo?: "success" | "error" | "info" }) => void;

interface Props {
  resumen: ResumenTarjetasCredito;
  cuentas: CuentaConSaldo[];
  tarjetaInicialPagarId?: string | null;
  onLimpiarTarjetaInicial?: () => void;
  onCambio: Avisar;
}

function textoDias(dias: number, prefijoFuturo = "En"): string {
  if (dias === 0) return "Hoy";
  if (dias === 1) return "Mañana";
  if (dias > 1) return `${prefijoFuturo} ${dias} días`;
  const vencidos = Math.abs(dias);
  return vencidos === 1 ? "Venció ayer" : `Venció hace ${vencidos} días`;
}

export function CreditCardsSection({
  resumen,
  cuentas,
  tarjetaInicialPagarId,
  onLimpiarTarjetaInicial,
  onCambio,
}: Props) {
  const { tarjetas, tarjetasArchivadas } = resumen;
  const cuentasLiquidas = useMemo(
    () =>
      cuentas
        .filter(c => !c.archivada)
        .sort(
          (a, b) =>
            ({ principal: 0, efectivo: 1, ahorro: 2, reserva: 3 }[a.tipo] -
              { principal: 0, efectivo: 1, ahorro: 2, reserva: 3 }[b.tipo]),
        ),
    [cuentas],
  );

  const [modalTarjeta, setModalTarjeta] = useState<{ abierto: boolean; editar: TarjetaCreditoResumen | null }>({
    abierto: false,
    editar: null,
  });
  const [tarjetaAPagarManual, setTarjetaAPagarManual] = useState<TarjetaCreditoResumen | null>(null);
  const tarjetaAPagar = useMemo(() => {
    if (tarjetaAPagarManual) return tarjetaAPagarManual;
    if (tarjetaInicialPagarId) return tarjetas.find(t => t.id === tarjetaInicialPagarId) ?? null;
    return null;
  }, [tarjetaAPagarManual, tarjetaInicialPagarId, tarjetas]);

  const [tarjetaABorrar, setTarjetaABorrar] = useState<TarjetaCreditoResumen | null>(null);
  const [procesandoBorrado, setProcesandoBorrado] = useState(false);
  const [restaurandoId, setRestaurandoId] = useState<string | null>(null);

  // Selector de historial por tarjeta y por ciclo
  const [tarjetaHistorialId, setTarjetaHistorialId] = useState<string>("");
  const tarjetaHistorial = useMemo(
    () => tarjetas.find(t => t.id === tarjetaHistorialId) ?? tarjetas[0] ?? null,
    [tarjetas, tarjetaHistorialId],
  );
  const [vistaCiclo, setVistaCiclo] = useState<"actual" | "anteriores" | "msi">("actual");
  const [cicloAnteriorId, setCicloAnteriorId] = useState<string>("");

  const cicloSeleccionado: CicloFacturacion | null = useMemo(() => {
    if (!tarjetaHistorial) return null;
    if (vistaCiclo === "actual") return tarjetaHistorial.cicloActual;
    if (vistaCiclo === "anteriores") {
      return (
        tarjetaHistorial.ciclosAnteriores.find(c => c.id === cicloAnteriorId) ??
        tarjetaHistorial.ciclosAnteriores[0] ??
        null
      );
    }
    return null;
  }, [tarjetaHistorial, vistaCiclo, cicloAnteriorId]);

  function cerrarModalPago() {
    setTarjetaAPagarManual(null);
    onLimpiarTarjetaInicial?.();
  }

  async function confirmarEliminarTarjeta() {
    if (!tarjetaABorrar) return;
    setProcesandoBorrado(true);
    try {
      const res = await eliminarTarjetaCredito(tarjetaABorrar.id);
      setTarjetaABorrar(null);
      onCambio({
        texto:
          res.modo === "eliminada"
            ? `Tarjeta "${tarjetaABorrar.name}" eliminada.`
            : `Tarjeta "${tarjetaABorrar.name}" cerrada y archivada (se conservó su historial).`,
        tipo: "info",
      });
    } catch (e) {
      onCambio({
        texto: e instanceof Error ? e.message : "No se pudo cerrar la tarjeta.",
        tipo: "error",
      });
    } finally {
      setProcesandoBorrado(false);
    }
  }

  async function manejarRestaurar(card: TarjetaCredito) {
    if (restaurandoId) return;
    setRestaurandoId(card.id);
    try {
      await restaurarTarjetaCredito(card.id);
      onCambio({ texto: `Tarjeta "${card.name}" reactivada.`, tipo: "success" });
    } catch (e) {
      onCambio({ texto: e instanceof Error ? e.message : "No se pudo reactivar.", tipo: "error" });
    } finally {
      setRestaurandoId(null);
    }
  }

  return (
    <section id="tarjetas-credito" className="space-y-5">
      {/* Encabezado y resumen global */}
      <div className="finance-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#EDF5EF] border border-[#DCE4DB] text-[#286F50]">
              <CreditCard size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1C3028]">Tarjetas de crédito</h2>
              <p className="text-xs text-[#5E7165] mt-0.5">
                Los gastos con tarjeta cuentan en tus presupuestos sin restar de tus cuentas líquidas; los pagos reducen tu deuda sin duplicar gastos.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setModalTarjeta({ abierto: true, editar: null })}
            className="finance-action-primary shrink-0"
          >
            <Plus size={15} /> Nueva tarjeta
          </button>
        </div>

        {tarjetas.length > 0 && (
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[#DCE4DB]">
            <div>
              <p className="text-[11px] text-[#5E7165]">Deuda total</p>
              <p className={`text-lg sm:text-xl font-bold tabular-nums money-value mt-0.5 ${resumen.deudaTotal > 0 ? "text-[#1C3028]" : "text-[#286F50]"}`}>
                {formatearMonto(resumen.deudaTotal)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#5E7165]">Pago al corte</p>
              <p className={`text-lg sm:text-xl font-bold tabular-nums money-value mt-0.5 ${resumen.saldoAlCorteTotal > 0 ? "text-[#A66E31]" : "text-[#286F50]"}`}>
                {formatearMonto(resumen.saldoAlCorteTotal)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#5E7165]">Crédito disponible</p>
              <p className="text-lg sm:text-xl font-bold tabular-nums money-value text-[#286F50] mt-0.5">
                {formatearMonto(resumen.disponibleTotal)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#5E7165]">Línea total</p>
              <p className="text-lg sm:text-xl font-bold tabular-nums money-value text-[#5E7165] mt-0.5">
                {formatearMonto(resumen.limiteTotal)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Estado vacío */}
      {tarjetas.length === 0 ? (
        <div className="finance-card p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EDF5EF] text-[#286F50]">
            <CreditCard size={22} />
          </div>
          <h3 className="mt-3 text-base font-bold text-[#1C3028]">Aún no tienes tarjetas de crédito</h3>
          <p className="mt-1.5 text-xs text-[#5E7165] max-w-md mx-auto leading-relaxed">
            Agrega tus tarjetas con su límite, día de corte y día límite de pago para controlar tu saldo al corte, tu porcentaje de utilización y compras a Meses Sin Intereses (MSI).
          </p>
          <button
            type="button"
            onClick={() => setModalTarjeta({ abierto: true, editar: null })}
            className="finance-action-primary mt-5"
          >
            <Plus size={15} /> Agregar mi primera tarjeta
          </button>
        </div>
      ) : (
        <>
          {/* Grid de tarjetas visuales */}
          <div className="grid items-start gap-4 sm:grid-cols-2">
            {tarjetas.map(card => {
              const barraColor =
                card.nivelUtilizacion === "rojo"
                  ? "bg-[#C2413B]"
                  : card.nivelUtilizacion === "amarillo"
                    ? "bg-[#D97706]"
                    : "bg-[#286F50]";
              const badgeColor =
                card.nivelUtilizacion === "rojo"
                  ? "bg-[#FCF0ED] text-[#AA524A] border-rose-500/25"
                  : card.nivelUtilizacion === "amarillo"
                    ? "bg-amber-50 text-[#A66E31] border-amber-500/25"
                    : "bg-[#EDF5EF] text-[#286F50] border-emerald-500/25";
              const anchoBarra = Math.min(100, Math.max(0, card.utilizacionPct));

              return (
                <article key={card.id} className="finance-card overflow-hidden">
                  {/* Cabecera visual estilo tarjeta */}
                  <div
                    className="p-5 text-white relative"
                    style={{
                      background: `linear-gradient(135deg, ${card.color} 0%, #14251D 100%)`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] uppercase tracking-[0.14em] text-white/75 font-semibold">
                          Tarjeta de crédito
                        </p>
                        <h3 className="text-lg font-bold mt-0.5">{card.name}</h3>
                      </div>
                      <span className="text-xs font-mono tracking-widest bg-white/15 px-2.5 py-1 rounded-lg">
                        {card.last_four ? `•••• ${card.last_four}` : "CRÉDITO"}
                      </span>
                    </div>

                    <div className="mt-5 flex items-end justify-between gap-3 flex-wrap">
                      <div>
                        <p className="text-[11px] text-white/75">Saldo usado actual</p>
                        <p className="text-3xl font-bold tabular-nums money-value mt-0.5">
                          {formatearMonto(card.saldoActual)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-white/75">Disponible</p>
                        <p className="text-base font-bold tabular-nums money-value">
                          {formatearMonto(card.limiteDisponible)}
                        </p>
                        <p className="text-[10px] text-white/70">
                          Límite {formatearMonto(card.credit_limit)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Cuerpo: utilización, corte, pago y botones */}
                  <div className="p-5 space-y-4">
                    {/* Barra de utilización */}
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-[#5E7165]">Utilización de línea</span>
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums ${badgeColor}`}>
                          {card.utilizacionPct.toFixed(1)}% ·{" "}
                          {card.nivelUtilizacion === "verde"
                            ? "Saludable"
                            : card.nivelUtilizacion === "amarillo"
                              ? "Moderada"
                              : "Alta"}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#EDF1EB] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barraColor}`}
                          style={{ width: `${anchoBarra}%` }}
                        />
                      </div>
                    </div>

                    {/* Saldo al corte & ciclo */}
                    <div className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-3.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#5E7165] font-medium">Pago para no generar intereses</span>
                        {card.cortePagado ? (
                          <span className="inline-flex items-center gap-1 font-bold text-[#286F50]">
                            <CheckCircle2 size={14} /> Corte pagado
                          </span>
                        ) : (
                          <strong className={`text-sm tabular-nums money-value ${card.saldoAlCorte > 0 ? "text-[#1C3028]" : "text-[#5E7165]"}`}>
                            {formatearMonto(card.saldoAlCorte)}
                          </strong>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#DCE4DB]/70">
                        <div>
                          <p className="text-[11px] text-[#7A897D]">Próximo corte (día {card.closing_day})</p>
                          <p className="font-semibold text-[#1C3028] mt-0.5">
                            {formatearFechaCorta(card.proximoCorte)}
                          </p>
                          <p className="text-[11px] text-[#5E7165]">{textoDias(card.diasParaCorte)}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#7A897D]">Límite de pago (día {card.due_day})</p>
                          <p className="font-semibold text-[#1C3028] mt-0.5">
                            {formatearFechaCorta(card.fechaLimitePago)}
                          </p>
                          <p
                            className={`text-[11px] font-semibold ${
                              card.pagoVencido
                                ? "text-[#AA524A]"
                                : card.alertaPagoProximo
                                  ? "text-[#A66E31]"
                                  : "text-[#5E7165]"
                            }`}
                          >
                            {card.cortePagado ? "Sin adeudo al corte" : textoDias(card.diasParaPago)}
                          </p>
                        </div>
                      </div>

                      {(card.saldoCicloActual > 0 || card.msiFuturo > 0) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE4DB]/70 text-[11px] text-[#5E7165]">
                          <span>Ciclo actual: <strong className="money-value text-[#1C3028]">{formatearMonto(card.saldoCicloActual)}</strong></span>
                          {card.msiFuturo > 0 && (
                            <span>MSI futuros: <strong className="money-value text-[#1C3028]">{formatearMonto(card.msiFuturo)}</strong></span>
                          )}
                        </div>
                      )}
                    </div>

                    {card.alertaPagoProximo && (
                      <div
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                          card.pagoVencido
                            ? "bg-[#FCF0ED] border-rose-500/25 text-[#AA524A]"
                            : "bg-amber-50 border-amber-500/25 text-[#A66E31]"
                        }`}
                      >
                        <AlertTriangle size={15} className="shrink-0" />
                        <span>
                          {card.pagoVencido
                            ? `Tu pago al corte venció (${formatearMonto(card.saldoAlCorte)}).`
                            : `Faltan ${card.diasParaPago === 0 ? "0 días (vence hoy)" : card.diasParaPago === 1 ? "1 día" : `${card.diasParaPago} días`} para tu fecha límite.`}
                        </span>
                      </div>
                    )}

                    {/* Botones de acción */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTarjetaAPagarManual(card)}
                        className="finance-action-primary !py-2 flex-1"
                      >
                        <ArrowRightLeft size={14} /> Pagar tarjeta
                      </button>
                      <button
                        type="button"
                        onClick={() => setModalTarjeta({ abierto: true, editar: card })}
                        className="finance-action !py-2"
                        aria-label={`Editar ${card.name}`}
                      >
                        <Pencil size={14} /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setTarjetaABorrar(card)}
                        className="finance-action !py-2 !text-[#AA524A]"
                        aria-label={`Eliminar o cerrar ${card.name}`}
                        title="Cerrar o eliminar tarjeta"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Historial filtrado por ciclo de facturación */}
          {tarjetaHistorial && (
            <div className="finance-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1C3028] flex items-center gap-2">
                    <Calendar size={17} className="text-[#286F50]" />
                    Historial por ciclo de facturación
                  </h3>
                  <p className="text-xs text-[#5E7165] mt-0.5">
                    Revisa tus compras del ciclo actual, estados de cuenta anteriores y mensualidades MSI.
                  </p>
                </div>

                {tarjetas.length > 1 && (
                  <select
                    aria-label="Seleccionar tarjeta de crédito"
                    value={tarjetaHistorial.id}
                    onChange={e => {
                      setTarjetaHistorialId(e.target.value);
                      setCicloAnteriorId("");
                    }}
                    className="rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2 text-xs font-semibold text-[#1C3028] focus:border-[#286F50] focus:outline-none"
                  >
                    {tarjetas.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.name}{t.last_four ? ` (•••• ${t.last_four})` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Pestañas de ciclo */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex rounded-xl bg-[#F4F7F2] p-1 border border-[#DCE4DB] text-xs">
                  <button
                    type="button"
                    aria-pressed={vistaCiclo === "actual"}
                    onClick={() => setVistaCiclo("actual")}
                    className={`min-h-9 px-3 py-1.5 rounded-lg font-semibold transition-all ${
                      vistaCiclo === "actual" ? "bg-white text-[#245C42] shadow-sm" : "text-[#5E7165] hover:text-[#1C3028]"
                    }`}
                  >
                    Ciclo actual ({tarjetaHistorial.cicloActual.movimientos.length})
                  </button>
                  <button
                    type="button"
                    aria-pressed={vistaCiclo === "anteriores"}
                    onClick={() => setVistaCiclo("anteriores")}
                    className={`min-h-9 px-3 py-1.5 rounded-lg font-semibold transition-all ${
                      vistaCiclo === "anteriores" ? "bg-white text-[#245C42] shadow-sm" : "text-[#5E7165] hover:text-[#1C3028]"
                    }`}
                  >
                    Ciclos anteriores ({tarjetaHistorial.ciclosAnteriores.length})
                  </button>
                  {tarjetaHistorial.proximosMsi.length > 0 && (
                    <button
                      type="button"
                      aria-pressed={vistaCiclo === "msi"}
                      onClick={() => setVistaCiclo("msi")}
                      className={`min-h-9 px-3 py-1.5 rounded-lg font-semibold transition-all ${
                        vistaCiclo === "msi" ? "bg-white text-[#245C42] shadow-sm" : "text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      Próximos MSI ({tarjetaHistorial.proximosMsi.length})
                    </button>
                  )}
                </div>

                {vistaCiclo === "anteriores" && tarjetaHistorial.ciclosAnteriores.length > 1 && (
                  <select
                    aria-label="Seleccionar ciclo anterior"
                    value={cicloSeleccionado?.id ?? ""}
                    onChange={e => setCicloAnteriorId(e.target.value)}
                    className="rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2 text-xs font-medium text-[#1C3028] focus:border-[#286F50] focus:outline-none"
                  >
                    {tarjetaHistorial.ciclosAnteriores.map(c => (
                      <option key={c.id} value={c.id}>
                        Corte {formatearFechaCorta(c.fin)} ({c.movimientos.length} mov.)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Contenido del ciclo */}
              {vistaCiclo === "msi" ? (
                <div className="space-y-2">
                  <div className="rounded-xl bg-[#F7F9F5] border border-[#DCE4DB] px-3.5 py-2.5 text-xs text-[#5E7165] flex flex-wrap justify-between gap-2">
                    <span>Mensualidades programadas posteriores al próximo corte</span>
                    <strong className="text-[#1C3028] money-value">
                      Total pendiente: {formatearMonto(tarjetaHistorial.msiFuturo)}
                    </strong>
                  </div>
                  {tarjetaHistorial.proximosMsi.map(m => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#E6EBE3] bg-white px-3.5 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-[#1C3028] truncate">
                            {m.descripcion || m.categoria?.nombre || "Compra MSI"}
                          </span>
                          {m.installment_number && m.installments_total && (
                            <span className="rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                              {m.installment_number}/{m.installments_total} MSI
                            </span>
                          )}
                        </div>
                        <p className="text-[#5E7165] mt-0.5">
                          {formatearFechaCorta(m.fecha)} · {m.categoria?.nombre ?? "Sin categoría"}
                        </p>
                      </div>
                      <strong className="text-sm tabular-nums money-value text-[#1C3028]">
                        {formatearMonto(m.monto)}
                      </strong>
                    </div>
                  ))}
                </div>
              ) : cicloSeleccionado ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#F7F9F5] border border-[#DCE4DB] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#5E7165]">
                      Periodo:{" "}
                      <strong className="text-[#1C3028]">
                        {formatearFechaCorta(cicloSeleccionado.inicio)} – {formatearFechaCorta(cicloSeleccionado.fin)}
                      </strong>{" "}
                      · Límite de pago:{" "}
                      <strong className="text-[#1C3028]">{formatearFechaCorta(cicloSeleccionado.fechaLimite)}</strong>
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-[#5E7165]">
                        Cargos: <strong className="text-[#1C3028] money-value">{formatearMonto(cicloSeleccionado.totalCargos)}</strong>
                      </span>
                      {cicloSeleccionado.totalPagos > 0 && (
                        <span className="text-[#286F50]">
                          Pagos: <strong className="money-value">{formatearMonto(cicloSeleccionado.totalPagos)}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {cicloSeleccionado.movimientos.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#5E7165]">
                      No hay movimientos registrados en este ciclo de facturación.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E6EBE3] rounded-2xl border border-[#E6EBE3] overflow-hidden">
                      {cicloSeleccionado.movimientos.map(m => {
                        const n = naturalezaDe(m);
                        const esPago = n === "credit_card_payment";
                        const esReembolso = n === "reembolso";
                        return (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-3 bg-white px-3.5 py-3 text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                                  esPago || esReembolso
                                    ? "bg-[#EDF5EF] border-emerald-500/25 text-[#286F50]"
                                    : "bg-rose-500/10 border-rose-500/20 text-[#AA524A]"
                                }`}
                              >
                                {esPago ? <ArrowRightLeft size={14} /> : <ArrowDownRight size={14} />}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="font-semibold text-[#1C3028] truncate">
                                    {esPago ? "Pago a tarjeta" : m.categoria?.nombre ?? "Gasto"}
                                  </p>
                                  {m.installment_number && m.installments_total && (
                                    <span className="rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                      {m.installment_number}/{m.installments_total} MSI
                                    </span>
                                  )}
                                </div>
                                <p className="text-[#5E7165] truncate mt-0.5">
                                  {m.descripcion ? `${m.descripcion} · ` : ""}
                                  {formatearFechaCorta(m.fecha)}
                                </p>
                              </div>
                            </div>
                            <strong
                              className={`text-sm tabular-nums money-value shrink-0 ${
                                esPago || esReembolso ? "text-[#286F50]" : "text-[#1C3028]"
                              }`}
                            >
                              {esPago || esReembolso ? "−" : "+"}
                              {formatearMonto(m.monto)}
                            </strong>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}
        </>
      )}

      {/* Tarjetas archivadas / cerradas */}
      {tarjetasArchivadas.length > 0 && (
        <details className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-4">
          <summary className="text-xs font-semibold text-[#5E7165] cursor-pointer">
            Tarjetas cerradas ({tarjetasArchivadas.length})
          </summary>
          <div className="mt-3 divide-y divide-[#DCE4DB]">
            {tarjetasArchivadas.map(c => (
              <div key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-[#1C3028]">
                    {c.name}{c.last_four ? ` · •••• ${c.last_four}` : ""}
                  </p>
                  <p className="text-[#5E7165]">Límite {formatearMonto(c.credit_limit)}</p>
                </div>
                <button
                  type="button"
                  disabled={restaurandoId === c.id}
                  onClick={() => manejarRestaurar(c)}
                  className="finance-action !min-h-9 !py-1.5 !text-xs"
                >
                  {restaurandoId === c.id ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                  Reactivar
                </button>
              </div>
            ))}
          </div>
        </details>
      )}

      {/* Modal crear / editar tarjeta */}
      {modalTarjeta.abierto && (
        <CreditCardFormModal
          editar={modalTarjeta.editar}
          onCerrar={() => setModalTarjeta({ abierto: false, editar: null })}
          onGuardado={aviso => {
            setModalTarjeta({ abierto: false, editar: null });
            onCambio(aviso);
          }}
        />
      )}

      {/* Modal pagar tarjeta */}
      {tarjetaAPagar && (
        <PayCreditCardModal
          card={tarjetaAPagar}
          cuentas={cuentasLiquidas}
          onCerrar={cerrarModalPago}
          onPagado={aviso => {
            cerrarModalPago();
            onCambio(aviso);
          }}
        />
      )}

      {/* Confirmar cerrar/eliminar tarjeta */}
      <ConfirmDialog
        abierto={Boolean(tarjetaABorrar)}
        titulo="Cerrar tarjeta de crédito"
        descripcion={
          tarjetaABorrar
            ? tarjetaABorrar.saldoActual > 0
              ? `"${tarjetaABorrar.name}" aún muestra un saldo de ${formatearMonto(tarjetaABorrar.saldoActual)}. Si tiene movimientos se archivará para conservar tu historial; si no tiene movimientos se eliminará.`
              : `¿Cerrar "${tarjetaABorrar.name}"? Si tiene movimientos se archivará conservando tu historial; si está vacía se eliminará permanentemente.`
            : ""
        }
        confirmarTexto="Sí, cerrar tarjeta"
        variante="danger"
        cargando={procesandoBorrado}
        onCancelar={() => setTarjetaABorrar(null)}
        onConfirmar={confirmarEliminarTarjeta}
      />
    </section>
  );
}

function CreditCardFormModal({
  editar,
  onCerrar,
  onGuardado,
}: {
  editar: TarjetaCreditoResumen | null;
  onCerrar: () => void;
  onGuardado: Avisar;
}) {
  const [name, setName] = useState(editar?.name ?? "");
  const [creditLimit, setCreditLimit] = useState(editar ? String(editar.credit_limit) : "");
  const [closingDay, setClosingDay] = useState(String(editar?.closing_day ?? 15));
  const [dueDay, setDueDay] = useState(String(editar?.due_day ?? 5));
  const [lastFour, setLastFour] = useState(editar?.last_four ?? "");
  const [color, setColor] = useState(editar?.color ?? PALETA_TARJETAS[0].hex);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(!guardando, onCerrar);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const problemaLimite = errorDeMonto(creditLimit);
      if (problemaLimite) throw new Error(problemaLimite);
      const cierre = Number(closingDay);
      const pago = Number(dueDay);
      if (!Number.isInteger(cierre) || cierre < 1 || cierre > 31) throw new Error("El día de corte debe estar entre 1 y 31.");
      if (!Number.isInteger(pago) || pago < 1 || pago > 31) throw new Error("El día límite de pago debe estar entre 1 y 31.");
      const digitos = lastFour.replace(/\D/g, "").slice(0, 4);
      if (lastFour.trim() && digitos.length !== 4) throw new Error("Escribe los últimos 4 dígitos o déjalo vacío.");

      await guardarTarjetaCredito({
        id: editar?.id,
        name: name.trim(),
        credit_limit: parsearMonto(creditLimit),
        closing_day: cierre,
        due_day: pago,
        color,
        last_four: digitos || null,
      });
      onGuardado({
        texto: editar ? `Tarjeta "${name.trim()}" actualizada.` : `Tarjeta "${name.trim()}" agregada.`,
        tipo: "success",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la tarjeta.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14251D]/45 backdrop-blur-sm p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget && !guardando) onCerrar(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-modal-tarjeta"
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 max-h-[90dvh] overflow-y-auto border border-[#DCE4DB]"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#DCE4DB]">
          <h3 id="titulo-modal-tarjeta" className="text-base font-bold text-[#1C3028]">
            {editar ? "Editar tarjeta de crédito" : "Nueva tarjeta de crédito"}
          </h3>
          <button type="button" disabled={guardando} aria-label="Cerrar" onClick={onCerrar}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={guardar} className="mt-4 space-y-4">
          <label className="block text-xs font-medium text-[#5E7165]">
            Nombre de la tarjeta
            <input
              required
              maxLength={80}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Ej. Nu Crédito, BBVA Azul, Amex…"
              className={campo}
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-[#5E7165]">
              Límite de crédito (MXN)
              <input
                required
                inputMode="decimal"
                value={creditLimit}
                onChange={e => setCreditLimit(e.target.value)}
                placeholder="15,000"
                className={campo}
              />
            </label>
            <label className="block text-xs font-medium text-[#5E7165]">
              Últimos 4 dígitos (opcional)
              <input
                inputMode="numeric"
                maxLength={4}
                value={lastFour}
                onChange={e => setLastFour(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="4321"
                className={campo}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-[#5E7165]">
              Día de corte (1–31)
              <input
                required
                type="number"
                min={1}
                max={31}
                value={closingDay}
                onChange={e => setClosingDay(e.target.value)}
                className={campo}
              />
            </label>
            <label className="block text-xs font-medium text-[#5E7165]">
              Día límite de pago (1–31)
              <input
                required
                type="number"
                min={1}
                max={31}
                value={dueDay}
                onChange={e => setDueDay(e.target.value)}
                className={campo}
              />
            </label>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#5E7165] mb-2">Color de la tarjeta</span>
            <div className="flex flex-wrap gap-2">
              {PALETA_TARJETAS.map(opcion => (
                <button
                  key={opcion.hex}
                  type="button"
                  aria-label={opcion.label}
                  aria-pressed={color === opcion.hex}
                  onClick={() => setColor(opcion.hex)}
                  className={`h-9 w-9 rounded-xl border-2 transition-transform ${
                    color === opcion.hex ? "border-[#1C3028] scale-105 ring-2 ring-[#286F50]/30" : "border-transparent"
                  }`}
                  style={{ backgroundColor: opcion.hex }}
                />
              ))}
            </div>
          </div>

          {error && <p role="alert" className="rounded-xl bg-[#FCF0ED] p-3 text-xs text-[#AA524A]">{error}</p>}

          <button type="submit" disabled={guardando} className="finance-action-primary w-full">
            {guardando ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            {guardando ? "Guardando…" : editar ? "Guardar cambios" : "Crear tarjeta"}
          </button>
        </form>
      </div>
    </div>
  );
}

function PayCreditCardModal({
  card,
  cuentas,
  onCerrar,
  onPagado,
}: {
  card: TarjetaCreditoResumen;
  cuentas: CuentaConSaldo[];
  onCerrar: () => void;
  onPagado: Avisar;
}) {
  type OpcionPago = "corte" | "total" | "personalizado";
  const opcionInicial: OpcionPago =
    card.saldoAlCorte > 0 ? "corte" : card.saldoActual > 0 ? "total" : "personalizado";
  const [opcion, setOpcion] = useState<OpcionPago>(opcionInicial);
  const [monto, setMonto] = useState(
    opcionInicial === "corte"
      ? String(card.saldoAlCorte)
      : opcionInicial === "total"
        ? String(card.saldoActual)
        : "",
  );
  const [cuentaId, setCuentaId] = useState(
    cuentas.find(c => c.codigo === "principal")?.id || cuentas[0]?.id || "",
  );
  const [fecha, setFecha] = useState(hoyISOEnMexico());
  const [descripcion, setDescripcion] = useState(`Pago a ${card.name}`);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const claveRef = useRef(crypto.randomUUID());

  useEscapeKey(!guardando, onCerrar);

  function elegirOpcion(nueva: OpcionPago) {
    setOpcion(nueva);
    if (nueva === "corte") setMonto(card.saldoAlCorte > 0 ? String(card.saldoAlCorte) : "");
    else if (nueva === "total") setMonto(card.saldoActual > 0 ? String(card.saldoActual) : "");
  }

  async function enviarPago(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const problema = errorDeMonto(monto);
      if (problema) throw new Error(problema);
      if (!cuentaId) throw new Error("Selecciona la cuenta desde donde pagarás.");
      const importe = parsearMonto(monto);
      await pagarTarjetaCredito({
        credit_card_id: card.id,
        cuenta_id: cuentaId,
        monto: importe,
        fecha,
        descripcion: descripcion.trim() || `Pago a ${card.name}`,
        clave_solicitud: claveRef.current,
      });
      onPagado({
        texto: `Pago de ${formatearMonto(importe)} a ${card.name} registrado.`,
        tipo: "success",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar el pago.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14251D]/45 backdrop-blur-sm p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget && !guardando) onCerrar(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-pagar-tarjeta"
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 max-h-[90dvh] overflow-y-auto border border-[#DCE4DB]"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#DCE4DB]">
          <div>
            <h3 id="titulo-pagar-tarjeta" className="text-base font-bold text-[#1C3028]">
              Pagar {card.name}
            </h3>
            <p className="text-xs text-[#5E7165]">
              Saldo actual: <strong className="money-value">{formatearMonto(card.saldoActual)}</strong> · Al corte:{" "}
              <strong className="money-value">{formatearMonto(card.saldoAlCorte)}</strong>
            </p>
          </div>
          <button type="button" disabled={guardando} aria-label="Cerrar" onClick={onCerrar}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={enviarPago} className="mt-4 space-y-4">
          {/* Opciones rápidas */}
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#F4F7F2] p-1 border border-[#DCE4DB]">
            <button
              type="button"
              disabled={card.saldoAlCorte <= 0}
              aria-pressed={opcion === "corte"}
              onClick={() => elegirOpcion("corte")}
              className={`py-2 px-2 rounded-xl text-xs font-bold transition-all ${
                opcion === "corte"
                  ? "bg-white text-[#245C42] border border-[#286F50]/30 shadow-sm"
                  : "text-[#5E7165] hover:text-[#1C3028]"
              }`}
            >
              Pago al corte
              <span className="block text-[10px] font-semibold opacity-80 money-value">
                {formatearMonto(card.saldoAlCorte)}
              </span>
            </button>
            <button
              type="button"
              disabled={card.saldoActual <= 0}
              aria-pressed={opcion === "total"}
              onClick={() => elegirOpcion("total")}
              className={`py-2 px-2 rounded-xl text-xs font-bold transition-all ${
                opcion === "total"
                  ? "bg-white text-[#245C42] border border-[#286F50]/30 shadow-sm"
                  : "text-[#5E7165] hover:text-[#1C3028]"
              }`}
            >
              Saldo total
              <span className="block text-[10px] font-semibold opacity-80 money-value">
                {formatearMonto(card.saldoActual)}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={opcion === "personalizado"}
              onClick={() => elegirOpcion("personalizado")}
              className={`py-2 px-2 rounded-xl text-xs font-bold transition-all ${
                opcion === "personalizado"
                  ? "bg-white text-[#245C42] border border-[#286F50]/30 shadow-sm"
                  : "text-[#5E7165] hover:text-[#1C3028]"
              }`}
            >
              Otro monto
              <span className="block text-[10px] font-medium opacity-75">Personalizado</span>
            </button>
          </div>

          <label className="block rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] px-4 py-3 focus-within:border-[#286F50]">
            <span className="block text-[11px] font-medium text-[#5E7165]">Monto a pagar (MXN)</span>
            <div className="mt-1 flex items-center">
              <span className="text-2xl font-bold text-[#5E7165] mr-2">$</span>
              <input
                required
                inputMode="decimal"
                value={monto}
                onChange={e => {
                  setMonto(e.target.value);
                  setOpcion("personalizado");
                }}
                placeholder="0.00"
                className="w-full bg-transparent text-3xl font-bold text-[#1C3028] placeholder:text-[#9CA99F] focus:outline-none tabular-nums"
              />
            </div>
          </label>

          <label className="block text-xs font-medium text-[#5E7165]">
            Pagar desde la cuenta
            <select
              required
              value={cuentaId}
              onChange={e => setCuentaId(e.target.value)}
              className={campo}
            >
              {cuentas.map(c => (
                <option key={c.id} value={c.id}>
                  {c.nombre} ({formatearMonto(c.saldo)})
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-[#5E7165]">
              Fecha de pago
              <input
                required
                type="date"
                value={fecha}
                onChange={e => setFecha(e.target.value)}
                className={campo}
              />
            </label>
            <label className="block text-xs font-medium text-[#5E7165]">
              Nota (opcional)
              <input
                maxLength={200}
                value={descripcion}
                onChange={e => setDescripcion(e.target.value)}
                className={campo}
              />
            </label>
          </div>

          <p className="rounded-xl bg-[#EDF5EF] border border-[#DCE4DB] px-3 py-2 text-[11px] text-[#245C42]">
            Este pago se descuenta de tu cuenta origen y libera crédito en tu tarjeta, pero <strong>no cuenta como un gasto nuevo</strong> en tus reportes ni presupuestos.
          </p>

          {error && <p role="alert" className="rounded-xl bg-[#FCF0ED] p-3 text-xs text-[#AA524A]">{error}</p>}

          <button type="submit" disabled={guardando} className="finance-action-primary w-full">
            {guardando ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            {guardando ? "Registrando pago…" : "Confirmar pago"}
          </button>
        </form>
      </div>
    </div>
  );
}
