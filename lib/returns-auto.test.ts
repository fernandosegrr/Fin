import assert from "node:assert/strict";
import test from "node:test";
import {
  calcularRendimientosAutomaticosPendientes,
  estimarRendimientosPendientes,
  ETIQUETA_RENDIMIENTO_AUTO,
} from "./finance/returns";
import { claveRendimientoAutomatico } from "./dashboard/returns-sync";
import type { CuentaFinanciera, FilaFinanciera, TraspasoFinanciero } from "./finance/types";

const cuenta = (
  id: string,
  tipo: CuentaFinanciera["tipo"] = "ahorro",
  extra: Partial<CuentaFinanciera> = {},
): CuentaFinanciera => ({
  id,
  user_id: "user-1",
  codigo: id,
  nombre: id,
  tipo,
  metodo_pago: "tarjeta",
  banco: "Revolut",
  excluida_disponible: tipo !== "principal",
  archivada: false,
  grupo_rendimiento: "revolut-personal-mxn",
  rendimiento_desde: "2026-11-05",
  tasa_anual: 15,
  tasa_excedente: 7,
  tasa_superior: 4.5,
  retencion_anual: 0.9,
  limite_preferente: 25000,
  limite_segundo_tramo: 1000000,
  plan: "Plus",
  rendimiento_automatico: true,
  ...extra,
});

const mov = (
  monto: number,
  naturaleza: FilaFinanciera["naturaleza"],
  cuentaId = "ahorro",
  fecha = "2026-11-05",
  extra: Partial<FilaFinanciera> = {},
): FilaFinanciera => ({
  id: crypto.randomUUID(),
  user_id: "user-1",
  categoria_id: "cat",
  monto,
  fecha,
  descripcion: null,
  creado_en: fecha,
  categoria: { id: "cat", nombre: "Categoría", tipo: naturaleza === "egreso" ? "egreso" : "ingreso", grupo: null },
  cuenta_id: cuentaId,
  naturaleza,
  ...extra,
});

test("estimarRendimientosPendientes O(N + D) coincide exactamente con traspasos y retiros multi-día", () => {
  const cuentas = [cuenta("principal", "principal"), cuenta("ahorro", "ahorro")];
  const filas = [
    mov(2000, "ingreso", "principal", "2026-11-01"),
    mov(100, "egreso", "principal", "2026-11-06"),
  ];
  const traspasos: TraspasoFinanciero[] = [
    {
      id: "t1",
      user_id: "user-1",
      monto: 1046.4,
      origen: "tarjeta",
      destino: "tarjeta",
      cuenta_origen_id: "principal",
      cuenta_destino_id: "ahorro",
      fecha: "2026-11-05",
      descripcion: "Ahorro",
      creado_en: "2026-11-05",
    },
  ];
  const est = estimarRendimientosPendientes(cuentas, filas, traspasos, "2026-11-07");
  const ahorro = est.cuentas.find(c => c.cuentaId === "ahorro")!;
  // Día 1 (2026-11-05): 1046.40 -> bruto 0.43, ret 0.02, neto 0.41
  // Día 2 (2026-11-06): 1046.81 -> bruto 0.44, ret 0.03, neto 0.41 -> acumulado 0.82
  assert.equal(ahorro.bruto, 0.87);
  assert.equal(ahorro.retencion, 0.05);
  assert.equal(ahorro.neto, 0.82);
  assert.equal(ahorro.saldoProyectado, 1047.22);
});

test("calcularRendimientosAutomaticosPendientes conserva residuos entre días ya acreditados y evita duplicados", () => {
  const cuentas = [cuenta("ahorro", "ahorro")];
  const filasIniciales = [mov(1046.4, "ingreso", "ahorro", "2026-11-05")];

  // Al 2026-11-07 deben estar pendientes los días devengados 2026-11-05 (acreditado 2026-11-06) y 2026-11-06 (acreditado 2026-11-07)
  const pendientes = calcularRendimientosAutomaticosPendientes(cuentas, filasIniciales, [], "2026-11-07");
  assert.equal(pendientes.length, 2);
  assert.equal(pendientes[0].fecha, "2026-11-06");
  assert.equal(pendientes[0].neto, 0.41);
  assert.equal(pendientes[1].fecha, "2026-11-07");
  assert.equal(pendientes[1].bruto, 0.44);
  assert.equal(pendientes[1].retencion, 0.03);
  assert.equal(pendientes[1].neto, 0.41);

  // Si ya se acreditó automáticamente el del 2026-11-06, solo debe quedar pendiente el del 2026-11-07,
  // conservando las fracciones acumuladas del primer día!
  const conPrimerAuto = [
    ...filasIniciales,
    mov(0.41, "rendimiento", "ahorro", "2026-11-06", {
      interes_bruto: 0.43,
      impuesto_retenido: 0.02,
      etiquetas: [ETIQUETA_RENDIMIENTO_AUTO],
    }),
  ];
  const soloSegundo = calcularRendimientosAutomaticosPendientes(cuentas, conPrimerAuto, [], "2026-11-07");
  assert.equal(soloSegundo.length, 1);
  assert.equal(soloSegundo[0].fecha, "2026-11-07");
  assert.equal(soloSegundo[0].bruto, 0.44);
  assert.equal(soloSegundo[0].retencion, 0.03);
  assert.equal(soloSegundo[0].neto, 0.41);
});

test("calcularRendimientosAutomaticosPendientes omite cuentas pausadas y reancla con conciliación manual", () => {
  const pausada = cuenta("pausada", "ahorro", { rendimiento_automatico: false });
  const activa = cuenta("activa", "ahorro", { rendimiento_automatico: true });
  const filas = [
    mov(25000, "ingreso", "pausada", "2026-11-05"),
    mov(25000, "ingreso", "activa", "2026-11-05"),
    mov(10, "ajuste_entrada", "activa", "2026-11-06"),
  ];
  const res = calcularRendimientosAutomaticosPendientes([pausada, activa], filas, [], "2026-11-08");
  assert.ok(res.every(r => r.cuentaId === "activa"));
  // Reanclada en 2026-11-06: devenga 2026-11-06 (fecha 2026-11-07) y 2026-11-07 (fecha 2026-11-08)
  assert.deepEqual(res.map(r => r.fecha), ["2026-11-07", "2026-11-08"]);
  // Con $50,000 conjuntos (pausada + activa) > $25,000, tasa ponderada baja a ~11%
  assert.ok(res[0].tasaPonderada < 15);
});

test("claveRendimientoAutomatico genera UUID determinista y único por usuario, cuenta y fecha", async () => {
  const a = await claveRendimientoAutomatico("u1", "c1", "2026-11-06");
  const b = await claveRendimientoAutomatico("u1", "c1", "2026-11-06");
  const c = await claveRendimientoAutomatico("u1", "c1", "2026-11-07");
  const d = await claveRendimientoAutomatico("u2", "c1", "2026-11-06");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
