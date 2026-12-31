"use client";

import { startTransition, useEffect, useMemo, useOptimistic, useRef, useState } from "react";
import { errorDeMonto, parsearMonto } from "@/lib/format";
import { centavos } from "@/lib/finance/ledger";
import { hoyEnMexico, hoyISOEnMexico, mesSiguiente, nombreDelMes, primerDiaDelMes } from "@/lib/dates";
import { useEscapeKey } from "@/lib/use-escape-key";
import type { CuentaFinanciera } from "@/lib/finance/types";
import type { TarjetaCreditoResumen } from "@/lib/finance/credit-cards";
import type { Categoria, GastoRecurrente, MetodoPagoTransaccion } from "@/lib/types";
import { actualizarGastoRecurrente, crearGastoRecurrente, eliminarGastoRecurrente } from "@/app/dashboard/actions";
import { fechaCobroEnMesVisto } from "./dates";

export interface RecurringExpensesProps {
  categorias: Categoria[];
  cuentas?: CuentaFinanciera[];
  tarjetas?: TarjetaCreditoResumen[];
  /** Gastos recurrentes iniciales cargados desde Supabase (SSR) */
  initialGastosRecurrentes: GastoRecurrente[];
  recurrentesCobrados: string[];
  recurrentesAdelantados?: Record<string, string[]>;
  /** Mes que se está viendo (1-12) y su año: el cobro se registra DENTRO de ese mes. */
  anio: number;
  mes: number;
  onRegistrarTransaccion: (datos: {
    categoria_id: string;
    monto: number;
    descripcion: string;
    metodo_pago: MetodoPagoTransaccion;
    cuenta_id?: string | null;
    credit_card_id?: string | null;
    periodo_cubierto?: string | null;
    gasto_recurrente_id: string;
    fecha: string;
    tipo: "egreso";
  }) => Promise<void>;
  onListaCambiada?: () => void;
}

export interface PagoRecurrenteOpciones {
  metodo_pago: MetodoPagoTransaccion;
  cuenta_id?: string | null;
  credit_card_id?: string | null;
  monto?: number;
  fecha?: string;
  periodo_cubierto?: string | null;
}

let contadorOptimista = 0;

export function siguienteMesSinCubrir(
  anio: number,
  mes: number,
  yaCobradoEsteMes: boolean,
  adelantados: string[],
): string {
  const cubiertos = new Set(adelantados);
  let cursor = yaCobradoEsteMes ? mesSiguiente(anio, mes) : { anio, mes };
  for (let i = 0; i < 12; i++) {
    const iso = primerDiaDelMes(cursor.anio, cursor.mes);
    if (!cubiertos.has(iso)) return iso;
    cursor = mesSiguiente(cursor.anio, cursor.mes);
  }
  return primerDiaDelMes(cursor.anio, cursor.mes);
}

export function useRecurringExpenses({
  categorias,
  cuentas = [],
  tarjetas = [],
  initialGastosRecurrentes,
  recurrentesCobrados,
  recurrentesAdelantados = {},
  anio,
  mes,
  onRegistrarTransaccion,
  onListaCambiada,
}: RecurringExpensesProps) {
  const [modalAbierto, setModalAbierto] = useState(false);
  const [porEliminar, setPorEliminar] = useState<GastoRecurrente | null>(null);
  const [editando, setEditando] = useState<GastoRecurrente | null>(null);
  const [nombre, setNombre] = useState("");
  const [montoTexto, setMontoTexto] = useState("");
  const [diaCobro, setDiaCobro] = useState(5);
  const [categoriaId, setCategoriaId] = useState("");
  const [metodoPago, setMetodoPago] = useState<MetodoPagoTransaccion>("tarjeta");
  const [creditCardId, setCreditCardId] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [errorLista, setErrorLista] = useState<string | null>(null);

  const tarjetasActivas = useMemo(() => tarjetas.filter(t => !t.archived), [tarjetas]);

  function resetFormulario() {
    setNombre("");
    setMontoTexto("");
    setDiaCobro(5);
    setCategoriaId("");
    setMetodoPago("tarjeta");
    setCreditCardId(tarjetasActivas[0]?.id ?? "");
    setEditando(null);
    setErrorForm(null);
  }

  function abrirModalNuevo() {
    resetFormulario();
    setModalAbierto(true);
  }

  function abrirModalEditar(rec: GastoRecurrente) {
    setEditando(rec);
    setNombre(rec.nombre);
    setMontoTexto(String(rec.monto));
    setDiaCobro(rec.dia_cobro);
    setCategoriaId(rec.categoria_id ?? "");
    setMetodoPago(rec.metodo_pago);
    setCreditCardId(rec.credit_card_id ?? tarjetasActivas[0]?.id ?? "");
    setErrorForm(null);
    setModalAbierto(true);
  }

  function cerrarModalProgramar() {
    setModalAbierto(false);
    resetFormulario();
  }

  useEscapeKey(modalAbierto, cerrarModalProgramar);

  const cobradosEsteMes = useMemo(() => new Set(recurrentesCobrados), [recurrentesCobrados]);

  const hoy = hoyEnMexico();
  const esMesEnCurso = anio === hoy.anio && mes === hoy.mes;
  const nombreMesVisto = nombreDelMes(anio, mes);

  const [recurrentes, setRecurrentesOptimista] = useOptimistic<
    GastoRecurrente[],
    { accion: "crear" | "actualizar" | "eliminar"; item: GastoRecurrente }
  >(initialGastosRecurrentes, (estado, payload) => {
    if (payload.accion === "crear") return [payload.item, ...estado];
    if (payload.accion === "actualizar") return estado.map((r) => (r.id === payload.item.id ? payload.item : r));
    if (payload.accion === "eliminar") return estado.filter((r) => r.id !== payload.item.id);
    return estado;
  });

  const hoyDia = hoy.dia;
  const [procesando, setProcesando] = useState<Set<string>>(new Set());
  const bloqueadosRef = useRef(new Set<string>());
  const [registrados, setRegistrados] = useState(new Set<string>());
  useEffect(() => setRegistrados(new Set()), [recurrentesCobrados]);

  async function agregarRecurrente(e: React.FormEvent) {
    e.preventDefault();
    const problema = nombre.trim() ? errorDeMonto(montoTexto) : "Escribe un nombre para el pago.";
    if (problema) {
      setErrorForm(problema);
      return;
    }
    const monto = parsearMonto(montoTexto);
    if (!categoriaId) {
      setErrorForm("Selecciona una categoría.");
      return;
    }
    if (metodoPago === "credito" && tarjetasActivas.length > 0 && !creditCardId) {
      setErrorForm("Selecciona la tarjeta de crédito.");
      return;
    }

    setIsSaving(true);
    setErrorForm(null);

    const catId = categoriaId;
    const dia = Math.min(31, Math.max(1, Number(diaCobro)));
    const payload = {
      nombre: nombre.trim(),
      monto,
      dia_cobro: dia,
      categoria_id: catId,
      metodo_pago: metodoPago,
      credit_card_id: metodoPago === "credito" ? (creditCardId || null) : null,
    };

    startTransition(async () => {
      try {
        if (editando) {
          setRecurrentesOptimista({
            accion: "actualizar",
            item: { ...editando, ...payload },
          });
          await actualizarGastoRecurrente(editando.id, payload);
        } else {
          setRecurrentesOptimista({
            accion: "crear",
            item: {
              id: `opt-${++contadorOptimista}`,
              ...payload,
            },
          });
          await crearGastoRecurrente(payload);
        }
        setModalAbierto(false);
        resetFormulario();
        onListaCambiada?.();
      } catch (err) {
        setErrorForm(err instanceof Error ? err.message : "Error al guardar.");
      } finally {
        setIsSaving(false);
      }
    });
  }

  function solicitarEliminarRecurrente(rec: GastoRecurrente) {
    setPorEliminar(rec);
  }

  function confirmarEliminarRecurrente() {
    if (!porEliminar) return;
    const rec = porEliminar;
    setPorEliminar(null);
    setErrorLista(null);
    startTransition(async () => {
      setRecurrentesOptimista({ accion: "eliminar", item: rec });
      try {
        await eliminarGastoRecurrente(rec.id);
        onListaCambiada?.();
      } catch (err) {
        setErrorLista(err instanceof Error ? err.message : "No se pudo eliminar la suscripción.");
      }
    });
  }

  async function ejecutarCobro(
    rec: GastoRecurrente,
    metodoOpciones: MetodoPagoTransaccion | PagoRecurrenteOpciones,
    cuentaIdElegida?: string,
  ) {
    const opciones: PagoRecurrenteOpciones =
      typeof metodoOpciones === "string"
        ? { metodo_pago: metodoOpciones, cuenta_id: cuentaIdElegida }
        : metodoOpciones;

    const mesVistoISO = primerDiaDelMes(anio, mes);
    const periodoCubierto = opciones.periodo_cubierto ?? mesVistoISO;
    const esAdelanto = periodoCubierto !== mesVistoISO;
    const clave = `${periodoCubierto}-${rec.id}`;
    if (bloqueadosRef.current.has(clave) || (!esAdelanto && (cobradosEsteMes.has(rec.id) || registrados.has(clave))) || !rec.categoria_id) {
      return;
    }

    bloqueadosRef.current.add(clave);
    setProcesando((prev) => new Set(prev).add(rec.id));

    const catId = rec.categoria_id;
    const esCredito = opciones.metodo_pago === "credito" || Boolean(opciones.credit_card_id);
    const tarjetaElegida = esCredito
      ? tarjetasActivas.find(t => t.id === (opciones.credit_card_id ?? rec.credit_card_id)) ?? tarjetasActivas[0]
      : undefined;
    const cuenta = !esCredito
      ? (opciones.cuenta_id ? cuentas.find(c => c.id === opciones.cuenta_id) : undefined) ??
        cuentas.find(c => !c.archivada && c.codigo === (opciones.metodo_pago === "efectivo" ? "efectivo" : "principal")) ??
        cuentas.find(c => !c.archivada && c.metodo_pago === opciones.metodo_pago)
      : undefined;

    const [pAnio, pMes] = periodoCubierto.split("-").map(Number);
    const nombreCubierto = nombreDelMes(pAnio, pMes);
    const fechaReal =
      opciones.fecha ||
      (esAdelanto
        ? hoyISOEnMexico()
        : fechaCobroEnMesVisto(anio, mes, rec.dia_cobro, esMesEnCurso, hoyISOEnMexico()));

    try {
      await onRegistrarTransaccion({
        categoria_id: catId,
        monto: opciones.monto ?? rec.monto,
        descripcion: esAdelanto
          ? `Pago recurrente: ${rec.nombre} (adelantado ${nombreCubierto})`
          : `Pago recurrente: ${rec.nombre}`,
        metodo_pago: esCredito ? "credito" : (cuenta?.metodo_pago ?? opciones.metodo_pago),
        cuenta_id: esCredito ? null : cuenta?.id,
        credit_card_id: esCredito ? (tarjetaElegida?.id ?? null) : null,
        periodo_cubierto: esAdelanto ? periodoCubierto : null,
        gasto_recurrente_id: rec.id,
        fecha: fechaReal,
        tipo: "egreso",
      });
      if (!esAdelanto) {
        setRegistrados(prev => new Set(prev).add(clave));
      }
    } catch {
      // El toast de error ya lo muestra el padre
    } finally {
      bloqueadosRef.current.delete(clave);
      setProcesando((prev) => {
        const siguiente = new Set(prev);
        siguiente.delete(rec.id);
        return siguiente;
      });
    }
  }

  const categoriasArchivadas = new Set(categorias.filter(c => c.archivada).map(c => c.id));
  const categoriaEgresoDefault = categorias.find((c) => c.tipo === "egreso" && !c.archivada && (!c.naturaleza || c.naturaleza === "egreso"));
  const totalProgramado = recurrentes.reduce((sum, rec) => sum + centavos(rec.monto), 0) / 100;
  const mesVistoISO = primerDiaDelMes(anio, mes);
  const totalRegistrado = recurrentes.reduce(
    (sum, rec) => sum + (cobradosEsteMes.has(rec.id) || registrados.has(`${mesVistoISO}-${rec.id}`) ? centavos(rec.monto) : 0),
    0,
  ) / 100;

  return {
    modalAbierto, editando, nombre, setNombre, montoTexto, setMontoTexto, diaCobro, setDiaCobro,
    categoriaId, setCategoriaId, metodoPago, setMetodoPago, creditCardId, setCreditCardId,
    isSaving, errorForm, errorLista,
    porEliminar, setPorEliminar, solicitarEliminarRecurrente, confirmarEliminarRecurrente,
    abrirModalNuevo, abrirModalEditar, cerrarModalProgramar, agregarRecurrente,
    ejecutarCobro, cobradosEsteMes, recurrentes, recurrentesAdelantados, procesando, registrados,
    nombreMesVisto, mesVistoISO, tarjetasActivas,
    esMesEnCurso, hoyDia, categoriaEgresoDefault, totalProgramado, totalRegistrado, categoriasArchivadas,
  };
}
