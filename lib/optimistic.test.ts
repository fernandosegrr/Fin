import assert from "node:assert/strict";
import test from "node:test";
import type { NuevaTransaccion } from "./dashboard/transactions";
import { calcularMes } from "./finance/month-balance";
import { filaProvisional, sumarAPresupuestos, sumarMovimiento } from "./finance/optimistic";
import { DESTINOS_GASTO, etiquetasConDestino } from "./finance/spending";
import type { CuentaFinanciera, FilaFinanciera, NaturalezaMovimiento } from "./finance/types";
import type { Categoria, PresupuestoConGasto, Transferencia } from "./types";

const cuenta = (id: string, codigo: string, metodo_pago: "efectivo" | "tarjeta", excluida_disponible = false) => ({
  id, codigo, metodo_pago, excluida_disponible, user_id: "u", nombre: codigo, tipo: "principal", banco: null, archivada: false, grupo_rendimiento: null,
  rendimiento_desde: null, tasa_anual: 0, tasa_excedente: 0, tasa_superior: 0, retencion_anual: 0, limite_preferente: 0, limite_segundo_tramo: 0, plan: null,
}) as CuentaFinanciera;
const cuentas = [cuenta("c1", "principal", "tarjeta"), cuenta("c2", "efectivo", "efectivo"), cuenta("c3", "ahorro", "tarjeta", true)];
const categorias: Categoria[] = [
  { id: "k1", user_id: "u", nombre: "Comida", tipo: "egreso", grupo: "variable" },
  { id: "k2", user_id: "u", nombre: "Renta", tipo: "egreso", grupo: "fijo" },
  { id: "k3", user_id: "u", nombre: "Salidas en pareja", tipo: "egreso", grupo: null },
  { id: "k4", user_id: "u", nombre: "Nómina", tipo: "ingreso", grupo: null },
  { id: "k5", user_id: "u", nombre: "Proyectos", tipo: "ingreso", grupo: null },
];
const clientes = [null, { id: "x1", user_id: "u", nombre: "Acme", creado_en: "" }];

/** Aleatorio con semilla: un fallo se puede repetir. */
function azar(semilla: number) {
  let s = semilla;
  return (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
}
const dos = (n: number) => String(n).padStart(2, "0");
const ordenar = (filas: FilaFinanciera[]) => [...filas].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en) || a.id.localeCompare(b.id));

function nuevo(r: ReturnType<typeof azar>, i: number, fecha: string) {
  const categoria = categorias[r(categorias.length)];
  const cliente = categoria.tipo === "ingreso" ? clientes[r(2)] : null;
  const c = cuentas[r(3)];
  const datos: NuevaTransaccion & { clave_solicitud: string; fecha: string } = {
    categoria_id: categoria.id, monto: (1 + r(900_000)) / 100, descripcion: r(3) ? `Concepto ${r(9)}` : null, fecha, naturaleza: categoria.tipo,
    cuenta_id: c.id, metodo_pago: c.metodo_pago, cliente_id: cliente?.id ?? null, clave_solicitud: `s${i}`, requiere_revision: r(5) === 0,
    gasto_recurrente_id: categoria.id === "k1" && r(6) === 0 ? "g1" : null,
    etiquetas: categoria.tipo === "egreso" ? etiquetasConDestino([], DESTINOS_GASTO[r(4)]) : [],
  };
  return { ...filaProvisional(datos, categoria, cliente as never), id: `t${dos(i)}`, creado_en: `2026-12-01T00:00:${dos(i % 60)}.${dos(i)}Z` };
}

/** Lo que no afecta a ninguna cifra: el orden entre importes iguales, y la estimación de rendimientos, que se recalcula al recargar. */
function comparable(mes: ReturnType<typeof calcularMes>) {
  const copia = structuredClone(mes);
  const f = copia.finanzas!;
  delete f.estimacionRendimientos;
  copia.egresosPorCategoria.sort((a, b) => a.categoria_id.localeCompare(b.categoria_id));
  copia.ingresosPorCliente.sort((a, b) => a.nombre.localeCompare(b.nombre));
  copia.recurrentesCobrados.sort();
  for (const g of [...Object.values(f.gastosDestino!.mes), ...Object.values(f.gastosDestino!.historico)]) g.movimientos.sort((a, b) => a.id.localeCompare(b.id));
  return { ...copia, finanzas: { ...f, compras: { ...f.compras, mayores: f.compras.mayores.map(t => t.monto) } } };
}

test("adelantar un movimiento da lo mismo, al centavo, que recalcular el mes entero", () => {
  let sumados = 0;
  for (let semilla = 1; semilla <= 150; semilla++) {
    const r = azar(semilla);
    const hoy = `2026-12-${dos(1 + r(31))}`;
    const filas: FilaFinanciera[] = [];
    const cantidad = r(30);
    for (let i = 0; i < cantidad; i++) {
      const fila = nuevo(r, i, `2026-${dos(9 + r(4))}-${dos(1 + r(28))}`) as FilaFinanciera;
      const otra = (["reembolso", "retencion", "apoyo", "ajuste_salida", "egreso_pendiente"] as NaturalezaMovimiento[])[r(12)];
      filas.push(otra ? { ...fila, naturaleza: otra } : fila);
    }
    const traspasos = [{ id: "m1", user_id: "u", monto: 100.01, origen: "tarjeta", destino: "tarjeta", cuenta_origen_id: "c1", cuenta_destino_id: "c3", fecha: "2026-12-02", descripcion: null, creado_en: "" }] as unknown as Transferencia[];
    // Varios seguidos: los redondeos no deben acumularse.
    let libro = ordenar(filas);
    let vista = calcularMes(cuentas, libro, traspasos, 2026, 12, hoy);
    for (let n = 0; n < 4; n++) {
      const fila = nuevo(r, 40 + n, `2026-12-${dos(1 + r(31))}`);
      vista = sumarMovimiento(vista, fila);
      libro = ordenar([fila, ...libro]);
      assert.deepEqual(comparable(vista), comparable(calcularMes(cuentas, libro, traspasos, 2026, 12, hoy)), `semilla ${semilla}, movimiento ${n}`);
      sumados++;
    }
  }
  assert.equal(sumados, 600);
});

test("no se adelanta lo que ya llegó, lo de otro mes ni lo que depende de otras filas", () => {
  const fila = nuevo(azar(7), 1, "2026-12-10");
  const con = calcularMes(cuentas, [fila], [], 2026, 12, "2026-12-22");
  assert.equal(sumarMovimiento(con, { ...fila, id: "provisional" }), con, "el mismo movimiento no se cuenta dos veces");
  const vacio = calcularMes(cuentas, [], [], 2026, 12, "2026-12-22");
  assert.equal(sumarMovimiento(vacio, { ...fila, fecha: "2026-11-30" }), vacio);
  assert.equal(sumarMovimiento(vacio, { ...fila, fecha: "2027-01-01" }), vacio);
  assert.equal(sumarMovimiento(vacio, { ...fila, naturaleza: "traspaso" }), vacio);
  assert.equal(sumarMovimiento(vacio, { ...fila, cuenta_id: "desconocida" }), vacio);
});

test("un gasto adelantado también cuenta en su presupuesto, y un ingreso no", () => {
  const presupuestos = categorias.slice(0, 2).map(categoria => ({ categoria, presupuesto: null, gastado: 0.1 })) as PresupuestoConGasto[];
  const gasto = filaProvisional({ categoria_id: "k1", monto: 0.2, descripcion: null, fecha: "2026-12-10", cuenta_id: "c1", clave_solicitud: "s" }, categorias[0]);
  assert.deepEqual(sumarAPresupuestos(presupuestos, gasto).map(p => p.gastado), [0.3, 0.1]);
  assert.equal(sumarAPresupuestos(presupuestos, { ...gasto, naturaleza: "ingreso" }), presupuestos);
});
