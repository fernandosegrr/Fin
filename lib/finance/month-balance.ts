import { calcularTotalesDetallados } from "@/lib/dashboard/calculations";
import type { BalanceMensual } from "@/lib/dashboard/balance";
import { nombreDelMes, rangoDelMes } from "@/lib/dates";
import { redondearMonto } from "@/lib/format";
import type { Transferencia } from "@/lib/types";
import { centavos, naturalezaDe, resumirLibro } from "./ledger";
import { estimarRendimientosPendientes } from "./returns";
import { calcularTendenciaYComparativa } from "./trends";
import { resumirTarjetasCredito, type TarjetaCredito } from "./credit-cards";
import type { CuentaFinanciera, FilaFinanciera } from "./types";

/** Todo lo que se muestra de un mes, calculado en memoria a partir del libro hasta su cierre. */
export function calcularMes(
  cuentas: CuentaFinanciera[],
  filas: FilaFinanciera[],
  transferencias: Transferencia[],
  anio: number,
  mes: number,
  fechaHoy: string,
  tarjetasCredito?: TarjetaCredito[],
  movimientosTarjetas?: FilaFinanciera[],
): BalanceMensual["actual"] {
  const rango = rangoDelMes(anio, mes);
  const finanzas = resumirLibro(cuentas, filas, transferencias, rango.inicio, rango.finExclusivo);
  if (tarjetasCredito) {
    const resumenTarjetas = resumirTarjetasCredito(tarjetasCredito, movimientosTarjetas ?? filas, fechaHoy);
    finanzas.tarjetasCredito = resumenTarjetas;
    finanzas.deudaTarjetas = resumenTarjetas.deudaTotal;
    finanzas.patrimonio = redondearMonto(finanzas.activos - finanzas.deuda - resumenTarjetas.deudaTotal);
  }
  const { tendencia6Meses, comparativaMesAnterior } = calcularTendenciaYComparativa(cuentas, filas, transferencias, anio, mes, 6, fechaHoy);
  finanzas.tendencia6Meses = tendencia6Meses;
  finanzas.comparativaMesAnterior = comparativaMesAnterior;
  const ultimoDia = new Date(`${rango.finExclusivo}T12:00:00Z`); ultimoDia.setUTCDate(ultimoDia.getUTCDate() - 1);
  finanzas.estimacionRendimientos = estimarRendimientosPendientes(cuentas, filas, transferencias, fechaHoy < rango.finExclusivo ? fechaHoy : ultimoDia.toISOString().slice(0, 10));
  const delMes = filas.filter(t => t.fecha >= rango.inicio);
  const traspasosDelMes = transferencias.filter(t => t.fecha >= rango.inicio);
  const totales = calcularTotalesDetallados(delMes);
  // Recurrentes cobrados en este mes: incluye cobros hechos en el mes y pagos adelantados en meses anteriores que cubren este mes.
  const claveMes = rango.inicio.slice(0, 7);
  const cobradosSet = new Set<string>();
  const adelantadosMap = new Map<string, Set<string>>();
  for (const t of filas) {
    if (t.eliminado_en || !t.gasto_recurrente_id) continue;
    const cubierto = t.periodo_cubierto ? t.periodo_cubierto.slice(0, 7) : t.fecha.slice(0, 7);
    if (cubierto === claveMes) {
      cobradosSet.add(t.gasto_recurrente_id);
    } else if (t.periodo_cubierto && cubierto > claveMes) {
      let lista = adelantadosMap.get(t.gasto_recurrente_id);
      if (!lista) {
        lista = new Set<string>();
        adelantadosMap.set(t.gasto_recurrente_id, lista);
      }
      lista.add(t.periodo_cubierto);
    }
  }
  const recurrentesAdelantados: Record<string, string[]> = {};
  for (const [id, meses] of adelantadosMap) {
    recurrentesAdelantados[id] = [...meses].sort();
  }
  const porMetodo = (metodo: "efectivo" | "tarjeta") => {
    const seleccion = finanzas.cuentas.filter(c => c.metodo_pago === metodo && !c.excluida_disponible);
    return { ingresos: totales[metodo].ingresos, egresos: totales[metodo].egresos, neto: redondearMonto(seleccion.reduce((s, c) => s + c.variacion, 0)), saldo: redondearMonto(seleccion.reduce((s, c) => s + c.saldo, 0)) };
  };
  const ingresos = redondearMonto(finanzas.ingresosTrabajo + finanzas.apoyos + finanzas.rendimientosNetos);
  const egresos = redondearMonto(finanzas.consumo - finanzas.reembolsos);
  const impuestoSeparado = delMes.filter(t => naturalezaDe(t) === "retencion").reduce((s, t) => s + centavos(t.monto), 0) / 100;
  return {
    anio, mes, nombreMes: nombreDelMes(anio, mes), ingresos, egresos,
    balance: redondearMonto(ingresos - egresos - impuestoSeparado),
    saldoInicial: redondearMonto(finanzas.cuentas.filter(c => !c.excluida_disponible).reduce((s, c) => s + c.saldoInicial, 0)),
    saldoTotalDisponible: finanzas.disponible, totalesEfectivo: porMetodo("efectivo"), totalesTarjeta: porMetodo("tarjeta"),
    transferencias: traspasosDelMes, egresosFijos: totales.egresosFijos, egresosVariables: totales.egresosVariables,
    egresosPorCategoria: totales.egresosPorCategoria, ingresosPorCliente: totales.ingresosPorCliente,
    recurrentesCobrados: [...cobradosSet],
    recurrentesAdelantados,
    transacciones: delMes, totalTransaccionesMes: delMes.length,
    finanzas,
  };
}
