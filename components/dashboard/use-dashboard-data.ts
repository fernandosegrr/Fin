"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { obtenerDatosDashboard, type BalanceMensual } from "@/app/dashboard/actions";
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

  const aplicar = useCallback((datos: DatosDashboard) => {
    const { anio, mes } = datos.balance.actual;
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
          const datos = await obtenerDatosDashboard(anioActual, mesActual);
          if (solicitudIdRef.current !== idSolicitud) return;
          aplicar(datos);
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
  }, [aplicar, cancelarRecargaPendiente, mostrarToast]);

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
        const datos = await obtenerDatosDashboard(nuevoAnio, nuevoMes);
        if (solicitudIdRef.current !== idSolicitud) return;
        aplicar(datos);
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
  }, [aplicar, cancelarRecargaPendiente, mostrarToast]);

  // Separado del aviso y del mes elegido: así mostrar un mensaje no vuelve a dibujar todo el tablero.
  const datos = useMemo(
    () => ({ categorias, balance, presupuestos, gastosRecurrentes, clientes, meta, isPending, recargarDatos }),
    [categorias, balance, presupuestos, gastosRecurrentes, clientes, meta, isPending, recargarDatos],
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
