import assert from "node:assert/strict";
import test from "node:test";
import { etiquetaComparacion, porcentajeConSigno, resultadoDelMes } from "./finance/month-status";
import { cuandoVence, fechaDeCobro, proximosPagos } from "./finance/upcoming";
import type { GastoRecurrente } from "./types";

const pago = (id: string, monto: number, dia_cobro: number) => ({ id, nombre: id, monto, dia_cobro } as GastoRecurrente);

test("los pagos pendientes incluyen lo vencido, omiten lo pagado y suman sin error de decimales", () => {
  const lista = [pago("renta", 6500, 1), pago("luz", 0.1, 20), pago("agua", 0.2, 25), pago("gym", 450, 10)];
  const r = proximosPagos(lista, ["gym"], 2026, 12, "2026-12-21")!;
  assert.deepEqual(r.esteMes.map(p => [p.id, p.dias]), [["renta", -20], ["luz", -1], ["agua", 4]]);
  assert.equal(r.pendiente, 6500.3);
  // Cruza el año: solo lo que se cobra en los próximos 15 días.
  assert.deepEqual(r.siguienteMes.map(p => [p.id, p.fecha]), [["renta", "2027-01-01"]]);
});

test("un mes que no es el actual no muestra próximos pagos", () => {
  assert.equal(proximosPagos([pago("a", 1, 1)], [], 2026, 11, "2026-12-21"), null);
});

test("el día 31 se ajusta al último día de cada mes, incluido febrero bisiesto", () => {
  assert.equal(fechaDeCobro(2026, 2, 31), "2026-02-28");
  assert.equal(fechaDeCobro(2028, 2, 31), "2028-02-29");
  assert.equal(fechaDeCobro(2026, 4, 31), "2026-04-30");
});

test("el vencimiento se expresa en lenguaje natural", () => {
  assert.deepEqual([-3, -1, 0, 1, 5].map(cuandoVence), ["Venció hace 3 días", "Venció ayer", "Vence hoy", "Vence mañana", "En 5 días"]);
});

test("el resultado del mes distingue ahorro, pérdida y ausencia de datos", () => {
  assert.equal(resultadoDelMes({ ingresos: 1000, balance: 256, movimientos: 3 }).detalle, "Conservas 25% de lo que ingresó este mes.");
  assert.equal(resultadoDelMes({ ingresos: 1000, balance: -1, movimientos: 3 }).tono, "contra");
  assert.match(resultadoDelMes({ ingresos: 0, balance: -50, movimientos: 1 }).detalle, /Aún no registras ingresos/);
  assert.equal(resultadoDelMes({ ingresos: 0, balance: 0, movimientos: 0 }).titulo, "Sin movimientos");
  assert.equal(resultadoDelMes({ ingresos: 10, balance: 0, movimientos: 2 }).tono, "neutro");
});

test("la comparación siempre dice contra qué periodo es", () => {
  assert.equal(etiquetaComparacion({ nombreMesAnterior: "Noviembre", diaCorte: 21 }), "vs 1–21 nov");
  assert.equal(etiquetaComparacion({ nombreMesAnterior: "Noviembre", diaCorte: 1 }), "vs 1 nov");
  assert.equal(etiquetaComparacion({ nombreMesAnterior: "Noviembre", diaCorte: null }), "vs nov");
  assert.deepEqual([5, 0, -5].map(porcentajeConSigno), ["+5%", "0%", "-5%"]);
});
