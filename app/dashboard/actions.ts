/**
 * Puerta de entrada de la interfaz a las Server Actions. Conserva los nombres,
 * argumentos y valores de siempre: si la acción falla, lanza un `Error` con el
 * mensaje que redactó el servidor (Next.js lo borraría en producción).
 */
import * as servidor from "./server-actions";
import type { RespuestaAccion } from "@/lib/dashboard/accion";

export type { CrearCategoriaInput } from "@/lib/dashboard/categories";
export type { NuevaTransaccion, ActualizarTransaccionInput } from "@/lib/dashboard/transactions";
export type { NuevaTransferencia, ActualizarTransferenciaInput } from "@/lib/dashboard/transfers";
export type { BalanceMensual } from "@/lib/dashboard/balance";
export type { PresupuestoEntrada, ResultadoCopiaPresupuestos } from "@/lib/dashboard/budgets";
export type { NuevoGastoRecurrente, ResultadoAjusteSaldo } from "@/lib/dashboard/recurring";
export type { ResultadoMetaAhorro } from "@/lib/dashboard/goals";
export type { DatosDashboard } from "@/lib/dashboard/dashboard";
export type { GuardarTarjetaCreditoInput, PagarTarjetaCreditoInput } from "@/lib/dashboard/credit-cards";

function accion<A extends unknown[], T>(invocar: (...args: A) => Promise<RespuestaAccion<T>>) {
  return async (...args: A): Promise<T> => {
    let respuesta: RespuestaAccion<T>;
    try {
      respuesta = await invocar(...args);
    } catch (error) {
      if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("Estás sin conexión. Vuelve a intentarlo cuando tengas internet.");
      // `fetch` falla con TypeError cuando la petición no llegó o se cortó.
      if (error instanceof TypeError) throw new Error("No se pudo contactar al servidor. Revisa tu conexión e inténtalo de nuevo.", { cause: error });
      throw error;
    }
    if (!respuesta.ok) throw new Error(respuesta.mensaje);
    return respuesta.datos;
  };
}

export const signOut = servidor.signOut;
export const obtenerCuentas = accion(servidor.obtenerCuentas);
export const guardarCuenta = accion(servidor.guardarCuenta);
export const alternarRendimientoAutomatico = accion(servidor.alternarRendimientoAutomatico);
export const sincronizarRendimientos = accion(servidor.sincronizarRendimientos);
export const registrarRendimiento = accion(servidor.registrarRendimiento);
export const ajustarSaldoCuenta = accion(servidor.ajustarSaldoCuenta);
export const eliminarCuenta = accion(servidor.eliminarCuenta);
export const restaurarCuenta = accion(servidor.restaurarCuenta);
export const obtenerTarjetasCredito = accion(servidor.obtenerTarjetasCredito);
export const guardarTarjetaCredito = accion(servidor.guardarTarjetaCredito);
export const eliminarTarjetaCredito = accion(servidor.eliminarTarjetaCredito);
export const restaurarTarjetaCredito = accion(servidor.restaurarTarjetaCredito);
export const pagarTarjetaCredito = accion(servidor.pagarTarjetaCredito);
export const restaurarTransferencia = accion(servidor.restaurarTransferencia);
export const obtenerCambiosFinancieros = accion(servidor.obtenerCambiosFinancieros);
export const revertirLoteFinanciero = accion(servidor.revertirLoteFinanciero);
export const buscarHistorialFinanciero = accion(servidor.buscarHistorialFinanciero);
export const obtenerInformeFinanciero = accion(servidor.obtenerInformeFinanciero);
export const obtenerDeudasPendientes = accion(servidor.obtenerDeudasPendientes);
export const obtenerCategorias = accion(servidor.obtenerCategorias);
export const crearCategoria = accion(servidor.crearCategoria);
export const crearCategoriasBasicas = accion(servidor.crearCategoriasBasicas);
export const eliminarCategoria = accion(servidor.eliminarCategoria);
export const actualizarCategoria = accion(servidor.actualizarCategoria);
export const fusionarCategorias = accion(servidor.fusionarCategorias);
export const crearTransaccion = accion(servidor.crearTransaccion);
export const actualizarTransaccion = accion(servidor.actualizarTransaccion);
export const eliminarTransaccion = accion(servidor.eliminarTransaccion);
export const restaurarTransaccion = accion(servidor.restaurarTransaccion);
export const crearTransferencia = accion(servidor.crearTransferencia);
export const actualizarTransferencia = accion(servidor.actualizarTransferencia);
export const eliminarTransferencia = accion(servidor.eliminarTransferencia);
export const obtenerBalanceMensual = accion(servidor.obtenerBalanceMensual);
export const obtenerTransaccionesCompletasDelMes = accion(servidor.obtenerTransaccionesCompletasDelMes);
export const obtenerTransferenciasCompletasDelMes = accion(servidor.obtenerTransferenciasCompletasDelMes);
export const obtenerPresupuestosConGasto = accion(servidor.obtenerPresupuestosConGasto);
export const guardarPresupuesto = accion(servidor.guardarPresupuesto);
export const guardarPresupuestosMultiples = accion(servidor.guardarPresupuestosMultiples);
export const copiarPresupuestosMesAnterior = accion(servidor.copiarPresupuestosMesAnterior);
export const obtenerGastosRecurrentes = accion(servidor.obtenerGastosRecurrentes);
export const crearGastoRecurrente = accion(servidor.crearGastoRecurrente);
export const actualizarGastoRecurrente = accion(servidor.actualizarGastoRecurrente);
export const eliminarGastoRecurrente = accion(servidor.eliminarGastoRecurrente);
export const ajustarSaldo = accion(servidor.ajustarSaldo);
export const obtenerClientes = accion(servidor.obtenerClientes);
export const crearCliente = accion(servidor.crearCliente);
export const eliminarCliente = accion(servidor.eliminarCliente);
export const obtenerMetaAhorro = accion(servidor.obtenerMetaAhorro);
export const guardarMetaAhorro = accion(servidor.guardarMetaAhorro);
export const eliminarMetaAhorro = accion(servidor.eliminarMetaAhorro);
export const obtenerDatosDashboard = accion(servidor.obtenerDatosDashboard);
export const buscarTransacciones = accion(servidor.buscarTransacciones);
export const buscarTransferencias = accion(servidor.buscarTransferencias);
