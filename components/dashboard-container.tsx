"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BrandLogo } from "./brand-logo";
import { DashboardNavigation, sections } from "./dashboard-navigation";
import { MonthSelector } from "@/components/month-selector";
import { ToastNotification } from "@/components/toast-notification";
import { BottomNavigationBar, type TabId } from "@/components/bottom-navigation-bar";
import { crearTransaccion, eliminarTransaccion } from "@/app/dashboard/actions";
import { formatearMonto } from "@/lib/format";
import type { MetodoPago } from "@/lib/types";
import { useDashboardData, type DashboardInitialData } from "./dashboard/use-dashboard-data";
import { useDashboardRealtime } from "./dashboard/use-dashboard-realtime";
import { DashboardContent, type PlanSubTab } from "./dashboard/dashboard-content";
import { AccountTransactionForm, CategoryManagerModal, HistorialModal, precargarDiferidos } from "./dashboard/diferidos";
import { HeaderTools } from "./dashboard/header-tools";
import type { ValoresInicialesMovimiento } from "./finance/transaction-form";
import type { FiltrosLibro } from "@/lib/dashboard/ledger";

export function DashboardContainer({
  initialBalance,
  initialPresupuestos,
  initialGastosRecurrentes,
  categorias: initialCategorias,
  initialClientes,
  initialMeta,
  initialRendimientosAcreditados,
}: DashboardInitialData) {
  const [tabActiva, setTabActiva] = useState<TabId>("inicio");
  const [planSubTab, setPlanSubTab] = useState<PlanSubTab>("analisis");
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [tabActiva]);
  const [asesorVisitado, setAsesorVisitado] = useState(false);
  const [historialAbierto, setHistorialAbierto] = useState(false);
  const [categoriasAbiertas, setCategoriasAbiertas] = useState(false);
  const [capturaAbierta, setCapturaAbierta] = useState(false);
  const [valoresCaptura, setValoresCaptura] = useState<ValoresInicialesMovimiento | undefined>(undefined);
  const [filtrosHistorial, setFiltrosHistorial] = useState<FiltrosLibro>({});
  const toastSyncMostradoRef = useRef(false);

  const data = useDashboardData({
    initialBalance,
    initialPresupuestos,
    initialGastosRecurrentes,
    categorias: initialCategorias,
    initialClientes,
    initialMeta,
    initialRendimientosAcreditados,
  });
  const { datos, anio, mes, isPending, toast, cerrarToast, mostrarToast, recargarDatos, cambiarMes } = data;
  const { balance } = datos;
  const estadoConexion = useDashboardRealtime(recargarDatos);
  useEffect(() => precargarDiferidos(), []);

  useEffect(() => {
    if (toastSyncMostradoRef.current) return;
    if (initialRendimientosAcreditados && initialRendimientosAcreditados.cantidad > 0) {
      toastSyncMostradoRef.current = true;
      mostrarToast({
        texto: `Rendimientos automáticos acreditados: +${formatearMonto(initialRendimientosAcreditados.montoNeto)}`,
        tipo: "success",
      });
    }
  }, [initialRendimientosAcreditados, mostrarToast]);

  const registrarGastoRecurrente = useCallback(async (pago: {
    categoria_id: string;
    monto: number;
    descripcion: string;
    metodo_pago: MetodoPago;
    cuenta_id?: string;
    gasto_recurrente_id: string;
    fecha: string;
  }) => {
    try {
      const { id } = await crearTransaccion({
        categoria_id: pago.categoria_id,
        monto: pago.monto,
        descripcion: pago.descripcion,
        metodo_pago: pago.metodo_pago,
        cuenta_id: pago.cuenta_id,
        gasto_recurrente_id: pago.gasto_recurrente_id,
        fecha: pago.fecha,
      });
      recargarDatos({
        texto: `${pago.descripcion}: ${formatearMonto(Number(pago.monto))} registrado.`,
        tipo: "success",
        accion: {
          etiqueta: "Deshacer",
          ejecutar: () => {
            eliminarTransaccion(id)
              .then(() => recargarDatos({ texto: "El pago volvió a quedar pendiente.", tipo: "info" }))
              .catch(err => mostrarToast({ texto: err instanceof Error ? err.message : "No se pudo deshacer.", tipo: "error" }));
          },
        },
      });
    } catch (err) {
      mostrarToast({
        texto: err instanceof Error ? err.message : "Error registrando cobro.",
        tipo: "error",
      });
      throw err;
    }
  }, [mostrarToast, recargarDatos]);

  const section = sections.find((item) => item.id === tabActiva)!;

  // Referencias estables: abrir un diálogo o mostrar un aviso no vuelve a dibujar el tablero.
  const verHistorial = useCallback((filtros: FiltrosLibro = {}) => {
    setFiltrosHistorial(filtros);
    setHistorialAbierto(true);
  }, []);

  const cambiarTab = useCallback((tab: TabId) => {
    if (tab === "asesor") setAsesorVisitado(true);
    setTabActiva(tab);
  }, []);

  const abrirFormularioNuevo = useCallback((valores?: ValoresInicialesMovimiento) => {
    setValoresCaptura(valores);
    setCapturaAbierta(true);
  }, []);

  const puedeCapturar = Boolean(balance.actual.finanzas);

  // Atajo de escritorio: "N" abre el registro cuando no se está escribiendo ni hay otro diálogo.
  useEffect(() => {
    if (!puedeCapturar) return;
    function alPulsar(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "n" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const destino = e.target as HTMLElement | null;
      if (destino?.closest("input, textarea, select, [contenteditable='true']") || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      e.preventDefault();
      setValoresCaptura(undefined);
      setCapturaAbierta(true);
    }
    document.addEventListener("keydown", alPulsar);
    return () => document.removeEventListener("keydown", alPulsar);
  }, [puedeCapturar]);

  return (
    <main className={`dashboard-shell${tabActiva === "asesor" ? " dashboard-shell--advisor" : tabActiva === "inicio" ? " dashboard-shell--home" : ""}`}>
      <a href="#contenido" className="skip-link">Saltar al contenido</a>
      <DashboardNavigation
        active={tabActiva}
        onChange={cambiarTab}
        onNuevo={puedeCapturar ? () => abrirFormularioNuevo() : undefined}
      />

      <ToastNotification toast={toast} onCerrar={cerrarToast} />

      <header className="dashboard-header">
        <div className="header-identity">
          <BrandLogo variant="compact" withLink className="lg:hidden" />
          <span className="hidden lg:block text-sm font-semibold">Mi espacio financiero</span>
          <p className="connection-status" role="status">
            <span className={estadoConexion === "vivo" ? "connection-dot is-live" : "connection-dot"} />
            {estadoConexion === "vivo" ? "Sincronizado" : estadoConexion === "conectando" ? "Conectando…" : "Reconectando…"}
          </p>
        </div>
        <HeaderTools
          anio={balance.actual.anio}
          mes={balance.actual.mes}
          nombreMes={balance.actual.nombreMes}
          cuentas={balance.actual.finanzas?.cuentas}
          pendientes={balance.actual.finanzas?.pendientes ?? 0}
          onBuscar={() => verHistorial()}
          onRevisar={() => verHistorial({ soloRevision: true })}
          onCategorias={() => setCategoriasAbiertas(true)}
          onMensaje={mostrarToast}
        />
      </header>

      <div className="page-heading">
        <div>
          <h1>{section.label}</h1>
          <p>{section.description}</p>
        </div>
        <div className="month-control">
          <MonthSelector anio={anio} mes={mes} onCambiarMes={cambiarMes} compact={tabActiva === "inicio"} />
        </div>
      </div>

      {isPending && (
        <div role="status" aria-label="Actualizando datos" className="mt-2">
          <div className="h-1 w-full bg-emerald-500/20 overflow-hidden rounded-full">
            <div className="h-full bg-emerald-400 animate-pulse w-1/2" />
          </div>
        </div>
      )}

      <DashboardContent
        tabActiva={tabActiva}
        planSubTab={planSubTab}
        onCambiarPlanSubTab={setPlanSubTab}
        asesorVisitado={asesorVisitado}
        data={datos}
        mesDesfasado={balance.actual.anio !== anio || balance.actual.mes !== mes}
        registrarGastoRecurrente={registrarGastoRecurrente}
        onCambiarTab={cambiarTab}
        onVerDetalle={verHistorial}
        onAbrirFormularioCon={abrirFormularioNuevo}
      />

      {historialAbierto && <HistorialModal
        abierto
        onCerrar={() => setHistorialAbierto(false)}
        inicial={filtrosHistorial}
        cuentas={balance.actual.finanzas?.cuentas}
        categorias={datos.categorias}
        clientes={datos.clientes}
        onCambio={recargarDatos}
      />}

      {categoriasAbiertas && <CategoryManagerModal
        abierto
        onCerrar={() => setCategoriasAbiertas(false)}
        categorias={datos.categorias}
        onCambio={recargarDatos}
      />}

      {capturaAbierta && balance.actual.finanzas && (
        <AccountTransactionForm
          categorias={datos.categorias}
          clientes={datos.clientes}
          cuentas={balance.actual.finanzas.cuentas}
          valoresIniciales={valoresCaptura}
          onCerrar={() => {
            setCapturaAbierta(false);
            setValoresCaptura(undefined);
          }}
          onGuardado={recargarDatos}
        />
      )}

      <BottomNavigationBar
        tabActiva={tabActiva}
        onCambiarTab={cambiarTab}
        onNuevo={puedeCapturar ? () => abrirFormularioNuevo() : undefined}
      />
    </main>
  );
}
