"use client";

import { startTransition, useEffect, useMemo, useOptimistic, useRef, useState } from "react";
import { errorDeMonto, parsearMonto } from "@/lib/format";
import { centavos } from "@/lib/finance/ledger";
import { hoyEnMexico, hoyISOEnMexico, nombreDelMes } from "@/lib/dates";
import { useEscapeKey } from "@/lib/use-escape-key";
import type { CuentaFinanciera } from "@/lib/finance/types";
import type { Categoria, GastoRecurrente, MetodoPago } from "@/lib/types";
import { actualizarGastoRecurrente, crearGastoRecurrente, eliminarGastoRecurrente } from "@/app/dashboard/actions";
import { fechaCobroEnMesVisto } from "./dates";

export interface RecurringExpensesProps {
  categorias: Categoria[];
  cuentas?: CuentaFinanciera[];
  /** Gastos recurrentes iniciales cargados desde Supabase (SSR) */
  initialGastosRecurrentes: GastoRecurrente[];
  recurrentesCobrados: string[];
  /** Mes que se está viendo (1-12) y su año: el cobro se registra DENTRO de ese mes. */
  anio: number;
  mes: number;
  onRegistrarTransaccion: (datos: {
    categoria_id: string;
    monto: number;
    descripcion: string;
    metodo_pago: MetodoPago;
    cuenta_id?: string;
    gasto_recurrente_id: string;
    fecha: string;
    tipo: "egreso";
  }) => Promise<void>;
  onListaCambiada?: () => void;
}

let contadorOptimista = 0;

export function useRecurringExpenses({
  categorias,
  cuentas = [],
  initialGastosRecurrentes,
  recurrentesCobrados,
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
  const [metodoPago, setMetodoPago] = useState<MetodoPago>("tarjeta");
  const [isSaving, setIsSaving] = useState(false);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [errorLista, setErrorLista] = useState<string | null>(null);

  function resetFormulario() {
    setNombre("");
    setMontoTexto("");
    setDiaCobro(5);
    setCategoriaId("");
    setMetodoPago("tarjeta");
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
  // Solo cubre el hueco hasta la siguiente recarga: después manda el servidor, que también sabe si el pago se deshizo.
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

  async function ejecutarCobro(rec: GastoRecurrente, metodoPagoElegido: MetodoPago, cuentaIdElegida?: string) {
    const clave = `${anio}-${mes}-${rec.id}`;
    if (bloqueadosRef.current.has(clave) || cobradosEsteMes.has(rec.id) || registrados.has(clave) || !rec.categoria_id) return;
    bloqueadosRef.current.add(clave);
    setProcesando((prev) => new Set(prev).add(rec.id));

    const catId = rec.categoria_id;
    const cuenta =
      (cuentaIdElegida ? cuentas.find(c => c.id === cuentaIdElegida) : undefined) ??
      cuentas.find(c => !c.archivada && c.codigo === (metodoPagoElegido === "efectivo" ? "efectivo" : "principal")) ??
      cuentas.find(c => !c.archivada && c.metodo_pago === metodoPagoElegido);

    try {
      await onRegistrarTransaccion({
        categoria_id: catId,
        monto: rec.monto,
        descripcion: `Pago recurrente: ${rec.nombre}`,
        metodo_pago: cuenta?.metodo_pago ?? metodoPagoElegido,
        cuenta_id: cuenta?.id,
        gasto_recurrente_id: rec.id,
        fecha: fechaCobroEnMesVisto(anio, mes, rec.dia_cobro, esMesEnCurso, hoyISOEnMexico()),
        tipo: "egreso",
      });
      setRegistrados(prev => new Set(prev).add(clave));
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
  const totalRegistrado = recurrentes.reduce((sum, rec) => sum + (cobradosEsteMes.has(rec.id) || registrados.has(`${anio}-${mes}-${rec.id}`) ? centavos(rec.monto) : 0), 0) / 100;

  return {
    modalAbierto, editando, nombre, setNombre, montoTexto, setMontoTexto, diaCobro, setDiaCobro,
    categoriaId, setCategoriaId, metodoPago, setMetodoPago, isSaving, errorForm, errorLista,
    porEliminar, setPorEliminar, solicitarEliminarRecurrente, confirmarEliminarRecurrente,
    abrirModalNuevo, abrirModalEditar, cerrarModalProgramar, agregarRecurrente,
    ejecutarCobro, cobradosEsteMes, recurrentes, procesando, registrados, nombreMesVisto,
    esMesEnCurso, hoyDia, categoriaEgresoDefault, totalProgramado, totalRegistrado, categoriasArchivadas,
  };
}
