"use client";

import { useEffect, useMemo, useRef, useState, useId } from "react";
import { ArrowRightLeft, Check, ChevronDown, CreditCard, Loader2, Plus, Sparkles, Trash2, X } from "lucide-react";
import { actualizarTransaccion, crearCategoria, crearCategoriasBasicas, crearCliente, crearTransaccion, eliminarTransaccion, obtenerDeudasPendientes, restaurarTransaccion } from "@/app/dashboard/actions";
import { CategoryManagerModal } from "../category-manager-modal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { DashboardToast, RegistrarMovimiento } from "@/components/dashboard/use-dashboard-data";
import { hoyISOEnMexico, nombreDelMes } from "@/lib/dates";
import { errorDeMonto, formatearMonto, parsearMonto } from "@/lib/format";
import { naturalezaDe } from "@/lib/finance/ledger";
import { sugerirCategoria } from "@/lib/finance/classification";
import { sePuedeAdelantar } from "@/lib/finance/optimistic";
import { NATURALEZAS, NOMBRES_NATURALEZA, type CuentaFinanciera, type NaturalezaMovimiento } from "@/lib/finance/types";
import type { TarjetaCreditoResumen } from "@/lib/finance/credit-cards";
import type { Categoria, Cliente, TransaccionConCategoria } from "@/lib/types";
import { useEscapeKey } from "@/lib/use-escape-key";
import { destinoDelGasto, etiquetasConDestino, ETIQUETAS_DESTINO, DESTINOS_GASTO, NOMBRES_DESTINO, type DestinoGasto } from "@/lib/finance/spending";

const campo = "mt-1 w-full min-w-0 max-w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5 text-sm focus:outline-none focus:border-[#286F50]";

const MODOS_PRINCIPALES: { id: NaturalezaMovimiento; label: string }[] = [
  { id: "egreso", label: "Gasto" },
  { id: "ingreso", label: "Ingreso" },
  { id: "traspaso", label: "Traspaso" },
];

const NOMBRE_CORTO: Partial<Record<NaturalezaMovimiento, string>> = { egreso: "Gasto", ingreso: "Ingreso", traspaso: "Traspaso" };

const MODOS_AVANZADOS = NATURALEZAS.filter(
  n => n !== "egreso" && n !== "ingreso" && n !== "traspaso",
);

export interface ValoresInicialesMovimiento {
  naturaleza?: NaturalezaMovimiento;
  monto?: string;
  descripcion?: string;
  categoriaId?: string;
  cuentaId?: string;
  creditCardId?: string;
  paraQuien?: DestinoGasto;
}

interface Props {
  categorias: Categoria[];
  clientes: Cliente[];
  cuentas: CuentaFinanciera[];
  tarjetas?: TarjetaCreditoResumen[];
  transaccion?: TransaccionConCategoria | null;
  valoresIniciales?: ValoresInicialesMovimiento;
  onCerrar: () => void;
  onGuardado?: (aviso?: DashboardToast) => void;
  /** Con él, un gasto o ingreso nuevo se ve al instante y el formulario solo vuelve si no se pudo guardar. */
  onRegistrar?: RegistrarMovimiento;
  oculto?: boolean;
}

export function AccountTransactionForm({
  categorias,
  clientes,
  cuentas,
  tarjetas = [],
  transaccion: t,
  valoresIniciales,
  onCerrar,
  onGuardado,
  onRegistrar,
  oculto = false,
}: Props) {
  const cuentasActivas = useMemo(() => cuentas.filter(c => !c.archivada), [cuentas]);
  const cuentaPrincipalDefault = useMemo(
    () => cuentasActivas.find(c => c.codigo === "principal")?.id || cuentasActivas[0]?.id || "",
    [cuentasActivas],
  );
  const cuentaAhorroDefault = useMemo(
    () => cuentasActivas.find(c => c.tipo === "ahorro")?.id || cuentasActivas.find(c => c.id !== cuentaPrincipalDefault)?.id || "",
    [cuentasActivas, cuentaPrincipalDefault],
  );

  const naturalezaInicial: NaturalezaMovimiento = t
    ? naturalezaDe(t)
    : valoresIniciales?.naturaleza ?? "egreso";
  const [naturaleza, setNaturaleza] = useState<NaturalezaMovimiento>(naturalezaInicial);
  const [mostrarOtrosTipos, setMostrarOtrosTipos] = useState(
    !["egreso", "ingreso", "traspaso"].includes(naturalezaInicial),
  );
  const [categoriaId, setCategoriaId] = useState(t?.categoria_id || valoresIniciales?.categoriaId || "");
  const [sugeridaAuto, setSugeridaAuto] = useState(false);
  const [descripcion, setDescripcion] = useState(t?.descripcion || valoresIniciales?.descripcion || "");
  const [monto, setMonto] = useState(t ? String(t.monto) : valoresIniciales?.monto ?? "");
  const tarjetasActivas = useMemo(() => tarjetas.filter(c => !c.archived), [tarjetas]);
  const [medioPago, setMedioPago] = useState<"cuenta" | "credito">(
    (t?.credit_card_id && naturalezaInicial !== "credit_card_payment") || valoresIniciales?.creditCardId
      ? "credito"
      : "cuenta",
  );
  const [creditCardId, setCreditCardId] = useState(
    t?.credit_card_id || valoresIniciales?.creditCardId || tarjetasActivas[0]?.id || "",
  );
  const [conMsi, setConMsi] = useState(false);
  const [mesesMsi, setMesesMsi] = useState(6);

  const [cuentaId, setCuentaId] = useState(
    t?.cuenta_id ||
      valoresIniciales?.cuentaId ||
      cuentas.find(c => c.codigo === (t?.metodo_pago === "efectivo" ? "efectivo" : "principal"))?.id ||
      cuentaPrincipalDefault,
  );
  const [destino, setDestino] = useState(t?.cuenta_destino_id || cuentaAhorroDefault);
  const [fecha, setFecha] = useState(t?.fecha || hoyISOEnMexico());
  const [clienteId, setClienteId] = useState(t?.cliente_id || "");
  const [clienteNuevo, setClienteNuevo] = useState("");
  const [etiquetasTexto, setEtiquetasTexto] = useState(() =>
    (t?.etiquetas ?? []).filter(e => !Object.values(ETIQUETAS_DESTINO).includes(e)).join(", "),
  );
  const [paraQuien, setParaQuien] = useState<DestinoGasto>(
    t ? destinoDelGasto(t) : valoresIniciales?.paraQuien ?? "personal",
  );
  const [revision, setRevision] = useState(Boolean(t?.requiere_revision));
  const [motivo, setMotivo] = useState(t?.motivo_revision || "");
  const [prestamos, setPrestamos] = useState<Awaited<ReturnType<typeof obtenerDeudasPendientes>>>([]);
  const [prestamo, setPrestamo] = useState(t?.movimiento_relacionado_id || "");
  const [soloNeto, setSoloNeto] = useState(t?.interes_bruto == null);
  const [bruto, setBruto] = useState(t?.interes_bruto == null ? "" : String(t.interes_bruto));
  const [impuesto, setImpuesto] = useState(t?.impuesto_retenido == null ? "" : String(t.impuesto_retenido));
  // Mientras uno se guarda oculto puede haber otro abierto: cada formulario necesita sus propios identificadores.
  const idBase = useId();
  const idTitulo = `movimiento-titulo-${idBase}`;
  const idCategoriaCampo = `movimiento-categoria-${idBase}`;
  const idAvisoFecha = `movimiento-aviso-fecha-${idBase}`;
  const [guardando, setGuardando] = useState(false);
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoriasAbiertas, setCategoriasAbiertas] = useState(false);
  const [extras, setExtras] = useState<Categoria[]>([]);

  const manual = useRef(Boolean(t || valoresIniciales?.categoriaId));
  const solicitud = useRef({ payload: "", id: crypto.randomUUID() });
  const alerta = useRef<HTMLParagraphElement>(null);
  // Al volver tras un fallo, el diálogo reaparece desde arriba y el motivo está al final.
  useEffect(() => { if (error) alerta.current?.scrollIntoView({ block: "nearest" }); }, [error, oculto]);

  useEffect(() => {
    if (naturaleza !== "pago_deuda") return;
    let vigente = true;
    obtenerDeudasPendientes()
      .then(r => { if (vigente) setPrestamos(r); })
      .catch(e => { if (vigente) setError(e instanceof Error ? e.message : "No se pudieron cargar los préstamos."); });
    return () => { vigente = false; };
  }, [naturaleza]);

  useEffect(() => {
    if (naturaleza === "traspaso" && (!destino || destino === cuentaId)) {
      const alternativa = cuentasActivas.find(c => c.id !== cuentaId)?.id || "";
      setDestino(alternativa);
    }
  }, [naturaleza, cuentaId, destino, cuentasActivas]);

  const todas = useMemo(
    () => [...categorias, ...extras.filter(c => !categorias.some(x => x.id === c.id))],
    [categorias, extras],
  );
  const tipo = ["ingreso", "apoyo", "rendimiento", "reembolso", "financiacion", "ajuste_entrada", "ingreso_pendiente"].includes(naturaleza)
    ? "ingreso"
    : "egreso";
  const opciones = useMemo(
    () => todas.filter(c => (!c.archivada || c.id === categoriaId) && (c.tipo === tipo || c.id === categoriaId)),
    [todas, categoriaId, tipo],
  );
  const categoriasRapidas = useMemo(() => {
    const base = opciones.filter(c => !c.naturaleza || c.naturaleza === naturaleza);
    const fuente = base.length > 0 ? base : opciones;
    const primeras = fuente.slice(0, 6);
    if (categoriaId && !primeras.some(c => c.id === categoriaId)) {
      const actual = opciones.find(c => c.id === categoriaId);
      if (actual) return [actual, ...primeras.slice(0, 5)];
    }
    return primeras;
  }, [opciones, naturaleza, categoriaId]);

  useEscapeKey(!categoriasAbiertas && !confirmarEliminar && !guardando && !oculto, onCerrar);

  function cambiarNaturaleza(nueva: NaturalezaMovimiento) {
    setNaturaleza(nueva);
    if (nueva === "egreso_pendiente") setParaQuien("sin_clasificar");
    if (!["egreso", "reembolso", "egreso_pendiente"].includes(nueva)) {
      setMedioPago("cuenta");
      setConMsi(false);
    }
    setCategoriaId("");
    setSugeridaAuto(false);
    manual.current = false;
  }

  function seleccionarCategoria(id: string) {
    setCategoriaId(id);
    setSugeridaAuto(false);
    manual.current = Boolean(id);
    const categoria = todas.find(c => c.id === id);
    if (categoria?.naturaleza) setNaturaleza(categoria.naturaleza);
    if (categoria?.nombre === "Salidas en pareja") setParaQuien("pareja");
    else if (categoria?.naturaleza === "egreso_pendiente") setParaQuien("sin_clasificar");
    else if (categoria?.nombre === "Familia y regalos") setParaQuien("otros");
  }

  function concepto(valor: string) {
    setDescripcion(valor);
    if (!manual.current && (naturaleza === "egreso" || naturaleza === "ingreso")) {
      const sugerida = sugerirCategoria(valor, todas, tipo);
      setCategoriaId(sugerida?.id || "");
      setSugeridaAuto(Boolean(sugerida?.id));
      if (sugerida?.naturaleza) setNaturaleza(sugerida.naturaleza);
      if (sugerida?.nombre === "Salidas en pareja") setParaQuien("pareja");
    }
  }

  function intercambiarCuentas() {
    if (!destino) return;
    const prevOrigen = cuentaId;
    setCuentaId(destino);
    setDestino(prevOrigen);
  }

  async function empezarConBasicas() {
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const nuevas = await crearCategoriasBasicas();
      setExtras(nuevas);
      // El concepto ya escrito puede coincidir con una de las nuevas.
      if (naturaleza === "egreso" || naturaleza === "ingreso") {
        const sugerida = sugerirCategoria(descripcion, nuevas, tipo);
        if (sugerida) { setCategoriaId(sugerida.id); setSugeridaAuto(true); }
      }
      onGuardado?.({ texto: "Categorías básicas creadas. Puedes renombrarlas o archivarlas cuando quieras." });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron crear las categorías.");
    } finally {
      setGuardando(false);
    }
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const esPagoTarjeta = naturaleza === "credit_card_payment";
      const usaTarjetaCredito =
        !esPagoTarjeta &&
        medioPago === "credito" &&
        ["egreso", "reembolso", "egreso_pendiente"].includes(naturaleza);
      const cuenta = cuentas.find(c => c.id === cuentaId);
      const tarjetaElegida = tarjetas.find(c => c.id === creditCardId);
      if (esPagoTarjeta) {
        if (!cuenta) throw new Error("Selecciona la cuenta desde donde pagas.");
        if (!tarjetaElegida) throw new Error("Selecciona la tarjeta de crédito.");
      } else if (usaTarjetaCredito) {
        if (!tarjetaElegida) throw new Error("Selecciona una tarjeta de crédito.");
      } else if (!cuenta) {
        throw new Error("Selecciona una cuenta.");
      }
      // Se valida antes de crear categorías o clientes, para no dejar registros sueltos si el monto está mal.
      const conDesglose = naturaleza === "rendimiento" && !soloNeto;
      const problema = conDesglose ? errorDeMonto(bruto) ?? errorDeMonto(impuesto, { permitirCero: true }) : errorDeMonto(monto);
      if (problema) throw new Error(problema);
      const msiTotal = !t && usaTarjetaCredito && naturaleza === "egreso" && conMsi ? Math.trunc(mesesMsi) : null;
      if (msiTotal !== null && (!Number.isInteger(msiTotal) || msiTotal < 2 || msiTotal > 60)) {
        throw new Error("Los meses sin intereses deben estar entre 2 y 60.");
      }
      let idCategoria = categoriaId;
      if (!idCategoria && !["ingreso", "egreso"].includes(naturaleza)) {
        const existente = todas.find(c => c.naturaleza === naturaleza && !c.archivada);
        idCategoria =
          existente?.id ||
          (await crearCategoria({
            nombre: NOMBRES_NATURALEZA[naturaleza],
            tipo,
            grupo: tipo === "egreso" ? "variable" : null,
            naturaleza,
            familia: "Movimientos financieros",
          })).id;
      }
      if (!idCategoria) throw new Error("Selecciona una categoría o escribe un concepto con una regla conocida.");
      let cli = naturaleza === "ingreso" ? clienteId || null : null;
      let clienteElegido = clientes.find(c => c.id === cli) ?? null;
      if (naturaleza === "ingreso" && !cli && clienteNuevo.trim()) {
        clienteElegido = await crearCliente(clienteNuevo.trim());
        cli = clienteElegido.id;
      }
      const importe =
        conDesglose
          ? Math.round((parsearMonto(bruto) - parsearMonto(impuesto)) * 100) / 100
          : parsearMonto(monto);
      const listaEtiquetas = etiquetasTexto
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
      const payload = {
        categoria_id: idCategoria,
        monto: importe,
        descripcion: descripcion.trim() || null,
        fecha,
        naturaleza,
        cuenta_id: usaTarjetaCredito ? null : cuentaId,
        cuenta_destino_id: naturaleza === "traspaso" ? destino : null,
        credit_card_id: usaTarjetaCredito || esPagoTarjeta ? (tarjetaElegida?.id ?? null) : null,
        ...(msiTotal ? { installments_total: msiTotal } : {}),
        metodo_pago: usaTarjetaCredito ? ("credito" as const) : (cuenta?.metodo_pago ?? "tarjeta"),
        cliente_id: cli,
        etiquetas: ["egreso", "egreso_pendiente"].includes(naturaleza)
          ? etiquetasConDestino(listaEtiquetas, paraQuien)
          : listaEtiquetas,
        requiere_revision: revision,
        motivo_revision: revision ? motivo.trim() : null,
        interes_bruto: naturaleza === "rendimiento" && !soloNeto ? parsearMonto(bruto) : null,
        impuesto_retenido: naturaleza === "rendimiento" && !soloNeto ? parsearMonto(impuesto) : null,
      };
      const relacionado = naturaleza === "pago_deuda" ? prestamo || null : t?.movimiento_relacionado_id || null;
      const huella = JSON.stringify({ ...payload, movimiento_relacionado_id: relacionado });
      if (solicitud.current.payload !== huella) solicitud.current = { payload: huella, id: crypto.randomUUID() };
      if (t) {
        await actualizarTransaccion(t.id, { ...payload, movimiento_relacionado_id: relacionado });
      } else {
        const nuevo = { ...payload, movimiento_relacionado_id: relacionado, clave_solicitud: solicitud.current.id };
        const categoria = todas.find(c => c.id === idCategoria);
        if (onRegistrar && categoria && sePuedeAdelantar(naturaleza, payload.credit_card_id, msiTotal)) {
          await onRegistrar(nuevo, { categoria, cliente: clienteElegido });
        } else {
          await crearTransaccion(nuevo);
        }
      }
      const mesGuardado = fecha.slice(0, 7) === hoyISOEnMexico().slice(0, 7) ? "" : ` en ${nombreDelMes(Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)))}`;
      const sufijoMsi = msiTotal ? ` (${msiTotal} MSI)` : "";
      onGuardado?.({ texto: t ? "Cambios guardados." : `${NOMBRE_CORTO[naturaleza] ?? "Movimiento"} de ${formatearMonto(importe)}${sufijoMsi} registrado${mesGuardado}.` });
      onCerrar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  }

  async function ejecutarEliminacion() {
    if (!t) return;
    setGuardando(true);
    try {
      await eliminarTransaccion(t.id);
      setConfirmarEliminar(false);
      onGuardado?.({
        texto: "Movimiento quitado.",
        tipo: "info",
        accion: {
          etiqueta: "Deshacer",
          ejecutar: () => {
            restaurarTransaccion(t.id)
              .then(() => onGuardado({ texto: "Movimiento restaurado." }))
              .catch(e => onGuardado({ texto: e instanceof Error ? e.message : "No se pudo restaurar.", tipo: "error" }));
          },
        },
      });
      onCerrar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo quitar.");
      setConfirmarEliminar(false);
    } finally {
      setGuardando(false);
    }
  }

  const hoy = hoyISOEnMexico();
  const avisoFecha =
    fecha > hoy && !t
      ? fecha.slice(0, 7) === hoy.slice(0, 7)
        ? "Es una fecha futura: se contará desde ahora en el saldo de este mes."
        : "Es de otro mes: no cambiará tu saldo hasta entonces."
      : null;

  const textoBotonGuardar = t
    ? "Guardar cambios"
    : naturaleza === "egreso"
      ? "Guardar gasto"
      : naturaleza === "ingreso"
        ? "Guardar ingreso"
        : naturaleza === "traspaso"
          ? "Guardar traspaso"
          : "Guardar movimiento";

  const campoFecha = (
    <label className="block text-xs font-medium text-[#5E7165]">
      Fecha
      <input required type="date" min="2000-01-01" max="2100-12-31" value={fecha} onChange={e => setFecha(e.target.value)} aria-describedby={avisoFecha ? idAvisoFecha : undefined} className={campo} />
      {avisoFecha && <span id={idAvisoFecha} className="mt-1 block text-[11px] text-[#A66E31]">{avisoFecha}</span>}
    </label>
  );

  return (
    <>
      <div
        className={`fixed inset-0 z-50 ${oculto ? "hidden" : "flex"} items-end sm:items-center justify-center bg-[#14251D]/45 backdrop-blur-sm sm:p-4`}
        onClick={e => {
          if (e.target === e.currentTarget && !guardando) onCerrar();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={idTitulo}
          className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-[#DCE4DB]"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#DCE4DB]">
            <h3 className="text-base font-bold text-[#1C3028]" id={idTitulo}>
              {t ? "Editar movimiento" : "Registrar movimiento"}
            </h3>
            <button type="button" disabled={guardando} aria-label="Cerrar" onClick={onCerrar}>
              <X size={20} />
            </button>
          </div>

          <form onSubmit={guardar} className="mt-4 space-y-4">
            {/* 1. Selector rápido de 3 modos + otros tipos */}
            <div>
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#F4F7F2] p-1 border border-[#DCE4DB]">
                {MODOS_PRINCIPALES.map(m => {
                  const activo = naturaleza === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={activo}
                      onClick={() => cambiarNaturaleza(m.id)}
                      className={`py-2.5 rounded-xl text-xs font-bold transition-all ${
                        activo
                          ? m.id === "egreso"
                            ? "bg-[#FCF0ED] text-[#AA524A] border border-rose-500/30 shadow-sm"
                            : m.id === "ingreso"
                              ? "bg-[#EDF5EF] text-[#286F50] border border-emerald-500/30 shadow-sm"
                              : "bg-white text-[#1C3028] border border-[#DCE4DB] shadow-sm"
                          : "text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setMostrarOtrosTipos(v => !v)}
                  aria-expanded={mostrarOtrosTipos}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5E7165] hover:text-[#286F50]"
                >
                  <span>Otros tipos</span>
                  <ChevronDown size={14} className={`transition-transform ${mostrarOtrosTipos ? "rotate-180" : ""}`} />
                </button>
                {!["egreso", "ingreso", "traspaso"].includes(naturaleza) && (
                  <span className="text-[11px] font-semibold text-[#286F50] bg-[#EDF5EF] px-2 py-0.5 rounded-lg">
                    {NOMBRES_NATURALEZA[naturaleza]}
                  </span>
                )}
              </div>

              {mostrarOtrosTipos && (
                <label className="block mt-2 text-xs font-medium text-[#5E7165]">
                  Tipo contable específico
                  <select
                    value={naturaleza}
                    onChange={e => cambiarNaturaleza(e.target.value as NaturalezaMovimiento)}
                    className={campo}
                  >
                    <optgroup label="Principales">
                      {MODOS_PRINCIPALES.map(m => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Otros movimientos">
                      {MODOS_AVANZADOS.map(n => (
                        <option key={n} value={n}>{NOMBRES_NATURALEZA[n]}</option>
                      ))}
                    </optgroup>
                  </select>
                </label>
              )}
            </div>

            {/* 2. Monto protagonista */}
            {naturaleza === "rendimiento" ? (
              <div className="space-y-2.5">
                <label className="flex gap-2 items-center text-xs text-[#5E7165]">
                  <input type="checkbox" checked={soloNeto} onChange={e => setSoloNeto(e.target.checked)} />
                  Solo conozco el neto recibido
                </label>
                {!soloNeto ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs font-medium min-w-0">
                      Interés bruto
                      <input required value={bruto} onChange={e => setBruto(e.target.value)} inputMode="decimal" placeholder="0.00" className={campo} />
                    </label>
                    <label className="text-xs font-medium min-w-0">
                      Retención
                      <input required value={impuesto} onChange={e => setImpuesto(e.target.value)} inputMode="decimal" placeholder="0.00" className={campo} />
                    </label>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] px-4 py-3 focus-within:border-[#286F50]">
                    <span className="block text-[11px] font-medium text-[#5E7165]">Monto neto MXN</span>
                    <div className="mt-1 flex items-center">
                      <span className="text-2xl font-bold text-[#5E7165] mr-2">$</span>
                      <input
                        required
                        value={monto}
                        onChange={e => setMonto(e.target.value)}
                        inputMode="decimal"
                        placeholder="0.00"
                        className="w-full bg-transparent text-3xl font-bold text-[#1C3028] placeholder:text-[#9CA99F] focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <label className="block rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] px-4 py-3 focus-within:border-[#286F50]">
                <span className="block text-[11px] font-medium text-[#5E7165]">Monto MXN</span>
                <div className="mt-1 flex items-center">
                  <span className="text-2xl font-bold text-[#5E7165] mr-2">$</span>
                  <input
                    required
                    autoFocus={!t}
                    value={monto}
                    onChange={e => setMonto(e.target.value)}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    className="w-full bg-transparent text-3xl font-bold text-[#1C3028] placeholder:text-[#9CA99F] focus:outline-none tabular-nums"
                  />
                </div>
              </label>
            )}

            {/* 3. Concepto + categoría inteligente */}
            <label className="block text-xs font-medium text-[#5E7165]">
              ¿En qué fue?
              <input
                value={descripcion}
                onChange={e => concepto(e.target.value)}
                maxLength={500}
                placeholder={
                  naturaleza === "ingreso"
                    ? "Ej. Diseño web, nómina, cliente…"
                    : naturaleza === "traspaso"
                      ? "Ej. Ahorro semanal, retiro cajero…"
                      : "Ej. Gasolina, café, despensa…"
                }
                className={campo}
              />
            </label>

            {naturaleza !== "traspaso" && (
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label htmlFor={idCategoriaCampo} className="text-xs font-medium text-[#5E7165] flex items-center gap-1.5">
                    Categoría
                    {sugeridaAuto && categoriaId && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#EDF5EF] px-1.5 py-0.5 text-[10px] font-semibold text-[#286F50]">
                        <Sparkles size={10} /> Sugerida
                      </span>
                    )}
                  </label>
                  <button
                    type="button"
                    onClick={() => setCategoriasAbiertas(true)}
                    className="text-xs font-semibold text-[#286F50] inline-flex gap-1 items-center hover:underline"
                  >
                    <Plus size={12} /> Nueva
                  </button>
                </div>

                {todas.length === 0 && (
                  <div className="rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] p-3 text-xs text-[#5E7165]">
                    <p>Todavía no tienes categorías. Empieza con comida, transporte, vivienda y otras comunes, o crea las tuyas.</p>
                    <button type="button" disabled={guardando} className="finance-action mt-2" onClick={empezarConBasicas}>
                      Usar categorías básicas
                    </button>
                  </div>
                )}

                {categoriasRapidas.length > 0 && ["egreso", "ingreso"].includes(naturaleza) && (
                  <div className="flex flex-wrap gap-1.5">
                    {categoriasRapidas.map(c => {
                      const seleccionada = categoriaId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={seleccionada}
                          onClick={() => seleccionarCategoria(c.id)}
                          className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                            seleccionada
                              ? "bg-[#286F50] text-white border-[#286F50]"
                              : "bg-[#F7F9F5] text-[#475C50] border-[#DCE4DB] hover:border-[#286F50]"
                          }`}
                        >
                          {c.nombre}
                        </button>
                      );
                    })}
                  </div>
                )}

                <select
                  id={idCategoriaCampo}
                  value={categoriaId}
                  required={["ingreso", "egreso"].includes(naturaleza)}
                  onChange={e => seleccionarCategoria(e.target.value)}
                  className={campo}
                >
                  <option value="">
                    {["ingreso", "egreso"].includes(naturaleza)
                      ? "Selecciona una categoría"
                      : "Automática según el movimiento"}
                  </option>
                  {opciones.map(c => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
              </div>
            )}

            {/* 4. Cuenta(s) y Fecha */}
            {naturaleza === "traspaso" ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
                  <label className="text-xs font-medium text-[#5E7165] min-w-0">
                    Desde
                    <select required value={cuentaId} onChange={e => setCuentaId(e.target.value)} className={campo}>
                      <option value="">Origen</option>
                      {cuentas.filter(c => !c.archivada || c.id === cuentaId).map(c => (
                        <option key={c.id} value={c.id}>{c.nombre}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={intercambiarCuentas}
                    aria-label="Intercambiar cuentas"
                    title="Intercambiar cuentas"
                    className="justify-self-center mb-0.5 flex h-10 w-10 items-center justify-center rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] text-[#5E7165] hover:text-[#286F50]"
                  >
                    <ArrowRightLeft size={15} />
                  </button>
                  <label className="text-xs font-medium text-[#5E7165] min-w-0">
                    Hacia
                    <select required value={destino} onChange={e => setDestino(e.target.value)} className={campo}>
                      <option value="">Destino</option>
                      {cuentasActivas.filter(c => c.id !== cuentaId).map(c => (
                        <option key={c.id} value={c.id}>{c.nombre}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="text-[11px] text-[#5E7165]">Mover dinero entre tus cuentas no cambia tu patrimonio ni cuenta como gasto.</p>
                {campoFecha}
              </div>
            ) : (
              <div className="space-y-3">
                {/* Selector Cuenta normal vs Tarjeta de crédito para gastos/reembolsos */}
                {["egreso", "reembolso", "egreso_pendiente"].includes(naturaleza) && tarjetasActivas.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F4F7F2] p-1 border border-[#DCE4DB]">
                    <button
                      type="button"
                      aria-pressed={medioPago === "cuenta"}
                      onClick={() => {
                        setMedioPago("cuenta");
                        setConMsi(false);
                      }}
                      className={`min-w-0 py-2 px-2 rounded-xl text-xs font-bold leading-tight text-center transition-all ${
                        medioPago === "cuenta"
                          ? "bg-white text-[#1C3028] border border-[#DCE4DB] shadow-sm"
                          : "text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      Débito / Efectivo
                    </button>
                    <button
                      type="button"
                      aria-pressed={medioPago === "credito"}
                      onClick={() => {
                        setMedioPago("credito");
                        if (!creditCardId && tarjetasActivas[0]) setCreditCardId(tarjetasActivas[0].id);
                      }}
                      className={`min-w-0 py-2 px-2 rounded-xl text-xs font-bold leading-tight inline-flex items-center justify-center gap-1.5 transition-all ${
                        medioPago === "credito"
                          ? "bg-[#EDF5EF] text-[#245C42] border border-[#286F50]/30 shadow-sm"
                          : "text-[#5E7165] hover:text-[#1C3028]"
                      }`}
                    >
                      <CreditCard size={14} className="shrink-0" />
                      <span className="truncate">Tarjeta crédito</span>
                    </button>
                  </div>
                )}

                {naturaleza === "credit_card_payment" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-medium text-[#5E7165]">
                      Cuenta de origen
                      <select required value={cuentaId} onChange={e => setCuentaId(e.target.value)} className={campo}>
                        <option value="">Selecciona</option>
                        {cuentas.filter(c => !c.archivada || c.id === cuentaId).map(c => (
                          <option key={c.id} value={c.id}>{c.nombre}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-[#5E7165]">
                      Tarjeta a pagar
                      <select required value={creditCardId} onChange={e => setCreditCardId(e.target.value)} className={campo}>
                        <option value="">Selecciona</option>
                        {tarjetas.filter(c => !c.archived || c.id === creditCardId).map(c => (
                          <option key={c.id} value={c.id}>
                            {c.name}{c.last_four ? ` (•••• ${c.last_four})` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : medioPago === "credito" && ["egreso", "reembolso", "egreso_pendiente"].includes(naturaleza) ? (
                  <div className="space-y-3">
                    <label className="block text-xs font-medium text-[#5E7165]">
                      Tarjeta de crédito
                      <select required value={creditCardId} onChange={e => setCreditCardId(e.target.value)} className={campo}>
                        <option value="">Selecciona una tarjeta</option>
                        {tarjetas.filter(c => !c.archived || c.id === creditCardId).map(c => (
                          <option key={c.id} value={c.id}>
                            {c.name}{c.last_four ? ` · •••• ${c.last_four}` : ""} · Disp. {formatearMonto(c.limiteDisponible)}
                          </option>
                        ))}
                      </select>
                    </label>

                    {!t && naturaleza === "egreso" && (
                      <div className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#1C3028]">Modalidad de pago</span>
                          <div className="flex rounded-lg bg-white p-0.5 border border-[#DCE4DB] text-[11px]">
                            <button
                              type="button"
                              aria-pressed={!conMsi}
                              onClick={() => setConMsi(false)}
                              className={`px-2.5 py-1 rounded-md font-semibold ${!conMsi ? "bg-[#286F50] text-white" : "text-[#5E7165]"}`}
                            >
                              Contado
                            </button>
                            <button
                              type="button"
                              aria-pressed={conMsi}
                              onClick={() => setConMsi(true)}
                              className={`px-2.5 py-1 rounded-md font-semibold ${conMsi ? "bg-[#286F50] text-white" : "text-[#5E7165]"}`}
                            >
                              MSI
                            </button>
                          </div>
                        </div>

                        {conMsi && (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1.5">
                              {[3, 6, 9, 12, 18, 24].map(m => (
                                <button
                                  key={m}
                                  type="button"
                                  aria-pressed={mesesMsi === m}
                                  onClick={() => setMesesMsi(m)}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                                    mesesMsi === m
                                      ? "bg-[#286F50] text-white border-[#286F50]"
                                      : "bg-white text-[#475C50] border-[#DCE4DB] hover:border-[#286F50]"
                                  }`}
                                >
                                  {m} MSI
                                </button>
                              ))}
                              <input
                                type="number"
                                min={2}
                                max={60}
                                aria-label="Número de meses sin intereses"
                                value={mesesMsi}
                                onChange={e => setMesesMsi(Number(e.target.value) || 2)}
                                className="w-16 rounded-lg border border-[#DCE4DB] bg-white px-2 py-1 text-xs font-semibold text-center"
                              />
                            </div>
                            {!Number.isNaN(parsearMonto(monto)) && parsearMonto(monto) > 0 && mesesMsi >= 2 && (
                              <p className="text-[11px] text-[#245C42] font-medium">
                                Se crearán <strong>{mesesMsi} mensualidades</strong> de aprox.{" "}
                                <strong className="money-value">{formatearMonto(parsearMonto(monto) / mesesMsi)}</strong>/mes sin intereses.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <p className="text-[11px] text-[#5E7165]">
                      Cuenta en tus presupuestos y gráficas sin descontar tus cuentas de débito/efectivo.
                    </p>
                  </div>
                ) : (
                  <div>
                    <span className="block text-xs font-medium text-[#5E7165] mb-1.5">Cuenta</span>
                    {cuentasActivas.length <= 4 && !t?.cuenta_id ? (
                      <div className="flex flex-wrap gap-1.5">
                        {cuentasActivas.map(c => {
                          const activa = cuentaId === c.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              aria-pressed={activa}
                              onClick={() => setCuentaId(c.id)}
                              className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                                activa
                                  ? "bg-[#E7F1E8] text-[#245C42] border-[#286F50]"
                                  : "bg-[#F7F9F5] text-[#5E7165] border-[#DCE4DB] hover:border-[#286F50]"
                              }`}
                            >
                              {c.nombre}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <select required value={cuentaId} onChange={e => setCuentaId(e.target.value)} className={campo}>
                        <option value="">Selecciona</option>
                        {cuentas.filter(c => !c.archivada || c.id === cuentaId).map(c => (
                          <option key={c.id} value={c.id}>{c.nombre}</option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {campoFecha}
              </div>
            )}

            {naturaleza === "pago_deuda" && (
              <label className="block text-xs font-medium text-[#5E7165]">
                Qué deuda estás pagando
                <select value={prestamo} onChange={e => setPrestamo(e.target.value)} className={campo}>
                  <option value="">Deuda anterior sin préstamo registrado</option>
                  {prestamos.map(p => (
                    <option key={p.id} value={p.id}>{p.descripcion} · pendiente {formatearMonto(p.pendiente)}</option>
                  ))}
                  {prestamo && !prestamos.some(p => p.id === prestamo) && (
                    <option value={prestamo}>Préstamo relacionado ya liquidado</option>
                  )}
                </select>
              </label>
            )}

            {naturaleza === "ingreso" && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#5E7165]">
                  Cliente / proyecto (opcional)
                  <select value={clienteId} onChange={e => setClienteId(e.target.value)} className={campo}>
                    <option value="">Sin cliente / crear nuevo</option>
                    {clientes.map(c => <option value={c.id} key={c.id}>{c.nombre}</option>)}
                  </select>
                </label>
                {!clienteId && (
                  <input
                    aria-label="Nuevo cliente"
                    placeholder="Nombre de cliente nuevo (opcional)"
                    value={clienteNuevo}
                    onChange={e => setClienteNuevo(e.target.value)}
                    className={campo}
                  />
                )}
              </div>
            )}

            {["egreso", "egreso_pendiente"].includes(naturaleza) && (
              <fieldset>
                <legend className="text-xs font-medium text-[#5E7165]">¿Para quién fue?</legend>
                <div className="recipient-options">
                  {DESTINOS_GASTO.map(d => (
                    <label key={d} className={paraQuien === d ? "is-selected" : ""}>
                      <input
                        type="radio"
                        name="destino-gasto"
                        value={d}
                        checked={paraQuien === d}
                        onChange={() => setParaQuien(d)}
                      />
                      {NOMBRES_DESTINO[d]}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {/* 5. Opciones secundarias colapsables */}
            <details className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] px-3.5 py-2.5">
              <summary className="text-xs font-medium text-[#5E7165] cursor-pointer py-1">
                Más opciones (etiquetas y revisión)
              </summary>
              <div className="mt-3 space-y-3 pb-1">
                <label className="block text-xs font-medium text-[#5E7165]">
                  Etiquetas (separadas por coma)
                  <input
                    value={etiquetasTexto}
                    onChange={e => setEtiquetasTexto(e.target.value)}
                    placeholder="Ej. Escuela, Vacaciones…"
                    className={campo}
                  />
                </label>
                <label className="flex gap-2 items-center text-xs text-[#475C50]">
                  <input type="checkbox" checked={revision} onChange={e => setRevision(e.target.checked)} />
                  Dejar pendiente de revisión
                </label>
                {revision && (
                  <input
                    aria-label="Qué falta por aclarar"
                    value={motivo}
                    onChange={e => setMotivo(e.target.value)}
                    placeholder="Qué falta por aclarar"
                    className={campo}
                  />
                )}
              </div>
            </details>

            {error && (
              <p ref={alerta} role="alert" className="rounded-xl bg-[#FCF0ED] p-3 text-xs text-[#AA524A]">
                {error}
              </p>
            )}

            <div className="flex gap-3 pt-1">
              <button disabled={guardando} className="finance-action-primary flex-1" type="submit">
                {guardando ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />}
                {textoBotonGuardar}
              </button>
              {t && (
                <button
                  disabled={guardando}
                  type="button"
                  aria-label="Quitar movimiento"
                  className="finance-action !text-[#AA524A]"
                  onClick={() => setConfirmarEliminar(true)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      <CategoryManagerModal
        abierto={categoriasAbiertas}
        categorias={todas}
        onCerrar={() => setCategoriasAbiertas(false)}
        onCategoriaCreada={c => {
          setExtras(prev => [...prev, c]);
          setCategoriaId(c.id);
          setSugeridaAuto(false);
          manual.current = true;
          setCategoriasAbiertas(false);
        }}
        onCambio={() => onGuardado?.()}
      />

      <ConfirmDialog
        abierto={confirmarEliminar}
        titulo="Quitar movimiento"
        descripcion="¿Quitar este movimiento? Se conserva una copia en el historial de cambios por si necesitas restaurarlo."
        confirmarTexto="Sí, quitar"
        variante="danger"
        cargando={guardando}
        onCancelar={() => setConfirmarEliminar(false)}
        onConfirmar={ejecutarEliminacion}
      />
    </>
  );
}
