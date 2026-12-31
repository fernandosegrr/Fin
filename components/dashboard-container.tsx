"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BrandLogo } from "./brand-logo";
import { DashboardNavigation, sections } from "./dashboard-navigation";
import { MonthSelector } from "@/components/month-selector";
import { ToastNotification } from "@/components/toast-notification";
import { BottomNavigationBar, type TabId } from "@/components/bottom-navigation-bar";
import { crearTransaccion, eliminarTransaccion } from "@/app/dashboard/actions";
import { hoyISOEnMexico } from "@/lib/dates";
import { formatearMonto } from "@/lib/format";
import type { MetodoPagoTransaccion } from "@/lib/types";
import { useDashboardData, type DashboardInitialData } from "./dashboard/use-dashboard-data";
import { useDashboardRealtime } from "./dashboard/use-dashboard-realtime";
import { DashboardContent, type CuentasSubTab, type PlanSubTab } from "./dashboard/dashboard-content";
import { AccountTransactionForm, CategoryManagerModal, HistorialModal, precargarDiferidos } from "./dashboard/diferidos";
import { HeaderTools } from "./dashboard/header-tools";
import { useGuardarUltimoVisto } from "./dashboard/ultimo-visto";
import type { ValoresInicialesMovimiento } from "./finance/transaction-form";
import type { FiltrosLibro } from "@/lib/dashboard/ledger";

/** Un formulario que está guardando sigue en la página, oculto: no cuenta como abierto. */
function hayDialogoVisible(): boolean {
  return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).some(d => d.getClientRects().length > 0);
}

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
  const [cuentasSubTab, setCuentasSubTab] = useState<CuentasSubTab>("cuentas");
  const [tarjetaPagarId, setTarjetaPagarId] = useState<string | null>(null);
  const [planSubTab, setPlanSubTab] = useState<PlanSubTab>("analisis");
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [tabActiva]);
  const [asesorVisitado, setAsesorVisitado] = useState(false);
  const [historialAbierto, setHistorialAbierto] = useState(false);
  const [categoriasAbiertas, setCategoriasAbiertas] = useState(false);
  // Puede haber más de uno: al guardar, el formulario se oculta hasta que el servidor confirma,
  // para volver con lo escrito si algo falla, y mientras tanto se puede abrir otro.
  const [formularios, setFormularios] = useState<{ id: number; valores?: ValoresInicialesMovimiento; guardando?: boolean }[]>([]);
  const siguienteFormularioRef = useRef(0);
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
    metodo_pago: MetodoPagoTransaccion;
    cuenta_id?: string | null;
    credit_card_id?: string | null;
    periodo_cubierto?: string | null;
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
        credit_card_id: pago.credit_card_id,
        periodo_cubierto: pago.periodo_cubierto,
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

  const mesVisible = `${balance.actual.anio}-${String(balance.actual.mes).padStart(2, "0")}`;
  useGuardarUltimoVisto(
    datos,
    mesVisible,
    tabActiva === "inicio" && !isPending && Boolean(balance.actual.finanzas) && mesVisible === hoyISOEnMexico().slice(0, 7) && !balance.actual.transacciones.some(t => "pendiente" in t && t.pendiente),
  );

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

  const abrirPagoTarjeta = useCallback((cardId?: string) => {
    setCuentasSubTab("tarjetas");
    setTarjetaPagarId(cardId ?? null);
    setTabActiva("cuentas");
  }, []);

  const limpiarTarjetaPagar = useCallback(() => setTarjetaPagarId(null), []);

  const abrirFormularioNuevo = useCallback((valores?: ValoresInicialesMovimiento) => {
    const id = ++siguienteFormularioRef.current;
    setFormularios(lista => (lista.some(f => !f.guardando) ? lista : [...lista, { id, valores }]));
  }, []);
  // Solo se ve uno: el que falló con otro abierto espera a que ese se cierre, para no taparlo ni perderse con Escape.
  const formularioVisible = formularios.filter(f => !f.guardando).at(-1)?.id;
  const marcarFormulario = (id: number, guardando: boolean) => setFormularios(lista => lista.map(f => (f.id === id ? { ...f, guardando } : f)));

  const puedeCapturar = Boolean(balance.actual.finanzas);

  // Atajo de escritorio: "N" abre el registro cuando no se está escribiendo ni hay otro diálogo.
  useEffect(() => {
    if (!puedeCapturar) return;
    function alPulsar(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "n" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const destino = e.target as HTMLElement | null;
      if (destino?.closest("input, textarea, select, [contenteditable='true']") || hayDialogoVisible()) return;
      e.preventDefault();
      abrirFormularioNuevo();
    }
    document.addEventListener("keydown", alPulsar);
    return () => document.removeEventListener("keydown", alPulsar);
  }, [abrirFormularioNuevo, puedeCapturar]);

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
        cuentasSubTab={cuentasSubTab}
        onCambiarCuentasSubTab={setCuentasSubTab}
        tarjetaPagarId={tarjetaPagarId}
        onAbrirPagoTarjeta={abrirPagoTarjeta}
        onLimpiarTarjetaPagar={limpiarTarjetaPagar}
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
        tarjetas={balance.actual.finanzas?.tarjetasCredito?.tarjetas}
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

      {balance.actual.finanzas && formularios.map(({ id, valores }) => (
        <AccountTransactionForm
          key={id}
          categorias={datos.categorias}
          clientes={datos.clientes}
          cuentas={balance.actual.finanzas!.cuentas}
          tarjetas={balance.actual.finanzas!.tarjetasCredito?.tarjetas}
          valoresIniciales={valores}
          onCerrar={() => setFormularios(lista => lista.filter(f => f.id !== id))}
          onGuardado={recargarDatos}
          oculto={id !== formularioVisible}
          onRegistrar={async (...movimiento) => {
            marcarFormulario(id, true);
            try { return await datos.registrarMovimiento(...movimiento); }
            catch (error) {
              marcarFormulario(id, false);
              if (hayDialogoVisible()) mostrarToast({ texto: "El movimiento anterior no se guardó. Al cerrar este formulario podrás reintentarlo.", tipo: "error" });
              throw error;
            }
          }}
        />
      ))}

      <BottomNavigationBar
        tabActiva={tabActiva}
        onCambiarTab={cambiarTab}
        onNuevo={puedeCapturar ? () => abrirFormularioNuevo() : undefined}
      />
    </main>
  );
}
