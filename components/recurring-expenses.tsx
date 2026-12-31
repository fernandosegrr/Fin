"use client";

import { useMemo, useState } from "react";
import {
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  FastForward,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import { GlowButton } from "@/components/react-bits/GlowButton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { capitalizarPrimeraLetra, errorDeMonto, formatearMonto, parsearMonto } from "@/lib/format";
import { hoyISOEnMexico, mesSiguiente, nombreDelMes, primerDiaDelMes } from "@/lib/dates";
import { cuandoVence } from "@/lib/finance/upcoming";
import type { CuentaFinanciera } from "@/lib/finance/types";
import type { TarjetaCreditoResumen } from "@/lib/finance/credit-cards";
import type { GastoRecurrente, MetodoPagoTransaccion } from "@/lib/types";
import { useEscapeKey } from "@/lib/use-escape-key";
import {
  siguienteMesSinCubrir,
  useRecurringExpenses,
  type PagoRecurrenteOpciones,
  type RecurringExpensesProps,
} from "./recurring/use-recurring-expenses";
import { diaCobroEnMes, fechaCobroEnMesVisto } from "./recurring/dates";

const campo =
  "mt-1 w-full min-w-0 max-w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5 text-sm text-[#1C3028] focus:border-[#286F50] focus:outline-none";

function etiquetaMesISO(mesISO: string): string {
  const [a, m] = mesISO.split("-").map(Number);
  return capitalizarPrimeraLetra(nombreDelMes(a, m));
}

export function RecurringExpenses(props: RecurringExpensesProps) {
  const { categorias, cuentas = [], anio, mes } = props;
  const {
    modalAbierto, editando, nombre, setNombre, montoTexto, setMontoTexto, diaCobro, setDiaCobro,
    categoriaId, setCategoriaId, metodoPago, setMetodoPago, creditCardId, setCreditCardId,
    isSaving, errorForm, errorLista,
    porEliminar, setPorEliminar, solicitarEliminarRecurrente, confirmarEliminarRecurrente,
    abrirModalNuevo, abrirModalEditar, cerrarModalProgramar, agregarRecurrente,
    ejecutarCobro, cobradosEsteMes, recurrentes, recurrentesAdelantados, procesando, registrados,
    nombreMesVisto, mesVistoISO, tarjetasActivas,
    esMesEnCurso, hoyDia, categoriaEgresoDefault, totalProgramado, totalRegistrado, categoriasArchivadas,
  } = useRecurringExpenses(props);

  const [pagoModal, setPagoModal] = useState<{ rec: GastoRecurrente; adelantar: boolean } | null>(null);
  const nombresTarjetas = useMemo(
    () => new Map(tarjetasActivas.map(t => [t.id, t.name])),
    [tarjetasActivas],
  );
  const cuentasActivas = useMemo(() => cuentas.filter(c => !c.archivada), [cuentas]);

  return (
    <section>
      <div className="compact-metrics grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-5">
        <div className="rounded-2xl border border-[#DCE4DB] bg-white p-4 sm:p-5 backdrop-blur-md shadow-lg shadow-black/5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-[#5E7165]">Total comprometido</p>
            <Clock className="h-4 w-4 text-[#795F84]" />
          </div>
          <p className="text-2xl sm:text-3xl font-black tabular-nums tracking-tight mt-2 text-[#1C3028] money-value">
            {formatearMonto(totalProgramado)}
          </p>
          <p className="text-[11px] text-[#7A897D] mt-1">Suma mensual de tus pagos fijos</p>
        </div>

        <div className="rounded-2xl border border-emerald-500/20 bg-[#EDF5EF] p-4 sm:p-5 backdrop-blur-md shadow-lg shadow-black/5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-[#286F50]">Ya pagado</p>
            <CheckCircle2 className="h-4 w-4 text-[#286F50]" />
          </div>
          <p className="text-2xl sm:text-3xl font-black tabular-nums tracking-tight mt-2 text-[#286F50] money-value">
            {formatearMonto(totalRegistrado)}
          </p>
          <p className="text-[11px] text-[#7A897D] mt-1">Cubiertos para {nombreMesVisto}</p>
        </div>

        <div className="rounded-2xl border border-[#DCE4DB] bg-white p-4 sm:p-5 backdrop-blur-md shadow-lg shadow-black/5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-[#5E7165]">Por cubrir</p>
            <Zap className="h-4 w-4 text-[#A66E31]" />
          </div>
          <p className="text-2xl sm:text-3xl font-black tabular-nums tracking-tight mt-2 text-[#A66E31] money-value">
            {formatearMonto(Math.max(0, totalProgramado - totalRegistrado))}
          </p>
          <p className="text-[11px] text-[#7A897D] mt-1">Restante estimado este mes</p>
        </div>
      </div>

      <SpotlightCard
        spotlightColor="rgba(139, 92, 246, 0.12)"
        className="bg-white border border-[#DCE4DB] p-5 sm:p-6 rounded-3xl shadow-xl shadow-black/5"
      >
        {errorLista && (
          <p role="alert" className="mb-4 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-[#AA524A]">
            {errorLista}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[#A66E31] shadow-sm shadow-amber-500/10">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#1C3028] leading-none">
                Tus pagos programados
              </h2>
              <p className="text-xs text-[#5E7165] mt-1">
                {recurrentes.length} {recurrentes.length === 1 ? "pago" : "pagos"} · compromisos de{" "}
                <span className="font-bold text-[#263D33]">{nombreMesVisto}</span> · admite débito, efectivo, TDC y adelantos.
              </p>
            </div>
          </div>

          <GlowButton variant="primary" onClick={abrirModalNuevo} className="!py-1.5 !px-3 !text-xs">
            <Plus className="h-3.5 w-3.5" />
            Programar
          </GlowButton>
        </div>

        {recurrentes.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#7A897D]">
            No tienes pagos recurrentes programados.{" "}
            <button type="button" onClick={abrirModalNuevo} className="text-[#A66E31] hover:underline">
              Agrega un pago como Diri, gimnasio, teléfono o renta.
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mt-3">
            {recurrentes.map((rec) => {
              const yaCobrado = cobradosEsteMes.has(rec.id) || registrados.has(`${mesVistoISO}-${rec.id}`);
              const adelantados = recurrentesAdelantados[rec.id] ?? [];
              const estaProcesando = procesando.has(rec.id);
              const diaEfectivo = diaCobroEnMes(anio, mes, rec.dia_cobro);
              const diasRestantes = diaEfectivo - hoyDia;
              const esHoy = diaEfectivo === hoyDia;
              const nombreTdc = rec.credit_card_id ? nombresTarjetas.get(rec.credit_card_id) : null;

              return (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-[#F7F9F5] border border-[#DCE4DB] hover:border-[#CBD6CA] hover:bg-white transition-all shadow-sm"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-base font-semibold text-[#263D33] break-words">{rec.nombre}</p>
                      <span className="text-[11px] px-1.5 py-0.5 rounded-md font-medium border bg-[#E8EEE7] text-[#475C50] border-[#DCE4DB] inline-flex items-center gap-1">
                        {rec.metodo_pago === "efectivo" ? (
                          <>
                            <Banknote className="h-2.5 w-2.5 text-[#A66E31]" /> Efectivo
                          </>
                        ) : rec.metodo_pago === "credito" ? (
                          <>
                            <CreditCard className="h-2.5 w-2.5 text-[#286F50]" /> {nombreTdc ?? "TDC"}
                          </>
                        ) : (
                          <>
                            <CreditCard className="h-2.5 w-2.5 text-[#317D7D]" /> Débito
                          </>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 mt-1 text-xs text-[#5E7165] flex-wrap">
                      <span className="font-bold text-[#AA524A] text-xs money-value">
                        {formatearMonto(rec.monto)}
                      </span>
                      <span>·</span>
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-[#7A897D]" /> Día {diaEfectivo} este mes
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      {yaCobrado ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#286F50]">
                          <CheckCircle2 className="h-3 w-3" /> Cubierto en {nombreMesVisto}
                        </span>
                      ) : !esMesEnCurso ? (
                        <span className="text-xs text-[#5E7165] font-medium">
                          Sin registrar en {nombreMesVisto}
                        </span>
                      ) : esHoy ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#A66E31]">
                          <Zap className="h-3 w-3" /> Vence hoy
                        </span>
                      ) : (
                        <span className={`text-xs font-medium ${diasRestantes < 0 ? "text-[#AA524A]" : "text-[#5E7165]"}`}>
                          {cuandoVence(diasRestantes)}
                        </span>
                      )}

                      {adelantados.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          <FastForward className="h-2.5 w-2.5" />
                          Adelantado: {adelantados.map(etiquetaMesISO).join(", ")}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!rec.categoria_id ? (
                      <span className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/10 border border-amber-500/20 text-[#A66E31]">
                        Sin categoría
                      </span>
                    ) : categoriasArchivadas.has(rec.categoria_id) ? (
                      <button
                        type="button"
                        onClick={() => abrirModalEditar(rec)}
                        className="min-h-10 px-3 rounded-xl text-xs font-semibold bg-amber-500/10 border border-amber-500/20 text-[#A66E31]"
                      >
                        Categoría archivada: elegir otra
                      </button>
                    ) : estaProcesando ? (
                      <span className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-500/10 border border-emerald-500/20 text-[#286F50] flex items-center gap-1.5">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Procesando…
                      </span>
                    ) : (
                      <>
                        {!yaCobrado && (
                          <button
                            type="button"
                            onClick={() => setPagoModal({ rec, adelantar: false })}
                            className="finance-action-primary !min-h-10 !py-1.5 !px-3 !text-xs"
                          >
                            <Check className="h-3.5 w-3.5" /> Pagar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPagoModal({ rec, adelantar: true })}
                          title="Adelantar el pago de un mes futuro (ej. pagar hoy lo del siguiente mes)"
                          className="finance-action !min-h-10 !py-1.5 !px-2.5 !text-xs"
                        >
                          <FastForward className="h-3.5 w-3.5" /> Adelantar
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => abrirModalEditar(rec)}
                      className="icon-button"
                      title="Editar pago fijo"
                      aria-label={`Editar ${rec.nombre}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => solicitarEliminarRecurrente(rec)}
                      className="icon-button hover:!text-[#AA524A]"
                      title="Eliminar pago fijo"
                      aria-label={`Eliminar ${rec.nombre}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SpotlightCard>

      {/* Modal para registrar pago o adelantar mes futuro (con Débito, Efectivo o TDC) */}
      {pagoModal && (
        <PayRecurringModal
          rec={pagoModal.rec}
          adelantar={pagoModal.adelantar}
          anio={anio}
          mes={mes}
          esMesEnCurso={esMesEnCurso}
          yaCobradoEsteMes={cobradosEsteMes.has(pagoModal.rec.id) || registrados.has(`${mesVistoISO}-${pagoModal.rec.id}`)}
          adelantados={recurrentesAdelantados[pagoModal.rec.id] ?? []}
          cuentas={cuentasActivas}
          tarjetas={tarjetasActivas}
          onCerrar={() => setPagoModal(null)}
          onConfirmar={async (opciones) => {
            await ejecutarCobro(pagoModal.rec, opciones);
            setPagoModal(null);
          }}
        />
      )}

      {/* Modal para agregar / editar Gasto Recurrente */}
      {modalAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#14251D]/45 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) cerrarModalProgramar();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-programar-recurrente"
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#DCE4DB] bg-white p-5 sm:p-6 shadow-2xl overflow-y-auto overflow-x-hidden max-h-[90dvh]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE4DB]">
              <h3 id="titulo-programar-recurrente" className="text-sm font-bold text-[#1C3028] flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#A66E31]" />
                {editando ? "Editar pago fijo" : "Programar pago fijo"}
              </h3>
              <button
                type="button"
                onClick={cerrarModalProgramar}
                aria-label="Cerrar"
                className="rounded-full p-1.5 text-[#5E7165] hover:bg-[#E8EEE7] hover:text-[#1C3028]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={agregarRecurrente} className="mt-4 space-y-3.5">
              <label className="block text-xs font-medium text-[#5E7165]">
                Concepto / Nombre
                <input
                  id="recurrente-nombre"
                  type="text"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej. Diri, Netflix, gimnasio, renta..."
                  className={campo}
                  required
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-[#5E7165] min-w-0">
                  Monto mensual (MXN)
                  <input
                    id="recurrente-monto"
                    type="text"
                    inputMode="decimal"
                    value={montoTexto}
                    onChange={(e) => setMontoTexto(e.target.value)}
                    placeholder="0.00"
                    className={campo}
                    required
                  />
                </label>

                <label className="block text-xs font-medium text-[#5E7165] min-w-0">
                  Día de cobro (1–31)
                  <input
                    id="recurrente-dia"
                    type="number"
                    min="1"
                    max="31"
                    value={diaCobro}
                    onChange={(e) => setDiaCobro(Number(e.target.value))}
                    className={campo}
                  />
                </label>
              </div>

              <div>
                <label htmlFor="recurrente-categoria" className="block text-xs font-medium text-[#5E7165]">
                  Categoría
                </label>
                {categoriaEgresoDefault ? (
                  <select
                    id="recurrente-categoria"
                    value={categoriaId}
                    onChange={(e) => setCategoriaId(e.target.value)}
                    required
                    className={campo}
                  >
                    <option value="">Selecciona una categoría</option>
                    {categorias
                      .filter((c) => c.tipo === "egreso" && !c.archivada && (!c.naturaleza || c.naturaleza === "egreso"))
                      .map((c) => (
                        <option key={c.id} value={c.id} className="bg-white text-[#1C3028]">
                          {c.nombre} {c.grupo ? `(${c.grupo})` : ""}
                        </option>
                      ))}
                  </select>
                ) : (
                  <p className="mt-1 rounded-xl bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-xs text-[#A66E31]">
                    Primero crea una categoría de egreso para poder programar suscripciones.
                  </p>
                )}
              </div>

              {/* Método de pago habitual (ahora incluye Tarjeta de crédito) */}
              <div>
                <span className="block text-xs font-medium text-[#5E7165] mb-1.5">
                  Método de pago habitual
                </span>
                <div role="group" aria-label="Método de pago" className="grid grid-cols-3 gap-1.5">
                  {([
                    ["tarjeta", "Débito"],
                    ["credito", "TDC"],
                    ["efectivo", "Efectivo"],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={metodoPago === val}
                      onClick={() => {
                        setMetodoPago(val);
                        if (val === "credito" && !creditCardId && tarjetasActivas[0]) {
                          setCreditCardId(tarjetasActivas[0].id);
                        }
                      }}
                      className={`min-w-0 py-2 px-2 rounded-xl border text-xs font-bold transition-all ${
                        metodoPago === val
                          ? "bg-[#EDF5EF] border-[#286F50] text-[#245C42]"
                          : "bg-[#F7F9F5] border-[#DCE4DB] text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {metodoPago === "credito" && (
                tarjetasActivas.length > 0 ? (
                  <label className="block text-xs font-medium text-[#5E7165]">
                    Tarjeta de crédito habitual
                    <select
                      value={creditCardId}
                      onChange={e => setCreditCardId(e.target.value)}
                      required
                      className={campo}
                    >
                      {tarjetasActivas.map(tc => (
                        <option key={tc.id} value={tc.id}>
                          {tc.name}{tc.last_four ? ` (•••• ${tc.last_four})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="rounded-xl bg-amber-50 border border-amber-500/25 px-3 py-2 text-[11px] text-[#A66E31]">
                    Agrega primero una tarjeta en Cuentas → Tarjetas de crédito para vincularla aquí.
                  </p>
                )
              )}

              {errorForm && (
                <p className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-xs text-[#AA524A]">
                  {errorForm}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <GlowButton type="button" variant="secondary" onClick={cerrarModalProgramar}>
                  Cancelar
                </GlowButton>
                <GlowButton
                  type="submit"
                  variant="primary"
                  disabled={isSaving || !categoriaEgresoDefault || (metodoPago === "credito" && tarjetasActivas.length === 0)}
                  className="flex-1"
                >
                  {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {editando ? "Guardar cambios" : "Guardar"}
                </GlowButton>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        abierto={Boolean(porEliminar)}
        titulo="Eliminar pago recurrente"
        descripcion={porEliminar ? `¿Eliminar la suscripción "${porEliminar.nombre}"? Los cobros ya registrados no se borran.` : ""}
        confirmarTexto="Sí, eliminar"
        variante="danger"
        onCancelar={() => setPorEliminar(null)}
        onConfirmar={confirmarEliminarRecurrente}
      />
    </section>
  );
}

function PayRecurringModal({
  rec,
  adelantar,
  anio,
  mes,
  esMesEnCurso,
  yaCobradoEsteMes,
  adelantados,
  cuentas,
  tarjetas,
  onCerrar,
  onConfirmar,
}: {
  rec: GastoRecurrente;
  adelantar: boolean;
  anio: number;
  mes: number;
  esMesEnCurso: boolean;
  yaCobradoEsteMes: boolean;
  adelantados: string[];
  cuentas: CuentaFinanciera[];
  tarjetas: TarjetaCreditoResumen[];
  onCerrar: () => void;
  onConfirmar: (opciones: PagoRecurrenteOpciones) => Promise<void>;
}) {
  const mesVistoISO = primerDiaDelMes(anio, mes);
  const opcionesMeses = useMemo(() => {
    const lista: { iso: string; label: string; cubierto: boolean }[] = [];
    const setAdelantados = new Set(adelantados);
    let cursor = { anio, mes };
    for (let i = 0; i < 7; i++) {
      const iso = primerDiaDelMes(cursor.anio, cursor.mes);
      const cubierto = i === 0 ? yaCobradoEsteMes : setAdelantados.has(iso);
      lista.push({
        iso,
        label: i === 0 ? `${etiquetaMesISO(iso)} (este mes)` : etiquetaMesISO(iso),
        cubierto,
      });
      cursor = mesSiguiente(cursor.anio, cursor.mes);
    }
    return lista;
  }, [anio, mes, yaCobradoEsteMes, adelantados]);

  const mesInicial = adelantar
    ? siguienteMesSinCubrir(anio, mes, true, adelantados)
    : mesVistoISO;

  const [periodoCubierto, setPeriodoCubierto] = useState(mesInicial);
  const [montoTexto, setMontoTexto] = useState(String(rec.monto));
  const [fecha, setFecha] = useState(
    adelantar ? hoyISOEnMexico() : fechaCobroEnMesVisto(anio, mes, rec.dia_cobro, esMesEnCurso, hoyISOEnMexico()),
  );
  const defaultEsTdc = rec.metodo_pago === "credito" && tarjetas.length > 0;
  const [medio, setMedio] = useState<"cuenta" | "credito">(defaultEsTdc ? "credito" : "cuenta");
  const [cuentaId, setCuentaId] = useState(
    cuentas.find(c => c.codigo === (rec.metodo_pago === "efectivo" ? "efectivo" : "principal"))?.id ||
      cuentas[0]?.id ||
      "",
  );
  const [creditCardId, setCreditCardId] = useState(
    (rec.credit_card_id && tarjetas.some(t => t.id === rec.credit_card_id) ? rec.credit_card_id : tarjetas[0]?.id) || "",
  );
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(!guardando, onCerrar);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setError(null);
    const prob = errorDeMonto(montoTexto);
    if (prob) {
      setError(prob);
      return;
    }
    if (medio === "credito" && !creditCardId) {
      setError("Selecciona una tarjeta de crédito.");
      return;
    }
    if (medio === "cuenta" && cuentas.length > 0 && !cuentaId) {
      setError("Selecciona la cuenta de pago.");
      return;
    }
    setGuardando(true);
    try {
      const cuentaElegida = cuentas.find(c => c.id === cuentaId);
      const metodoFinal: MetodoPagoTransaccion =
        medio === "credito" ? "credito" : (cuentaElegida?.metodo_pago ?? (rec.metodo_pago === "efectivo" ? "efectivo" : "tarjeta"));
      await onConfirmar({
        metodo_pago: metodoFinal,
        cuenta_id: medio === "credito" ? null : cuentaId || null,
        credit_card_id: medio === "credito" ? creditCardId : null,
        monto: parsearMonto(montoTexto),
        fecha,
        periodo_cubierto: periodoCubierto,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar el pago.");
    } finally {
      setGuardando(false);
    }
  }

  const esAdelanto = periodoCubierto !== mesVistoISO;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#14251D]/45 backdrop-blur-sm"
      onClick={e => { if (e.target === e.currentTarget && !guardando) onCerrar(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-pagar-recurrente"
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#DCE4DB] bg-white p-5 sm:p-6 shadow-2xl overflow-y-auto overflow-x-hidden max-h-[90dvh]"
      >
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#DCE4DB]">
          <div className="min-w-0">
            <h3 id="titulo-pagar-recurrente" className="text-base font-bold text-[#1C3028] truncate">
              {esAdelanto ? `Adelantar ${rec.nombre}` : `Registrar pago · ${rec.nombre}`}
            </h3>
            <p className="text-xs text-[#5E7165] mt-0.5">
              {esAdelanto
                ? "El gasto se registra en tu cuenta/tarjeta en la fecha real en que pagaste y dejará cubierto el mes elegido."
                : "Elige si lo pagaste con cuenta de débito/efectivo o con tarjeta de crédito."}
            </p>
          </div>
          <button type="button" disabled={guardando} onClick={onCerrar} aria-label="Cerrar" className="shrink-0">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={enviar} className="mt-4 space-y-4">
          <label className="block text-xs font-medium text-[#5E7165]">
            Mes que cubre este pago
            <select
              value={periodoCubierto}
              onChange={e => setPeriodoCubierto(e.target.value)}
              className={campo}
            >
              {opcionesMeses.map(m => (
                <option key={m.iso} value={m.iso} disabled={m.cubierto}>
                  {m.label}{m.cubierto ? " · ya pagado" : ""}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-[#5E7165] min-w-0">
              Monto pagado (MXN)
              <input
                required
                inputMode="decimal"
                value={montoTexto}
                onChange={e => setMontoTexto(e.target.value)}
                className={campo}
              />
            </label>
            <label className="block text-xs font-medium text-[#5E7165] min-w-0">
              Fecha real del pago
              <input
                required
                type="date"
                value={fecha}
                onChange={e => setFecha(e.target.value)}
                className={campo}
              />
            </label>
          </div>

          {tarjetas.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F4F7F2] p-1 border border-[#DCE4DB]">
              <button
                type="button"
                aria-pressed={medio === "cuenta"}
                onClick={() => setMedio("cuenta")}
                className={`min-w-0 py-2 px-2 rounded-xl text-xs font-bold transition-all ${
                  medio === "cuenta"
                    ? "bg-white text-[#1C3028] border border-[#DCE4DB] shadow-sm"
                    : "text-[#5E7165]"
                }`}
              >
                Débito / Efectivo
              </button>
              <button
                type="button"
                aria-pressed={medio === "credito"}
                onClick={() => {
                  setMedio("credito");
                  if (!creditCardId && tarjetas[0]) setCreditCardId(tarjetas[0].id);
                }}
                className={`min-w-0 py-2 px-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                  medio === "credito"
                    ? "bg-[#EDF5EF] text-[#245C42] border border-[#286F50]/30 shadow-sm"
                    : "text-[#5E7165]"
                }`}
              >
                <CreditCard size={14} className="shrink-0" />
                <span className="truncate">Tarjeta crédito</span>
              </button>
            </div>
          )}

          {medio === "credito" ? (
            <label className="block text-xs font-medium text-[#5E7165]">
              Tarjeta de crédito
              <select
                required
                value={creditCardId}
                onChange={e => setCreditCardId(e.target.value)}
                className={campo}
              >
                {tarjetas.map(tc => (
                  <option key={tc.id} value={tc.id}>
                    {tc.name}{tc.last_four ? ` · •••• ${tc.last_four}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="block text-xs font-medium text-[#5E7165]">
              Cuenta de pago
              <select
                required
                value={cuentaId}
                onChange={e => setCuentaId(e.target.value)}
                className={campo}
              >
                {cuentas.map(c => (
                  <option key={c.id} value={c.id}>{c.nombre}</option>
                ))}
              </select>
            </label>
          )}

          {error && <p role="alert" className="rounded-xl bg-[#FCF0ED] p-3 text-xs text-[#AA524A]">{error}</p>}

          <button type="submit" disabled={guardando} className="finance-action-primary w-full">
            {guardando ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
            {guardando ? "Registrando…" : esAdelanto ? `Confirmar adelanto (${etiquetaMesISO(periodoCubierto)})` : "Confirmar pago"}
          </button>
        </form>
      </div>
    </div>
  );
}
