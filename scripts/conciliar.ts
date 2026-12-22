/**
 * Concilia el libro de un usuario: recalcula cada mes con una suma aparte, en
 * centavos enteros, y la compara con lo que muestra la app.
 *
 * Solo lee (cualquier petición que no sea GET se bloquea) y no imprime
 * importes ni conceptos, solo conteos y diferencias.
 *
 *   npx tsx scripts/conciliar.ts <user_id>
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { createClient } from "@supabase/supabase-js";
import { calcularTotalesDetallados } from "../lib/dashboard/calculations";
import { hoyISOEnMexico, mesSiguiente } from "../lib/dates";
import { MONTO_MAXIMO } from "../lib/format";
import { resumirLibro } from "../lib/finance/ledger";
import { calcularTendenciaYComparativa } from "../lib/finance/trends";
import type { CuentaFinanciera, FilaFinanciera, TraspasoFinanciero } from "../lib/finance/types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const userId = process.argv[2] || process.env.SEED_USER_ID;

if (!url || !secret || !userId) {
  console.error("Faltan URL/secret o user_id. Uso: npx tsx scripts/conciliar.ts <user_id>");
  process.exit(1);
}

const db = createClient(url, secret, {
  auth: { persistSession: false },
  global: {
    fetch: (entrada, init) => {
      if ((init?.method ?? "GET") !== "GET") throw new Error("Bloqueado: la conciliación solo lee.");
      return fetch(entrada, init);
    },
  },
});

async function todas<T>(tabla: string, select = "*"): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db.from(tabla).select(select).eq("user_id", userId!).order("id").range(desde, desde + 999);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    filas.push(...(data as T[]));
    if (data.length < 1000) return filas;
  }
}

/** Lee los dígitos del texto: no comparte el redondeo de la app, para que un error ahí se note. */
function centavosDe(valor: unknown): number {
  const [, signo, enteros, decimales = ""] = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(valor)) ?? [];
  if (enteros === undefined) throw new Error("Hay un importe ilegible.");
  return (signo ? -1 : 1) * (Number(enteros) * 100 + Number(`${decimales}00`.slice(0, 2)));
}

const ENTRADAS = ["ingreso", "apoyo", "rendimiento", "reembolso", "financiacion", "ajuste_entrada", "ingreso_pendiente"];

async function main() {
  const [cuentas, transacciones, transferencias] = await Promise.all([
    todas<CuentaFinanciera>("cuentas_financieras"),
    todas<FilaFinanciera>("transacciones", "*, categoria:categorias(id, nombre, tipo, grupo)"),
    todas<TraspasoFinanciero>("transferencias"),
  ]);
  const movimientos = transacciones.filter(t => !t.eliminado_en);
  const traspasos = transferencias.filter(t => !t.eliminado_en);
  const hoy = hoyISOEnMexico();
  const meses = [...new Set([...movimientos, ...traspasos].map(t => t.fecha.slice(0, 7)))].sort();
  const porMetodo = (metodo?: string) => cuentas.find(c => c.codigo === (metodo === "efectivo" ? "efectivo" : "principal"))!.id;

  let comprobaciones = 0;
  const diferencias: string[] = [];
  const comparar = (que: string, app: number, esperado: number) => {
    comprobaciones += 1;
    if (Math.round(app * 100) !== esperado) diferencias.push(que);
  };

  for (const clave of meses) {
    const [anio, mes] = clave.split("-").map(Number);
    const sig = mesSiguiente(anio, mes);
    const inicio = `${clave}-01`;
    const fin = `${sig.anio}-${String(sig.mes).padStart(2, "0")}-01`;
    const hasta = movimientos.filter(t => t.fecha < fin);
    const traspasosHasta = traspasos.filter(t => t.fecha < fin);

    const saldo = new Map(cuentas.map(c => [c.id, 0]));
    const sumar = (id: string, valor: number) => saldo.set(id, saldo.get(id)! + valor);
    let ingresos = 0;
    let gastos = 0;
    for (const t of hasta) {
      const naturaleza = t.naturaleza ?? t.categoria!.tipo;
      const valor = centavosDe(t.monto);
      const cuenta = t.cuenta_id ?? porMetodo(t.metodo_pago);
      if (naturaleza === "traspaso") {
        sumar(cuenta, -valor);
        sumar(t.cuenta_destino_id!, valor);
      } else {
        sumar(cuenta, ENTRADAS.includes(naturaleza) ? valor : -valor);
      }
      if (t.fecha < inicio) continue;
      if (["ingreso", "apoyo", "rendimiento"].includes(naturaleza)) ingresos += valor;
      if (naturaleza === "egreso") gastos += valor;
      if (naturaleza === "reembolso") gastos -= valor;
    }
    for (const t of traspasosHasta) {
      sumar(t.cuenta_origen_id ?? porMetodo(t.origen), -centavosDe(t.monto));
      sumar(t.cuenta_destino_id ?? porMetodo(t.destino), centavosDe(t.monto));
    }

    const libro = resumirLibro(cuentas, hasta, traspasosHasta, inicio, fin);
    libro.cuentas.forEach((c, i) => comparar(`${clave}: saldo de la cuenta ${i + 1}`, c.saldo, saldo.get(c.id)!));
    comparar(`${clave}: disponible`, libro.disponible, cuentas.filter(c => !c.excluida_disponible).reduce((s, c) => s + saldo.get(c.id)!, 0));
    comparar(`${clave}: ingresos`, libro.ingresosTrabajo + libro.apoyos + libro.rendimientosNetos, ingresos);
    comparar(`${clave}: gastos`, calcularTotalesDetallados(hasta.filter(t => t.fecha >= inicio)).egresos, gastos);
    const punto = calcularTendenciaYComparativa(cuentas, hasta, traspasosHasta, anio, mes, 6, hoy).tendencia6Meses.at(-1)!;
    comparar(`${clave}: ingresos en la gráfica`, punto.ingresos, ingresos);
    comparar(`${clave}: gastos en la gráfica`, punto.gastos, gastos);
  }

  const pagos = movimientos.filter(t => t.gasto_recurrente_id).map(t => `${t.gasto_recurrente_id}${t.fecha.slice(0, 7)}`);
  console.log("Leído:", { cuentas: cuentas.length, movimientos: movimientos.length, traspasos: traspasos.length, meses: meses.length });
  console.log("Revisión:", {
    sinCuenta: movimientos.filter(t => !t.cuenta_id).length,
    sinCategoria: movimientos.filter(t => !t.categoria).length,
    montoFueraDeRango: movimientos.filter(t => !(Number(t.monto) > 0 && Number(t.monto) <= MONTO_MAXIMO)).length,
    conFechaFutura: movimientos.filter(t => t.fecha > hoy).length,
    pagosFijosRepetidosEnUnMes: pagos.length - new Set(pagos).size,
    porRevisar: movimientos.filter(t => t.requiere_revision).length,
  });
  console.log("Conciliación:", { comprobaciones, diferencias: diferencias.length });
  for (const d of diferencias) console.log(`  ✗ ${d}`);
  if (diferencias.length) process.exitCode = 1;
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
