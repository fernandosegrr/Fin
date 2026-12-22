import assert from "node:assert/strict";
import test from "node:test";
import { calcularTendenciaYComparativa } from "./finance/trends";
import type { CuentaFinanciera, FilaFinanciera, TraspasoFinanciero } from "./finance/types";

const cuentas: CuentaFinanciera[] = [
  {
    id: "p", user_id: "u", codigo: "principal", nombre: "Principal", tipo: "principal",
    metodo_pago: "tarjeta", banco: null, excluida_disponible: false, archivada: false,
    grupo_rendimiento: null, rendimiento_desde: null, tasa_anual: 0, tasa_excedente: 0,
    tasa_superior: 0, retencion_anual: 0, limite_preferente: 0, limite_segundo_tramo: 0, plan: null,
  },
  {
    id: "a", user_id: "u", codigo: "ahorro", nombre: "Ahorro", tipo: "ahorro",
    metodo_pago: "tarjeta", banco: null, excluida_disponible: true, archivada: false,
    grupo_rendimiento: null, rendimiento_desde: null, tasa_anual: 0, tasa_excedente: 0,
    tasa_superior: 0, retencion_anual: 0, limite_preferente: 0, limite_segundo_tramo: 0, plan: null,
  },
];

const mov = (monto: number, naturaleza: FilaFinanciera["naturaleza"], fecha: string, cuentaId = "p", extra: Partial<FilaFinanciera> = {}): FilaFinanciera => ({
  id: crypto.randomUUID(),
  user_id: "u",
  categoria_id: "c",
  monto,
  fecha,
  descripcion: null,
  creado_en: fecha,
  categoria: { id: "c", nombre: "Cat", tipo: naturaleza === "egreso" ? "egreso" : "ingreso", grupo: null },
  cuenta_id: cuentaId,
  naturaleza,
  ...extra,
});

test("calcularTendenciaYComparativa agrega 6 meses con reembolsos, rendimientos y ahorro neto", () => {
  const filas: FilaFinanciera[] = [
    mov(1000, "ingreso", "2026-11-05"),
    mov(500, "egreso", "2026-11-10"),
    mov(100, "reembolso", "2026-11-12"),
    mov(1500, "ingreso", "2026-12-01"),
    mov(25, "rendimiento", "2026-12-02", "a"),
    mov(200, "egreso", "2026-12-03"),
    mov(300, "traspaso", "2026-12-04", "p", { cuenta_destino_id: "a" }),
  ];
  const traspasos: TraspasoFinanciero[] = [
    {
      id: "tr1", user_id: "u", monto: 150, origen: "tarjeta", destino: "tarjeta",
      cuenta_origen_id: "p", cuenta_destino_id: "a", fecha: "2026-11-15", descripcion: null, creado_en: "2026-11-15",
    },
  ];

  const { tendencia6Meses, comparativaMesAnterior } = calcularTendenciaYComparativa(cuentas, filas, traspasos, 2026, 12, 6);
  assert.equal(tendencia6Meses.length, 6);
  assert.deepEqual(tendencia6Meses.map(p => `${p.anio}-${p.mes}`), [
    "2026-7", "2026-8", "2026-9", "2026-10", "2026-11", "2026-12",
  ]);

  const nov = tendencia6Meses[4];
  assert.equal(nov.ingresos, 1000);
  assert.equal(nov.gastos, 400);
  assert.equal(nov.ahorroNeto, 150);

  const dic = tendencia6Meses[5];
  assert.equal(dic.ingresos, 1525);
  assert.equal(dic.gastos, 200);
  assert.equal(dic.ahorroNeto, 300);
  assert.equal(dic.rendimientos, 25);

  assert.equal(comparativaMesAnterior.ingresosAnterior, 1000);
  assert.equal(comparativaMesAnterior.gastosAnterior, 400);
  assert.equal(comparativaMesAnterior.deltaIngresosPct, 53);
  assert.equal(comparativaMesAnterior.deltaGastosPct, -50);
});

test("calcularTendenciaYComparativa devuelve delta null cuando el mes anterior fue cero", () => {
  const { comparativaMesAnterior } = calcularTendenciaYComparativa(cuentas, [mov(500, "ingreso", "2026-12-01")], [], 2026, 12, 6);
  assert.equal(comparativaMesAnterior.deltaIngresosPct, null);
  assert.equal(comparativaMesAnterior.deltaGastosPct, null);
});

test("con el mes en curso se comparan los mismos días y con un mes cerrado, los meses completos", () => {
  const filas: FilaFinanciera[] = [
    mov(1000, "ingreso", "2026-11-05"), mov(300, "egreso", "2026-11-10"), mov(0.1, "egreso", "2026-11-21"), mov(700, "egreso", "2026-11-28"),
    mov(1000, "ingreso", "2026-12-05"), mov(300, "egreso", "2026-12-10"), mov(0.1, "egreso", "2026-12-21"),
  ];
  const enCurso = calcularTendenciaYComparativa(cuentas, filas, [], 2026, 12, 6, "2026-12-21").comparativaMesAnterior;
  assert.equal(enCurso.diaCorte, 21);
  assert.equal(enCurso.gastosAnteriorAlCorte, 300.1);
  assert.equal(enCurso.gastosAnterior, 1000.1);
  assert.equal(enCurso.deltaGastosPct, 0);

  const cerrado = calcularTendenciaYComparativa(cuentas, filas, [], 2026, 12, 6, "2027-01-15").comparativaMesAnterior;
  assert.equal(cerrado.diaCorte ?? null, null);
  assert.equal(cerrado.deltaGastosPct, -70);
});
