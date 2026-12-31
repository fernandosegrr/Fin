"use server";

// Ninguna acción revalida `/dashboard`: la página siempre es dinámica y el cliente vuelve a pedir
// sus datos con `obtenerDatosDashboard`. Revalidar la generaría completa otra vez en cada guardado.

import * as domainAuth from "@/lib/dashboard/auth";
import * as domainCategories from "@/lib/dashboard/categories";
import * as domainTransactions from "@/lib/dashboard/transactions";
import * as domainTransfers from "@/lib/dashboard/transfers";
import * as domainBalance from "@/lib/dashboard/balance";
import * as domainBudgets from "@/lib/dashboard/budgets";
import * as domainRecurring from "@/lib/dashboard/recurring";
import * as domainClients from "@/lib/dashboard/clients";
import * as domainGoals from "@/lib/dashboard/goals";
import * as domainDashboard from "@/lib/dashboard/dashboard";
import * as domainHistory from "@/lib/dashboard/history";
import * as domainAccounts from "@/lib/dashboard/accounts";
import * as domainCreditCards from "@/lib/dashboard/credit-cards";
import * as domainAudit from "@/lib/dashboard/audit";
import * as domainLedger from "@/lib/dashboard/ledger";
import { responder } from "@/lib/dashboard/accion";
import { sincronizarRendimientosAutomaticos } from "@/lib/dashboard/returns-sync";

export async function obtenerCuentas() {
  return responder("obtenerCuentas", () => domainAccounts.obtenerCuentas());
}

export async function guardarCuenta(...args: Parameters<typeof domainAccounts.guardarCuenta>) {
  return responder("guardarCuenta", () => domainAccounts.guardarCuenta(...args));
}

export async function alternarRendimientoAutomatico(...args: Parameters<typeof domainAccounts.alternarRendimientoAutomatico>) {
  return responder("alternarRendimientoAutomatico", () => domainAccounts.alternarRendimientoAutomatico(...args));
}

export async function sincronizarRendimientos() {
  return responder("sincronizarRendimientos", async () => {
    const resultado = await sincronizarRendimientosAutomaticos();
    return { acreditados: resultado.acreditados, montoNeto: resultado.montoNeto };
  });
}

export async function registrarRendimiento(...args: Parameters<typeof domainAccounts.registrarRendimiento>) {
  return responder("registrarRendimiento", () => domainAccounts.registrarRendimiento(...args));
}

export async function ajustarSaldoCuenta(...args: Parameters<typeof domainAccounts.ajustarSaldoCuenta>) {
  return responder("ajustarSaldoCuenta", () => domainAccounts.ajustarSaldoCuenta(...args));
}

export async function eliminarCuenta(...args: Parameters<typeof domainAccounts.eliminarCuenta>) {
  return responder("eliminarCuenta", () => domainAccounts.eliminarCuenta(...args));
}

export async function restaurarCuenta(...args: Parameters<typeof domainAccounts.restaurarCuenta>) {
  return responder("restaurarCuenta", () => domainAccounts.restaurarCuenta(...args));
}

export async function obtenerTarjetasCredito() {
  return responder("obtenerTarjetasCredito", () => domainCreditCards.obtenerTarjetasCredito());
}

export async function guardarTarjetaCredito(...args: Parameters<typeof domainCreditCards.guardarTarjetaCredito>) {
  return responder("guardarTarjetaCredito", () => domainCreditCards.guardarTarjetaCredito(...args));
}

export async function eliminarTarjetaCredito(...args: Parameters<typeof domainCreditCards.eliminarTarjetaCredito>) {
  return responder("eliminarTarjetaCredito", () => domainCreditCards.eliminarTarjetaCredito(...args));
}

export async function restaurarTarjetaCredito(...args: Parameters<typeof domainCreditCards.restaurarTarjetaCredito>) {
  return responder("restaurarTarjetaCredito", () => domainCreditCards.restaurarTarjetaCredito(...args));
}

export async function pagarTarjetaCredito(...args: Parameters<typeof domainCreditCards.pagarTarjetaCredito>) {
  return responder("pagarTarjetaCredito", () => domainCreditCards.pagarTarjetaCredito(...args));
}

export async function restaurarTransferencia(...args: Parameters<typeof domainTransfers.restaurarTransferencia>) {
  return responder("restaurarTransferencia", () => domainTransfers.restaurarTransferencia(...args));
}

export async function obtenerCambiosFinancieros() {
  return responder("obtenerCambiosFinancieros", () => domainAudit.obtenerCambiosFinancieros());
}

export async function revertirLoteFinanciero(...args: Parameters<typeof domainAudit.revertirLoteFinanciero>) {
  return responder("revertirLoteFinanciero", () => domainAudit.revertirLoteFinanciero(...args));
}

export async function buscarHistorialFinanciero(...args: Parameters<typeof domainLedger.buscarHistorialFinanciero>) {
  return responder("buscarHistorialFinanciero", () => domainLedger.buscarHistorialFinanciero(...args));
}

export async function obtenerInformeFinanciero(...args: Parameters<typeof domainLedger.obtenerInformeFinanciero>) {
  return responder("obtenerInformeFinanciero", () => domainLedger.obtenerInformeFinanciero(...args));
}

export async function obtenerDeudasPendientes() {
  return responder("obtenerDeudasPendientes", async () => (await domainLedger.obtenerInformeFinanciero()).resumen.deudasPendientes);
}

export async function signOut(...args: Parameters<typeof domainAuth.signOut>) {
  return domainAuth.signOut(...args);
}

export async function obtenerCategorias(...args: Parameters<typeof domainCategories.obtenerCategorias>) {
  return responder("obtenerCategorias", () => domainCategories.obtenerCategorias(...args));
}

export async function crearCategoria(...args: Parameters<typeof domainCategories.crearCategoria>) {
  return responder("crearCategoria", () => domainCategories.crearCategoria(...args));
}

export async function crearCategoriasBasicas() {
  return responder("crearCategoriasBasicas", () => domainCategories.crearCategoriasBasicas());
}

export async function eliminarCategoria(...args: Parameters<typeof domainCategories.eliminarCategoria>) {
  return responder("eliminarCategoria", () => domainCategories.eliminarCategoria(...args));
}

export async function actualizarCategoria(...args: Parameters<typeof domainCategories.actualizarCategoria>) {
  return responder("actualizarCategoria", () => domainCategories.actualizarCategoria(...args));
}

export async function fusionarCategorias(...args: Parameters<typeof domainCategories.fusionarCategorias>) {
  return responder("fusionarCategorias", () => domainCategories.fusionarCategorias(...args));
}

export async function crearTransaccion(...args: Parameters<typeof domainTransactions.crearTransaccion>) {
  return responder("crearTransaccion", () => domainTransactions.crearTransaccion(...args));
}

export async function actualizarTransaccion(...args: Parameters<typeof domainTransactions.actualizarTransaccion>) {
  return responder("actualizarTransaccion", () => domainTransactions.actualizarTransaccion(...args));
}

export async function eliminarTransaccion(...args: Parameters<typeof domainTransactions.eliminarTransaccion>) {
  return responder("eliminarTransaccion", () => domainTransactions.eliminarTransaccion(...args));
}

export async function restaurarTransaccion(...args: Parameters<typeof domainTransactions.restaurarTransaccion>) {
  return responder("restaurarTransaccion", () => domainTransactions.restaurarTransaccion(...args));
}

export async function crearTransferencia(...args: Parameters<typeof domainTransfers.crearTransferencia>) {
  return responder("crearTransferencia", () => domainTransfers.crearTransferencia(...args));
}

export async function actualizarTransferencia(...args: Parameters<typeof domainTransfers.actualizarTransferencia>) {
  return responder("actualizarTransferencia", () => domainTransfers.actualizarTransferencia(...args));
}

export async function eliminarTransferencia(...args: Parameters<typeof domainTransfers.eliminarTransferencia>) {
  return responder("eliminarTransferencia", () => domainTransfers.eliminarTransferencia(...args));
}

export async function obtenerBalanceMensual(...args: Parameters<typeof domainBalance.obtenerBalanceMensual>) {
  return responder("obtenerBalanceMensual", () => domainBalance.obtenerBalanceMensual(...args));
}

export async function obtenerTransaccionesCompletasDelMes(...args: Parameters<typeof domainBalance.obtenerTransaccionesCompletasDelMes>) {
  return responder("obtenerTransaccionesCompletasDelMes", () => domainBalance.obtenerTransaccionesCompletasDelMes(...args));
}

export async function obtenerTransferenciasCompletasDelMes(...args: Parameters<typeof domainBalance.obtenerTransferenciasCompletasDelMes>) {
  return responder("obtenerTransferenciasCompletasDelMes", () => domainBalance.obtenerTransferenciasCompletasDelMes(...args));
}

export async function obtenerPresupuestosConGasto(...args: Parameters<typeof domainBudgets.obtenerPresupuestosConGasto>) {
  return responder("obtenerPresupuestosConGasto", () => domainBudgets.obtenerPresupuestosConGasto(...args));
}

export async function guardarPresupuesto(...args: Parameters<typeof domainBudgets.guardarPresupuesto>) {
  return responder("guardarPresupuesto", () => domainBudgets.guardarPresupuesto(...args));
}

export async function guardarPresupuestosMultiples(...args: Parameters<typeof domainBudgets.guardarPresupuestosMultiples>) {
  return responder("guardarPresupuestosMultiples", () => domainBudgets.guardarPresupuestosMultiples(...args));
}

export async function copiarPresupuestosMesAnterior(...args: Parameters<typeof domainBudgets.copiarPresupuestosMesAnterior>) {
  return responder("copiarPresupuestosMesAnterior", () => domainBudgets.copiarPresupuestosMesAnterior(...args));
}

export async function obtenerGastosRecurrentes(...args: Parameters<typeof domainRecurring.obtenerGastosRecurrentes>) {
  return responder("obtenerGastosRecurrentes", () => domainRecurring.obtenerGastosRecurrentes(...args));
}

export async function crearGastoRecurrente(...args: Parameters<typeof domainRecurring.crearGastoRecurrente>) {
  return responder("crearGastoRecurrente", () => domainRecurring.crearGastoRecurrente(...args));
}

export async function actualizarGastoRecurrente(...args: Parameters<typeof domainRecurring.actualizarGastoRecurrente>) {
  return responder("actualizarGastoRecurrente", () => domainRecurring.actualizarGastoRecurrente(...args));
}

export async function eliminarGastoRecurrente(...args: Parameters<typeof domainRecurring.eliminarGastoRecurrente>) {
  return responder("eliminarGastoRecurrente", () => domainRecurring.eliminarGastoRecurrente(...args));
}

export async function ajustarSaldo(...args: Parameters<typeof domainRecurring.ajustarSaldo>) {
  return responder("ajustarSaldo", () => domainRecurring.ajustarSaldo(...args));
}

export async function obtenerClientes(...args: Parameters<typeof domainClients.obtenerClientes>) {
  return responder("obtenerClientes", () => domainClients.obtenerClientes(...args));
}

export async function crearCliente(...args: Parameters<typeof domainClients.crearCliente>) {
  return responder("crearCliente", () => domainClients.crearCliente(...args));
}

export async function eliminarCliente(...args: Parameters<typeof domainClients.eliminarCliente>) {
  return responder("eliminarCliente", () => domainClients.eliminarCliente(...args));
}

export async function obtenerMetaAhorro(...args: Parameters<typeof domainGoals.obtenerMetaAhorro>) {
  return responder("obtenerMetaAhorro", () => domainGoals.obtenerMetaAhorro(...args));
}

export async function guardarMetaAhorro(...args: Parameters<typeof domainGoals.guardarMetaAhorro>) {
  return responder("guardarMetaAhorro", () => domainGoals.guardarMetaAhorro(...args));
}

export async function eliminarMetaAhorro(...args: Parameters<typeof domainGoals.eliminarMetaAhorro>) {
  return responder("eliminarMetaAhorro", () => domainGoals.eliminarMetaAhorro(...args));
}

export async function obtenerDatosDashboard(...args: Parameters<typeof domainDashboard.obtenerDatosDashboard>) {
  return responder("obtenerDatosDashboard", () => domainDashboard.obtenerDatosDashboard(...args));
}

export async function buscarTransacciones(...args: Parameters<typeof domainHistory.buscarTransacciones>) {
  return responder("buscarTransacciones", () => domainHistory.buscarTransacciones(...args));
}

export async function buscarTransferencias(...args: Parameters<typeof domainHistory.buscarTransferencias>) {
  return responder("buscarTransferencias", () => domainHistory.buscarTransferencias(...args));
}
