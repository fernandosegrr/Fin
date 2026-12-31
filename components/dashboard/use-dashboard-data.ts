"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { crearTransaccion, obtenerDatosDashboard, type BalanceMensual, type NuevaTransaccion } from "@/app/dashboard/actions";
import { hoyISOEnMexico } from "@/lib/dates";
import { filaProvisional, sePuedeAdelantar, sumarAPresupuestos, sumarMovimiento, type FilaProvisional } from "@/lib/finance/optimistic";
import type {
  Categoria,
  Cliente,
  GastoRecurrente,
  MetaAhorro,
  PresupuestoConGasto,
} from "@/lib/types";
import type { AccionToast, ToastMessage } from "@/components/toast-notification";

export interface DashboardInitialData {
  initialBalance: BalanceMensual;
  initialPresupuestos: PresupuestoConGasto[];
  initialGastosRecurrentes: GastoRecurrente[];
  categorias: Categoria[];
  initialClientes: Cliente[];
  initialMeta: MetaAhorro | null;
  initialRendimientosAcreditados?: { cantidad: number; montoNeto: number };
}

type DatosDashboard = Awaited<ReturnType<typeof obtenerDatosDashboard>>;

const claveMes = (anio: number, mes: number) => `${anio}-${mes}`;

/** Guarda un gasto o ingreso y lo enseña desde ya; si el servidor lo rechaza, lo retira y lanza el error. */
export type RegistrarMovimiento = (
  nuevo: NuevaTransaccion & { clave_solicitud: string },
  relacionados: { categoria: Categoria; cliente?: Cliente | null },
) => Promise<{ id: string }>;

export type DashboardToast = { texto: string; tipo?: "success" | "error" | "info"; accion?: AccionToast };

/**
 * Las props del servidor solo siembran el primer render. Revalidaciones pueden
 * traer el mes actual mientras el usuario ve otro; las recargas explícitas
 * mantienen los datos alineados con el mes seleccionado.
 */
export function useDashboardData(initial: DashboardInitialData) {
  const [categorias, setCategorias] = useState(initial.categorias);
  const [balance, setBalance] = useState(initial.initialBalance);
  const [presupuestos, setPresupuestos] = useState(initial.initialPresupuestos);
  const [gastosRecurrentes, setGastosRecurrentes] = useState(initial.initialGastosRecurrentes);
  const [clientes, setClientes] = useState(initial.initialClientes);
  const [meta, setMeta] = useState(initial.initialMeta);
  const [anio, setAnio] = useState(initial.initialBalance.actual.anio);
  const [mes, setMes] = useState(initial.initialBalance.actual.mes);
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const solicitudIdRef = useRef(0);
  const recargaTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mesVistaRef = useRef({ anio, mes });
  const balanceCargadoRef = useRef(balance);
  // Meses ya abiertos: volver a uno lo muestra al instante mientras se comprueba si cambió.
  // Cualquier cambio de datos vacía la lista, porque un movimiento altera los saldos de los meses siguientes.
  const mesesVistosRef = useRef(new Map([[claveMes(anio, mes), { balance, presupuestos }]]));
  mesVistaRef.current = { anio, mes };
  balanceCargadoRef.current = balance;

  // Movimientos que ya se enseñan pero aún no vienen en los datos del servidor.
  const [enCurso, setEnCurso] = useState<FilaProvisional[]>([]);
  const enCursoRef = useRef(enCurso);
  enCursoRef.current = enCurso;
  const guardando = enCurso.some(f => f.pendiente);

  const mostrarToast = useCallback((mensaje: DashboardToast) => {
    setToast({ id: String(Date.now()), texto: mensaje.texto, tipo: mensaje.tipo ?? "success", accion: mensaje.accion });
  }, []);
  const cerrarToast = useCallback(() => setToast(null), []);

  const cancelarRecargaPendiente = useCallback(() => {
    if (recargaTimeoutRef.current) {
      clearTimeout(recargaTimeoutRef.current);
      recargaTimeoutRef.current = null;
    }
  }, []);

  /** Pide un mes y anota qué movimientos ya estaban confirmados al pedirlo: esos vendrán incluidos. */
  const pedir = useCallback(async (anio: number, mes: number) => {
    const incluidos = new Set(enCursoRef.current.filter(f => !f.pendiente).map(f => f.clave_solicitud));
    return { datos: await obtenerDatosDashboard(anio, mes), incluidos };
  }, []);

  const aplicar = useCallback(({ datos, incluidos }: { datos: DatosDashboard; incluidos: Set<string> }) => {
    const { anio, mes } = datos.balance.actual;
    if (incluidos.size) setEnCurso(lista => lista.filter(f => !incluidos.has(f.clave_solicitud)));
    mesesVistosRef.current.set(claveMes(anio, mes), { balance: datos.balance, presupuestos: datos.presupuestos });
    setBalance(datos.balance);
    setPresupuestos(datos.presupuestos);
    setGastosRecurrentes(datos.gastosRecurrentes);
    setClientes(datos.clientes);
    setMeta(datos.meta);
    setCategorias(datos.categorias);
  }, []);

  const recargarDatos = useCallback((mensajeToast?: DashboardToast) => {
    if (mensajeToast) mostrarToast(mensajeToast);
    mesesVistosRef.current.clear();
    cancelarRecargaPendiente();
    // Una mutación y su evento Realtime suelen llegar casi juntos.
    recargaTimeoutRef.current = setTimeout(() => {
      recargaTimeoutRef.current = null;
      const idSolicitud = ++solicitudIdRef.current;
      const { anio: anioActual, mes: mesActual } = mesVistaRef.current;
      startTransition(async () => {
        try {
          const respuesta = await pedir(anioActual, mesActual);
          if (solicitudIdRef.current !== idSolicitud) return;
          aplicar(respuesta);
        } catch (error) {
          if (solicitudIdRef.current !== idSolicitud) return;
          console.error("Error recargando datos del dashboard:", error);
          mostrarToast({
            texto: "No se pudieron actualizar los datos. Los que ves en pantalla podrían no ser los más recientes.",
            tipo: "error",
          });
        }
      });
    }, 300);
  }, [aplicar, cancelarRecargaPendiente, mostrarToast, pedir]);

  useEffect(() => cancelarRecargaPendiente, [cancelarRecargaPendiente]);

  const cambiarMes = useCallback((nuevoAnio: number, nuevoMes: number) => {
    if (nuevoAnio === mesVistaRef.current.anio && nuevoMes === mesVistaRef.current.mes) return;
    const visto = mesesVistosRef.current.get(claveMes(nuevoAnio, nuevoMes));
    if (visto) {
      setBalance(visto.balance);
      setPresupuestos(visto.presupuestos);
    }
    setAnio(nuevoAnio);
    setMes(nuevoMes);
    mesVistaRef.current = { anio: nuevoAnio, mes: nuevoMes };
    cancelarRecargaPendiente();
    const idSolicitud = ++solicitudIdRef.current;

    startTransition(async () => {
      try {
        // Next ejecuta las Server Actions de una en una: pedirlo todo junto ahorra un viaje completo.
        const respuesta = await pedir(nuevoAnio, nuevoMes);
        if (solicitudIdRef.current !== idSolicitud) return;
        aplicar(respuesta);
      } catch (error) {
        if (solicitudIdRef.current !== idSolicitud) return;
        // Si ya se mostraba una copia de ese mes, se queda a la vista y solo se avisa.
        const { anio: anioCargado, mes: mesCargado } = balanceCargadoRef.current.actual;
        setAnio(anioCargado);
        setMes(mesCargado);
        mesVistaRef.current = { anio: anioCargado, mes: mesCargado };
        console.error("Error cambiando de mes:", error);
        mostrarToast({
          texto: visto
            ? "No se pudieron actualizar los datos. Los que ves en pantalla podrían no ser los más recientes."
            : "No se pudo cargar ese mes. Intenta de nuevo.",
          tipo: "error",
        });
      }
    });
  }, [aplicar, cancelarRecargaPendiente, mostrarToast, pedir]);

  const registrarMovimiento = useCallback<RegistrarMovimiento>(async (nuevo, { categoria, cliente }) => {
    const fecha = nuevo.fecha ?? hoyISOEnMexico();
    const naturaleza = nuevo.naturaleza ?? categoria.naturaleza ?? categoria.tipo;
    if (!sePuedeAdelantar(naturaleza, nuevo.credit_card_id, nuevo.installments_total)) return crearTransaccion(nuevo);
    const clave = nuevo.clave_solicitud;
    const fila = filaProvisional({ ...nuevo, fecha }, categoria, cliente);
    setEnCurso(lista => [...lista.filter(f => f.clave_solicitud !== clave), fila]);
    try {
      const creada = await crearTransaccion({ ...nuevo, fecha });
      setEnCurso(lista => lista.map(f => (f.clave_solicitud === clave ? { ...f, id: creada.id, pendiente: false } : f)));
      return creada;
    } catch (error) {
      setEnCurso(lista => lista.filter(f => f.clave_solicitud !== clave));
      throw error;
    }
  }, []);

  // El diálogo ya se cerró: sin este aviso, cerrar la pestaña en ese instante podría perder el movimiento.
  useEffect(() => {
    if (!guardando) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [guardando]);

  const vista = useMemo(() => {
    const actual = enCurso.reduce(sumarMovimiento, balance.actual);
    if (actual === balance.actual) return { balance, presupuestos };
    const agregados = enCurso.filter(f => actual.transacciones.includes(f));
    return { balance: { ...balance, actual }, presupuestos: agregados.reduce(sumarAPresupuestos, presupuestos) };
  }, [balance, enCurso, presupuestos]);

  // Separado del aviso y del mes elegido: así mostrar un mensaje no vuelve a dibujar todo el tablero.
  const datos = useMemo(
    () => ({ categorias, ...vista, gastosRecurrentes, clientes, meta, isPending, recargarDatos, registrarMovimiento }),
    [categorias, vista, gastosRecurrentes, clientes, meta, isPending, recargarDatos, registrarMovimiento],
  );

  return {
    datos,
    anio,
    mes,
    isPending,
    toast,
    cerrarToast,
    mostrarToast,
    recargarDatos,
    cambiarMes,
  };
}

export type RecargarDatos = ReturnType<typeof useDashboardData>["recargarDatos"];
