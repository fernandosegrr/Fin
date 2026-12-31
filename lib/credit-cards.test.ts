import assert from "node:assert/strict";
import test from "node:test";
import {
  calcularFechasCiclo,
  construirGuiaTarjeta,
  dividirEnMensualidades,
  nivelUtilizacionDe,
  resumirTarjetaCredito,
  resumirTarjetasCredito,
  type TarjetaCredito,
} from "./finance/credit-cards";
import { detectarBanco } from "./finance/bank-brands";
import { resumirLibro } from "./finance/ledger";
import { calcularMes } from "./finance/month-balance";
import { calcularTotalesDetallados } from "./dashboard/calculations";
import type { CuentaFinanciera, FilaFinanciera } from "./finance/types";

const cuenta = (id: string, tipo: CuentaFinanciera["tipo"] = "principal"): CuentaFinanciera => ({
  id,
  user_id: "u",
  codigo: id,
  nombre: id,
  tipo,
  metodo_pago: tipo === "efectivo" ? "efectivo" : "tarjeta",
  banco: null,
  excluida_disponible: tipo === "ahorro" || tipo === "reserva",
  archivada: false,
  grupo_rendimiento: null,
  rendimiento_desde: null,
  tasa_anual: 0,
  tasa_excedente: 0,
  tasa_superior: 0,
  retencion_anual: 0,
  limite_preferente: 25000,
  limite_segundo_tramo: 1000000,
  plan: null,
});

const tarjeta = (extra: Partial<TarjetaCredito> = {}): TarjetaCredito => ({
  id: "cc-1",
  user_id: "u",
  name: "Nu Crédito",
  credit_limit: 10000,
  closing_day: 15,
  due_day: 5,
  current_balance: 0,
  color: "#5B2C8D",
  last_four: "4321",
  archived: false,
  ...extra,
});

const mov = (
  monto: number,
  naturaleza: FilaFinanciera["naturaleza"],
  fecha: string,
  extra: Partial<FilaFinanciera> = {},
): FilaFinanciera => ({
  id: crypto.randomUUID(),
  user_id: "u",
  categoria_id: "cat-1",
  monto,
  fecha,
  descripcion: null,
  creado_en: `${fecha}T12:00:00Z`,
  categoria: { id: "cat-1", nombre: "Compras", tipo: naturaleza === "ingreso" ? "ingreso" : "egreso", grupo: "variable" },
  naturaleza,
  cuenta_id: "principal",
  metodo_pago: "tarjeta",
  ...extra,
});

test("gasto con tarjeta cuenta en presupuesto/categorías sin restar de débito, y el pago descuenta débito sin duplicar gasto", () => {
  const cuentas = [cuenta("principal"), cuenta("efectivo", "efectivo")];
  const card = tarjeta({ credit_limit: 10000, closing_day: 15, due_day: 5 });
  const filas: FilaFinanciera[] = [
    mov(5000, "ingreso", "2026-03-01", { cuenta_id: "principal" }),
    mov(1200, "egreso", "2026-03-10", { cuenta_id: null, credit_card_id: card.id, metodo_pago: "credito", descripcion: "Súper" }),
    mov(800, "egreso", "2026-03-20", { cuenta_id: null, credit_card_id: card.id, metodo_pago: "credito", descripcion: "Gasolina" }),
    mov(1200, "credit_card_payment", "2026-03-28", { cuenta_id: "principal", credit_card_id: card.id, metodo_pago: "tarjeta", descripcion: "Pago Nu" }),
  ];

  // 1. Libro financiero
  const libro = resumirLibro(cuentas, filas, [], "2026-03-01", "2026-04-01");
  // Líquido: 5000 ingreso - 1200 pago tarjeta = 3800 (los 800 de gasolina en crédito aún NO salen del banco)
  assert.equal(libro.disponible, 3800);
  // Consumo del mes: 1200 + 800 = 2000 (el pago de 1200 NO se cuenta como gasto!)
  assert.equal(libro.consumo, 2000);
  assert.equal(libro.pagosTarjetas, 1200);

  // 2. Totales detallados (categorías / fijo / variable)
  const totales = calcularTotalesDetallados(filas);
  assert.equal(totales.egresos, 2000);
  assert.equal(totales.egresosVariables, 2000);
  assert.equal(totales.egresosPorCategoria[0]?.monto, 2000);

  // 3. Resumen mensual + tarjetas
  const mes = calcularMes(cuentas, filas, [], 2026, 3, "2026-03-30", [card], filas);
  assert.equal(mes.saldoTotalDisponible, 3800);
  assert.equal(mes.egresos, 2000);
  assert.equal(mes.finanzas?.deudaTarjetas, 800);
  assert.equal(mes.finanzas?.patrimonio, 3000); // 3800 líquido - 800 deuda tarjeta
  const rCard = mes.finanzas?.tarjetasCredito?.tarjetas[0];
  assert.ok(rCard);
  assert.equal(rCard.saldoActual, 800);
  assert.equal(rCard.saldoAlCorte, 0); // los 1200 del corte del 15-mar ya fueron pagados el 28-mar
  assert.equal(rCard.cortePagado, true);
  assert.equal(rCard.saldoCicloActual, 800);
  assert.equal(rCard.limiteDisponible, 9200);
  assert.equal(rCard.utilizacionPct, 8);
  assert.equal(rCard.nivelUtilizacion, "verde");
});

test("calcula saldo al corte, días restantes, semáforo de utilización y recordatorio <= 5 días", () => {
  const card = tarjeta({ credit_limit: 10000, closing_day: 15, due_day: 5 });
  const filas: FilaFinanciera[] = [
    mov(4500, "egreso", "2026-03-08", { cuenta_id: null, credit_card_id: card.id, metodo_pago: "credito" }),
    mov(3000, "egreso", "2026-03-22", { cuenta_id: null, credit_card_id: card.id, metodo_pago: "credito" }),
    mov(500, "credit_card_payment", "2026-03-25", { cuenta_id: "principal", credit_card_id: card.id }),
  ];

  // Al 2 de abril: último corte 15-mar, fecha límite 5-abr (faltan 3 días <= 5!)
  const r = resumirTarjetaCredito(card, filas, "2026-04-02");
  assert.equal(r.ultimoCorte, "2026-03-15");
  assert.equal(r.proximoCorte, "2026-04-15");
  assert.equal(r.diasParaCorte, 13);
  assert.equal(r.fechaLimitePago, "2026-04-05");
  assert.equal(r.diasParaPago, 3);
  assert.equal(r.saldoAlCorte, 4000); // 4500 - 500 pagado post-corte
  assert.equal(r.saldoCicloActual, 3000);
  assert.equal(r.saldoActual, 7000); // 4500 + 3000 - 500
  assert.equal(r.utilizacionPct, 70);
  assert.equal(r.nivelUtilizacion, "amarillo"); // 30%–70% amarillo
  assert.equal(r.alertaPagoProximo, true);
  assert.equal(r.pagoVencido, false);

  // Semáforo estricto
  assert.equal(nivelUtilizacionDe(29.9), "verde");
  assert.equal(nivelUtilizacionDe(30), "amarillo");
  assert.equal(nivelUtilizacionDe(70), "amarillo");
  assert.equal(nivelUtilizacionDe(70.1), "rojo");
});

test("maneja cierre día 31 en febrero y due_day en el mismo mes vs mes siguiente", () => {
  // Febrero 2026 (no bisiesto): día 31 -> 28 de febrero; due_day 20 -> 20 de marzo
  const f1 = calcularFechasCiclo(31, 20, "2026-03-10");
  assert.equal(f1.ultimoCorte, "2026-02-28");
  assert.equal(f1.proximoCorte, "2026-03-31");
  assert.equal(f1.fechaLimiteUltimoCorte, "2026-03-20");

  // due_day > closing_day (corte día 5, pago día 25 del mismo mes)
  const f2 = calcularFechasCiclo(5, 25, "2026-03-10");
  assert.equal(f2.ultimoCorte, "2026-03-05");
  assert.equal(f2.proximoCorte, "2026-04-05");
  assert.equal(f2.fechaLimiteUltimoCorte, "2026-03-25");

  // Cambio de año (corte 20 dic, pago 10 ene)
  const f3 = calcularFechasCiclo(20, 10, "2026-12-28");
  assert.equal(f3.ultimoCorte, "2026-12-20");
  assert.equal(f3.proximoCorte, "2027-01-20");
  assert.equal(f3.fechaLimiteUltimoCorte, "2027-01-10");
});

test("MSI divide en centavos exactos, reserva el límite total y solo cobra la mensualidad en cada ciclo", () => {
  const cuotas = dividirEnMensualidades(100, 3, "2026-01-31");
  assert.deepEqual(
    cuotas.map(c => ({ n: c.installment_number, total: c.installments_total, monto: c.monto, fecha: c.fecha })),
    [
      { n: 1, total: 3, monto: 33.34, fecha: "2026-01-31" },
      { n: 2, total: 3, monto: 33.33, fecha: "2026-02-28" },
      { n: 3, total: 3, monto: 33.33, fecha: "2026-03-31" },
    ],
  );
  const suma = Math.round(cuotas.reduce((s, c) => s + c.monto, 0) * 100) / 100;
  assert.equal(suma, 100);

  const card = tarjeta({ credit_limit: 1000, closing_day: 15, due_day: 5 });
  const filasMsi: FilaFinanciera[] = cuotas.map(c =>
    mov(c.monto, "egreso", c.fecha, {
      cuenta_id: null,
      credit_card_id: card.id,
      metodo_pago: "credito",
      installments_total: c.installments_total,
      installment_number: c.installment_number,
    }),
  );

  // El 20 de febrero: cuota 1 (31-ene) ya cerró el 15-feb; cuota 2 (28-feb) está en ciclo actual; cuota 3 (31-mar) es MSI futuro
  const res = resumirTarjetasCredito([card], filasMsi, "2026-02-20");
  const c = res.tarjetas[0];
  assert.equal(c.saldoActual, 100); // toda la deuda ocupa línea de crédito
  assert.equal(c.limiteDisponible, 900);
  assert.equal(c.saldoAlCorte, 33.34); // solo la cuota 1 vencida al corte del 15-feb
  assert.equal(c.saldoCicloActual, 33.33); // cuota 2 en el ciclo actual
  assert.equal(c.msiFuturo, 33.33); // cuota 3 futura
  assert.equal(c.proximosMsi.length, 1);
  assert.equal(c.ciclosAnteriores[0].movimientos.length, 1);
  assert.equal(c.cicloActual.movimientos.length, 1);
});

test("construirGuiaTarjeta arma plan paso a paso con fechas reales y detecta bancos precargados", () => {
  const card = tarjeta({ name: "Nu Crédito", credit_limit: 10000, closing_day: 15, due_day: 5 });
  const filas: FilaFinanciera[] = [
    mov(2000, "egreso", "2026-03-10", { cuenta_id: null, credit_card_id: card.id, metodo_pago: "credito" }),
    mov(750, "egreso", "2026-03-22", { cuenta_id: null, credit_card_id: card.id, metodo_pago: "credito" }),
  ];
  const resumen = resumirTarjetaCredito(card, filas, "2026-04-02");
  const guia = construirGuiaTarjeta(resumen, "2026-04-02");

  assert.equal(guia.pasos.length, 3);
  assert.equal(guia.pasos[0].estado, "urgente"); // faltan 3 días (<= 5) para el 5-abr
  assert.equal(guia.pasos[0].monto, 2000);
  assert.equal(guia.pasos[0].fecha, "2026-04-05");
  assert.equal(guia.pasos[1].fecha, "2026-04-15");
  assert.equal(guia.pasos[1].monto, 750);
  assert.equal(guia.pasos[2].fecha, "2026-05-05");
  assert.equal(guia.pasos[2].monto, 750);
  assert.equal(guia.mejorDiaCompra, "2026-04-16");
  assert.equal(guia.fechaPagoMejorDia, "2026-06-05");
  assert.equal(guia.diasFinanciamientoGratis, 50);
  assert.equal(guia.limiteSaludable30, 3000);
  assert.equal(guia.usoSaludable, true);

  assert.equal(detectarBanco("BBVA")?.id, "bbva");
  assert.equal(detectarBanco(null, "Nu Crédito")?.id, "nu");
  assert.equal(detectarBanco("Mercado Pago")?.id, "mercadopago");
  assert.equal(detectarBanco("Revolut")?.id, "revolut");
});

test("adelantar un pago fijo (ej. Diri del mes siguiente) se carga hoy y deja cubierto el mes futuro", () => {
  const cuentas = [cuenta("principal")];
  const card = tarjeta({ id: "cc-nu", name: "Nu Crédito" });
  const filas: FilaFinanciera[] = [
    mov(200, "egreso", "2026-04-05", {
      cuenta_id: null,
      credit_card_id: card.id,
      metodo_pago: "credito",
      gasto_recurrente_id: "rec-diri",
      periodo_cubierto: "2026-04-01",
    }),
    mov(200, "egreso", "2026-04-20", {
      cuenta_id: null,
      credit_card_id: card.id,
      metodo_pago: "credito",
      gasto_recurrente_id: "rec-diri",
      periodo_cubierto: "2026-05-01",
    }),
  ];

  const abril = calcularMes(cuentas, filas, [], 2026, 4, "2026-04-22", [card], filas);
  assert.deepEqual(abril.recurrentesCobrados, ["rec-diri"]);
  assert.deepEqual(abril.recurrentesAdelantados, { "rec-diri": ["2026-05-01"] });
  assert.equal(abril.egresos, 400);

  const mayo = calcularMes(cuentas, filas, [], 2026, 5, "2026-05-02", [card], filas);
  assert.deepEqual(mayo.recurrentesCobrados, ["rec-diri"]);
  assert.equal(mayo.egresos, 0);
});
