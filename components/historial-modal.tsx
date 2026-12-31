"use client";

import { useState } from "react";
import { Search, X, Loader2, ArrowUpRight, ArrowDownRight, ArrowRightLeft, SlidersHorizontal, Check, Trash2 } from "lucide-react";
import { actualizarTransferencia, eliminarTransferencia } from "@/app/dashboard/actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatearFechaCorta } from "@/lib/dates";
import { errorDeMonto, formatearMonto, parsearMonto } from "@/lib/format";
import type { Categoria, Cliente, MetodoPagoTransaccion, TransaccionConCategoria, Transferencia } from "@/lib/types";
import { useHistorySearch } from "./finance/use-ledger-search";
import { NATURALEZAS, NOMBRES_NATURALEZA, type CuentaFinanciera } from "@/lib/finance/types";
import type { TarjetaCreditoResumen } from "@/lib/finance/credit-cards";
import { naturalezaDe, signoMovimiento } from "@/lib/finance/ledger";
import type { FiltrosLibro } from "@/lib/dashboard/ledger";
import { TransactionCaptureModal } from "./transaction-capture-modal";

interface Props {
  abierto: boolean;
  onCerrar: () => void;
  cuentas?: CuentaFinanciera[];
  tarjetas?: TarjetaCreditoResumen[];
  categorias?: Categoria[];
  clientes?: Cliente[];
  inicial?: FiltrosLibro;
  onCambio?: () => void;
}

const NOMBRE_METODO: Record<MetodoPagoTransaccion, string> = {
  tarjeta: "Tarjeta",
  efectivo: "Efectivo",
  credito: "Crédito",
};

export function HistorialModal({ abierto, onCerrar, cuentas = [], tarjetas = [], categorias = [], clientes = [], inicial = {}, onCambio }: Props) {
  const [editando, setEditando] = useState<TransaccionConCategoria | null>(null);
  const [editandoTraspaso, setEditandoTraspaso] = useState<Transferencia | null>(null);
  const [mostrarFiltros, setMostrarFiltros] = useState(
    Boolean(inicial.desde || inicial.hasta || inicial.cuentaId || inicial.categoriaId || inicial.naturaleza || inicial.soloRevision),
  );
  const [version, setVersion] = useState(0);

  const {
    busqueda, setBusqueda, tipo, setTipo, metodo, setMetodo, cargando, cargandoMas, error,
    totalGeneral, hayMas, items, cargarMas,
    cuentaId, setCuentaId, categoriaId, setCategoriaId, naturaleza, setNaturaleza, desde, setDesde, hasta, setHasta, soloRevision, setSoloRevision,
  } = useHistorySearch(abierto, onCerrar, inicial, version, !editando && !editandoTraspaso);

  const filtrosActivos = [
    tipo !== "todos",
    metodo !== "todos",
    Boolean(cuentaId),
    Boolean(categoriaId),
    Boolean(naturaleza),
    Boolean(desde),
    Boolean(hasta),
    soloRevision,
  ].filter(Boolean).length;

  if (!abierto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#14251D]/45 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-historial"
        className="w-full max-w-3xl rounded-t-3xl sm:rounded-3xl border border-[#DCE4DB] bg-white p-5 sm:p-6 shadow-2xl max-h-[92dvh] flex flex-col"
      >
        <div className="flex items-center justify-between pb-3.5 border-b border-[#DCE4DB]">
          <h2 id="titulo-historial" className="text-base font-bold text-[#1C3028] flex items-center gap-2">
            <Search className="h-4 w-4 text-[#286F50]" /> Historial Completo
          </h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="rounded-xl p-1.5 text-[#5E7165] hover:bg-[#F4F7F2] hover:text-[#1C3028] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#5E7165]" />
              <input
                autoFocus
                aria-label="Buscar en el historial"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por descripción, categoría o cliente..."
                className="w-full rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] pl-10 pr-4 py-2.5 text-xs text-[#1C3028] placeholder:text-[#7A897D] focus:border-[#286F50] focus:outline-none transition-colors"
              />
            </div>
            <button
              type="button"
              onClick={() => setMostrarFiltros(v => !v)}
              aria-expanded={mostrarFiltros}
              className={`finance-action !min-h-[42px] shrink-0 ${mostrarFiltros || filtrosActivos > 0 ? "!bg-[#EDF5EF] !border-[#286F50]/40" : ""}`}
            >
              <SlidersHorizontal size={15} />
              <span>Filtros</span>
              {filtrosActivos > 0 && <span className="review-count">{filtrosActivos}</span>}
            </button>
          </div>

          {mostrarFiltros && (
            <div className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-3 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <label className="text-[11px] text-[#5E7165] min-w-0">
                  Desde
                  <input aria-label="Fecha inicial" type="date" value={desde} onChange={e => setDesde(e.target.value)} className="mt-1 w-full min-w-0 max-w-full rounded-xl border border-[#DCE4DB] bg-white p-2 text-xs" />
                </label>
                <label className="text-[11px] text-[#5E7165] min-w-0">
                  Hasta
                  <input aria-label="Fecha final" type="date" value={hasta} onChange={e => setHasta(e.target.value)} className="mt-1 w-full min-w-0 max-w-full rounded-xl border border-[#DCE4DB] bg-white p-2 text-xs" />
                </label>
                <label className="text-[11px] text-[#5E7165] min-w-0">
                  Cuenta / Tarjeta
                  <select aria-label="Filtrar cuenta" value={cuentaId} onChange={e => setCuentaId(e.target.value)} className="mt-1 w-full min-w-0 max-w-full rounded-xl border border-[#DCE4DB] bg-white p-2 text-xs">
                    <option value="">Todas</option>
                    {cuentas.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    {tarjetas.map(tc => <option key={tc.id} value={tc.id}>{tc.name}</option>)}
                  </select>
                </label>
                <label className="text-[11px] text-[#5E7165] min-w-0">
                  Categoría
                  <select aria-label="Filtrar categoría" value={categoriaId} onChange={e => setCategoriaId(e.target.value)} className="mt-1 w-full min-w-0 max-w-full rounded-xl border border-[#DCE4DB] bg-white p-2 text-xs">
                    <option value="">Todas</option>
                    {categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <select aria-label="Naturaleza del movimiento" value={naturaleza} onChange={e => setNaturaleza(e.target.value as typeof naturaleza)} className="rounded-xl border border-[#DCE4DB] bg-white p-2 text-xs">
                  <option value="">Todos los movimientos</option>
                  {NATURALEZAS.map(n => <option key={n} value={n}>{NOMBRES_NATURALEZA[n]}</option>)}
                </select>
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={soloRevision} onChange={e => setSoloRevision(e.target.checked)} />
                  Solo pendientes de revisión
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="flex rounded-xl bg-white p-1 border border-[#DCE4DB] text-xs font-bold">
                  {(["todos", "egreso", "ingreso"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTipo(t)}
                      className={`px-3 py-1 rounded-lg transition-all ${
                        tipo === t
                          ? "bg-[#E8EEE7] text-[#1C3028] shadow-sm"
                          : "text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      {t === "todos" ? "Todos" : t === "egreso" ? "Gastos" : "Ingresos"}
                    </button>
                  ))}
                </div>

                <div className="flex rounded-xl bg-white p-1 border border-[#DCE4DB] text-xs font-bold">
                  {(["todos", "tarjeta", "efectivo"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMetodo(m)}
                      className={`px-3 py-1 rounded-lg transition-all ${
                        metodo === m
                          ? "bg-[#E8EEE7] text-[#1C3028] shadow-sm"
                          : "text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      {m === "todos" ? "Cuentas" : m === "tarjeta" ? "Tarjeta" : "Efectivo"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <p className="mt-2.5 text-[11px] text-[#7A897D]">
          {cargando ? "Buscando…" : `${items.length} de ${totalGeneral} movimientos`}
        </p>

        <div className="mt-2 flex-1 overflow-y-auto space-y-1.5 pr-1">
          {error && (
            <p className="rounded-xl bg-[#FCF0ED] border border-rose-500/20 px-3 py-2 text-xs text-[#AA524A]">{error}</p>
          )}
          {cargando && items.length === 0 && (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-[#7A897D]" />
            </div>
          )}
          {!cargando && items.length === 0 && !error && (
            <p className="py-8 text-center text-xs text-[#7A897D]">No hay movimientos con esos filtros.</p>
          )}
          {items.map((item) => {
            if (item.clase === "transferencia") {
              const t = item.data;
              return (
                <button
                  type="button"
                  key={`${item.key}-${version}`}
                  onClick={() => setEditandoTraspaso(t)}
                  className="w-full text-left flex items-center justify-between p-2.5 rounded-2xl bg-[#F7F9F5] border border-[#DCE4DB] hover:border-[#286F50]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border bg-indigo-500/10 border-indigo-500/20 text-[#62688B]">
                      <ArrowRightLeft className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#263D33] truncate">
                        Traspaso: {cuentas.find(c => c.id === t.cuenta_origen_id)?.nombre || NOMBRE_METODO[t.origen]} → {cuentas.find(c => c.id === t.cuenta_destino_id)?.nombre || NOMBRE_METODO[t.destino]}
                      </p>
                      <p className="text-[11px] text-[#7A897D] truncate">
                        {formatearFechaCorta(t.fecha)}
                        {t.descripcion ? ` · ${t.descripcion}` : ""}
                        {" · Toca para editar o quitar"}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold tabular-nums shrink-0 pl-2 text-[#62688B] money-value">
                    {formatearMonto(t.monto)}
                  </span>
                </button>
              );
            }

            const t = item.data;
            const n = naturalezaDe(t);
            const esTraspaso = n === "traspaso";
            const esIngreso = signoMovimiento(t) > 0;
            return (
              <button
                type="button"
                key={`${item.key}-${version}`}
                onClick={() => setEditando(t)}
                className="w-full text-left flex items-center justify-between p-2.5 rounded-2xl bg-[#F7F9F5] border border-[#DCE4DB] hover:border-[#286F50]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                      esTraspaso
                        ? "bg-indigo-500/10 border-indigo-500/20 text-[#62688B]"
                        : esIngreso
                          ? "bg-emerald-500/10 border-emerald-500/20 text-[#286F50]"
                          : "bg-rose-500/10 border-rose-500/20 text-[#AA524A]"
                    }`}
                  >
                    {esTraspaso ? <ArrowRightLeft className="h-4 w-4" /> : esIngreso ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#263D33] truncate">
                      {t.categoria?.nombre ?? "Sin categoría"}
                      {t.cliente?.nombre ? ` · ${t.cliente.nombre}` : ""}
                      {t.requiere_revision && <span className="ml-2 text-[#A66E31]">Por revisar</span>}
                    </p>
                    <p className="text-[11px] text-[#7A897D] truncate">
                      {formatearFechaCorta(t.fecha)}
                      {t.descripcion ? ` · ${t.descripcion}` : ""}
                      {` · ${cuentas.find(c => c.id === t.cuenta_id)?.nombre || (t.metodo_pago === "efectivo" ? "Efectivo" : "Tarjeta")}`}
                      {n !== "egreso" && n !== "ingreso" ? ` · ${NOMBRES_NATURALEZA[n]}` : ""}
                      {!!t.etiquetas?.length && ` · ${t.etiquetas.join(", ")}`}
                    </p>
                  </div>
                </div>
                <span className={`text-xs font-bold tabular-nums shrink-0 pl-2 money-value ${esTraspaso ? "text-[#62688B]" : esIngreso ? "text-[#286F50]" : "text-[#1C3028]"}`}>
                  {esTraspaso ? "↔ " : esIngreso ? "+" : "−"}
                  {formatearMonto(t.monto)}
                </span>
              </button>
            );
          })}
          {hayMas && (
            <div className="pt-2 pb-1 text-center">
              <button
                type="button"
                onClick={cargarMas}
                disabled={cargandoMas}
                className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-[#E8EEE7] border border-[#DCE4DB] text-xs font-bold text-[#263D33] hover:text-[#1C3028] transition-all disabled:opacity-50 shadow-sm"
              >
                {cargandoMas && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {cargandoMas ? "Cargando más..." : "Cargar más movimientos"}
              </button>
            </div>
          )}
        </div>
      </div>

      {editando && (
        <TransactionCaptureModal
          abierto
          categorias={categorias}
          clientes={clientes}
          cuentas={cuentas}
          tarjetas={tarjetas}
          transaccionEditar={editando}
          onCerrar={() => setEditando(null)}
          onEnviar={() => {}}
          onGuardado={() => {
            setVersion(v => v + 1);
            setEditando(null);
            onCambio?.();
          }}
        />
      )}

      {editandoTraspaso && (
        <EditarTraspasoModal
          traspaso={editandoTraspaso}
          cuentas={cuentas}
          onCerrar={() => setEditandoTraspaso(null)}
          onGuardado={() => {
            setVersion(v => v + 1);
            setEditandoTraspaso(null);
            onCambio?.();
          }}
        />
      )}
    </div>
  );
}

function EditarTraspasoModal({
  traspaso,
  cuentas,
  onCerrar,
  onGuardado,
}: {
  traspaso: Transferencia;
  cuentas: CuentaFinanciera[];
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const activas = cuentas.filter(c => !c.archivada || c.id === traspaso.cuenta_origen_id || c.id === traspaso.cuenta_destino_id);
  const [origenId, setOrigenId] = useState(traspaso.cuenta_origen_id || activas[0]?.id || "");
  const [destinoId, setDestinoId] = useState(traspaso.cuenta_destino_id || activas[1]?.id || "");
  const [monto, setMonto] = useState(String(traspaso.monto));
  const [fecha, setFecha] = useState(traspaso.fecha);
  const [descripcion, setDescripcion] = useState(traspaso.descripcion || "");
  const [guardando, setGuardando] = useState(false);
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const a = cuentas.find(c => c.id === origenId);
      const b = cuentas.find(c => c.id === destinoId);
      if (!a || !b || a.id === b.id) throw new Error("Selecciona dos cuentas distintas.");
      const problema = errorDeMonto(monto);
      if (problema) throw new Error(problema);
      await actualizarTransferencia(traspaso.id, {
        cuenta_origen_id: a.id,
        cuenta_destino_id: b.id,
        origen: a.metodo_pago,
        destino: b.metodo_pago,
        monto: parsearMonto(monto),
        fecha,
        descripcion: descripcion.trim() || null,
      });
      onGuardado();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar el traspaso.");
    } finally {
      setGuardando(false);
    }
  }

  async function borrar() {
    setGuardando(true);
    try {
      await eliminarTransferencia(traspaso.id);
      setConfirmarBorrar(false);
      onGuardado();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo quitar el traspaso.");
      setConfirmarBorrar(false);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#14251D]/45 sm:p-4"
        onClick={e => { if (e.target === e.currentTarget && !guardando) onCerrar(); }}
      >
        <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#DCE4DB] bg-white p-5 sm:p-6 shadow-2xl overflow-x-hidden">
          <div className="flex items-center justify-between pb-3 border-b border-[#DCE4DB]">
            <h3 className="text-sm font-bold text-[#1C3028]">Editar traspaso</h3>
            <button type="button" disabled={guardando} onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
          </div>
          <form onSubmit={guardar} className="mt-4 space-y-3.5">
            {activas.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs font-medium text-[#5E7165] min-w-0">
                  Desde
                  <select value={origenId} onChange={e => setOrigenId(e.target.value)} className="mt-1 w-full min-w-0 rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] p-2.5 text-sm">
                    {activas.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                </label>
                <label className="text-xs font-medium text-[#5E7165] min-w-0">
                  Hacia
                  <select value={destinoId} onChange={e => setDestinoId(e.target.value)} className="mt-1 w-full min-w-0 rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] p-2.5 text-sm">
                    {activas.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                </label>
              </div>
            )}
            <label className="block text-xs font-medium text-[#5E7165]">
              Importe MXN
              <input required inputMode="decimal" value={monto} onChange={e => setMonto(e.target.value)} className="mt-1 w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] p-2.5 text-sm" />
            </label>
            <label className="block text-xs font-medium text-[#5E7165]">
              Fecha
              <input required type="date" value={fecha} onChange={e => setFecha(e.target.value)} className="mt-1 w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] p-2.5 text-sm" />
            </label>
            <label className="block text-xs font-medium text-[#5E7165]">
              Descripción
              <input value={descripcion} onChange={e => setDescripcion(e.target.value)} className="mt-1 w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] p-2.5 text-sm" />
            </label>
            {error && <p role="alert" className="rounded-xl bg-[#FCF0ED] p-3 text-xs text-[#AA524A]">{error}</p>}
            <div className="flex gap-2.5 pt-1">
              <button type="submit" disabled={guardando} className="finance-action-primary flex-1">
                {guardando ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                Guardar cambios
              </button>
              <button type="button" disabled={guardando} aria-label="Quitar traspaso" onClick={() => setConfirmarBorrar(true)} className="finance-action !text-[#AA524A]">
                <Trash2 size={15} />
              </button>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        abierto={confirmarBorrar}
        titulo="Quitar traspaso"
        descripcion="¿Quitar este traspaso del historial?"
        confirmarTexto="Sí, quitar"
        variante="danger"
        cargando={guardando}
        onCancelar={() => setConfirmarBorrar(false)}
        onConfirmar={borrar}
      />
    </>
  );
}
