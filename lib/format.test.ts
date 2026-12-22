import assert from "node:assert/strict";
import test from "node:test";
import { errorDeMonto, MONTO_MAXIMO, parsearMonto, parsearTasa } from "./format";
import { montoPositivo } from "./dashboard/validation";

test("los miles se leen igual que como los muestra la app y la coma decimal sigue funcionando", () => {
  assert.equal(parsearMonto("1,500"), 1500);
  assert.equal(parsearMonto("1,234,567.89"), 1_234_567.89);
  assert.equal(parsearMonto("12,50"), 12.5);
  assert.equal(parsearMonto(" 45.10 "), 45.1);
  for (const ambiguo of ["1,50,000", "1.500,25", "12.345", "1e5", "$100", "10 000", ""]) {
    assert.ok(Number.isNaN(parsearMonto(ambiguo)), ambiguo);
  }
});

test("cada importe inválido explica qué corregir", () => {
  assert.equal(errorDeMonto("1,500"), null);
  assert.equal(errorDeMonto("0", { permitirCero: true }), null);
  assert.match(errorDeMonto("  ")!, /Escribe el monto\./);
  assert.match(errorDeMonto("abc")!, /solo con números/);
  assert.match(errorDeMonto("12.345")!, /solo con números/);
  assert.match(errorDeMonto("0")!, /mayor a 0/);
  assert.match(errorDeMonto("-5")!, /mayor a 0/);
  assert.match(errorDeMonto("-5", { permitirCero: true })!, /negativo/);
  assert.match(errorDeMonto("99999999999999999")!, /máximo/);
});

test("el servidor aplica el mismo tope aunque la petición no venga del formulario", () => {
  assert.equal(montoPositivo(MONTO_MAXIMO), MONTO_MAXIMO);
  assert.throws(() => montoPositivo(MONTO_MAXIMO + 0.01), /no puede superar/);
  assert.throws(() => montoPositivo(Infinity));
  assert.throws(() => montoPositivo(NaN));
});

test("las tasas conservan los cuatro decimales que guarda la base", () => {
  assert.equal(parsearTasa("7.1234"), 7.1234);
  assert.equal(parsearTasa("15"), 15);
  assert.equal(parsearTasa("4,5"), 4.5);
  assert.ok(Number.isNaN(parsearTasa("siete")));
  assert.ok(Number.isNaN(parsearTasa("-1")));
});
