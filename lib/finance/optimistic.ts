import type { BalanceMensual } from "@/lib/dashboard/balance";
import type { NuevaTransaccion } from "@/lib/dashboard/transactions";
import { rangoDelMes } from "@/lib/dates";
import type { Categoria, Cliente, PresupuestoConGasto } from "@/lib/types";
import { centavos, naturalezaDe } from "./ledger";
import { destinoDelGasto, type ResumenGastosDestino } from "./spending";
import type { FilaFinanciera } from "./types";

type Mes = BalanceMensual["actual"];
export type FilaProvisional = FilaFinanciera & { clave_solicitud: string; pendiente?: boolean };

const mas = (valor: number, cent: number) => (centavos(valor) + cent) / 100;

/** La fila tal como quedará guardada, para enseñarla antes de que responda el servidor. */
export function filaProvisional(nuevo: NuevaTransaccion & { clave_solicitud: string; fecha: string }, categoria: Categoria, cliente?: Cliente | null): FilaProvisional {
  return {
    id: `provisional-${nuevo.clave_solicitud}`,
    user_id: categoria.user_id ?? "",
    categoria_id: categoria.id,
    monto: nuevo.monto,
    fecha: nuevo.fecha,
    descripcion: nuevo.descripcion?.trim() || null,
    metodo_pago: nuevo.metodo_pago,
    gasto_recurrente_id: nuevo.gasto_recurrente_id ?? null,
    cliente_id: nuevo.cliente_id ?? null,
    creado_en: new Date().toISOString(),
    naturaleza: nuevo.naturaleza ?? categoria.naturaleza ?? categoria.tipo,
    cuenta_id: nuevo.cuenta_id ?? null,
    etiquetas: nuevo.etiquetas ?? [],
    requiere_revision: nuevo.requiere_revision ?? false,
    motivo_revision: nuevo.motivo_revision ?? null,
    clave_solicitud: nuevo.clave_solicitud,
    categoria: { id: categoria.id, nombre: categoria.nombre, tipo: categoria.tipo, grupo: categoria.grupo },
    cliente: cliente ? { id: cliente.id, nombre: cliente.nombre } : null,
    pendiente: true,
  };
}

/** Solo gastos e ingresos normales en cuentas líquidas: crédito, MSI, préstamos, traspasos y rendimientos pasan directo al servidor. */
export function sePuedeAdelantar(
  naturaleza: string | null | undefined,
  creditCardId?: string | null,
  installmentsTotal?: number | null,
): boolean {
  if (creditCardId || installmentsTotal) return false;
  return naturaleza === "egreso" || naturaleza === "ingreso";
}

/**
 * El mes con un movimiento más, sin volver a leer el libro. Se usa durante el
 * instante entre pulsar Guardar y recibir los datos reales, que lo sustituyen.
 * `lib/optimistic.test.ts` exige que coincida con `calcularMes` al centavo.
 */
export function sumarMovimiento(actual: Mes, fila: FilaProvisional): Mes {
  const f = actual.finanzas;
  const naturaleza = naturalezaDe(fila);
  const { inicio, finExclusivo } = rangoDelMes(actual.anio, actual.mes);
  const cuenta = f?.cuentas.find(c => c.id === fila.cuenta_id);
  if (!f || !cuenta || !fila.categoria || !sePuedeAdelantar(naturaleza) || fila.fecha < inicio || fila.fecha >= finExclusivo) return actual;
  // Otra recarga (p. ej. la de tiempo real) pudo traer ya este mismo movimiento.
  if (actual.transacciones.some(t => t.clave_solicitud === fila.clave_solicitud)) return actual;

  const monto = centavos(fila.monto);
  const esIngreso = naturaleza === "ingreso";
  const delta = esIngreso ? monto : -monto;
  const ingreso = esIngreso ? monto : 0;
  const gasto = esIngreso ? 0 : monto;
  const enDisponible = cuenta.excluida_disponible ? 0 : delta;

  const transacciones = [fila, ...actual.transacciones].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en) || a.id.localeCompare(b.id));
  const metodo = (nombre: "efectivo" | "tarjeta", totales: Mes["totalesEfectivo"]) => {
    const delMovimiento = (fila.metodo_pago === "efectivo" ? "efectivo" : "tarjeta") === nombre;
    const deLaCuenta = cuenta.metodo_pago === nombre ? enDisponible : 0;
    return {
      ingresos: mas(totales.ingresos, delMovimiento ? ingreso : 0),
      egresos: mas(totales.egresos, delMovimiento ? gasto : 0),
      neto: mas(totales.neto, deLaCuenta),
      saldo: mas(totales.saldo, deLaCuenta),
    };
  };
  const esFijo = Boolean(fila.gasto_recurrente_id) || fila.categoria.grupo === "fijo";

  function acumular<T extends { monto: number }>(lista: T[], esElMismo: (x: T) => boolean, nuevo: T): T[] {
    const siguiente = lista.some(esElMismo) ? lista.map(x => (esElMismo(x) ? { ...x, monto: mas(x.monto, monto) } : x)) : [...lista, nuevo];
    return siguiente.sort((a, b) => b.monto - a.monto);
  }

  function conDestino(resumen: ResumenGastosDestino): ResumenGastosDestino {
    const destino = destinoDelGasto(fila);
    const grupo = resumen[destino];
    const movimiento = { id: fila.id, fecha: fila.fecha, concepto: fila.descripcion || fila.categoria!.nombre, categoria: fila.categoria!.nombre, monto: Number(fila.monto) };
    return {
      ...resumen,
      [destino]: {
        total: mas(grupo.total, monto),
        cantidad: grupo.cantidad + 1,
        movimientos: [movimiento, ...grupo.movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.monto - a.monto),
      },
    };
  }

  const consumo = mas(f.consumo, gasto);
  const cantidadCompras = f.compras.cantidad + (esIngreso ? 0 : 1);
  const ingresos = mas(actual.ingresos, ingreso);
  const egresos = mas(actual.egresos, gasto);

  let comparativaMesAnterior = f.comparativaMesAnterior;
  if (comparativaMesAnterior) {
    const { diaCorte, ingresosAnteriorAlCorte = comparativaMesAnterior.ingresosAnterior, gastosAnteriorAlCorte = comparativaMesAnterior.gastosAnterior } = comparativaMesAnterior;
    let entro = 0, salio = 0;
    for (const t of transacciones) {
      if (diaCorte && Number(t.fecha.slice(8, 10)) > diaCorte) continue;
      const n = naturalezaDe(t);
      if (n === "ingreso" || n === "apoyo" || n === "rendimiento") entro += centavos(t.monto);
      else if (n === "egreso") salio += centavos(t.monto);
      else if (n === "reembolso") salio -= centavos(t.monto);
    }
    const variacion = (hoy: number, antes: number) => (antes > 0 ? Math.round(((hoy - antes) / antes) * 100) : null);
    comparativaMesAnterior = {
      ...comparativaMesAnterior,
      deltaIngresosPct: variacion(entro, centavos(ingresosAnteriorAlCorte)),
      deltaGastosPct: variacion(salio, centavos(gastosAnteriorAlCorte)),
    };
  }

  return {
    ...actual,
    ingresos,
    egresos,
    balance: mas(actual.balance, delta),
    saldoTotalDisponible: mas(actual.saldoTotalDisponible, enDisponible),
    totalesEfectivo: metodo("efectivo", actual.totalesEfectivo),
    totalesTarjeta: metodo("tarjeta", actual.totalesTarjeta),
    egresosFijos: mas(actual.egresosFijos, esFijo ? gasto : 0),
    egresosVariables: mas(actual.egresosVariables, !esFijo && fila.categoria.grupo === "variable" ? gasto : 0),
    egresosPorCategoria: esIngreso ? actual.egresosPorCategoria
      : acumular(actual.egresosPorCategoria, c => c.categoria_id === fila.categoria_id, { categoria_id: fila.categoria.id, nombre: fila.categoria.nombre, monto: gasto / 100 }),
    ingresosPorCliente: !esIngreso ? actual.ingresosPorCliente
      : acumular(actual.ingresosPorCliente, c => c.cliente_id === (fila.cliente_id ?? null), { cliente_id: fila.cliente_id ?? null, nombre: fila.cliente?.nombre?.trim() || "Sin cliente", monto: ingreso / 100 }),
    recurrentesCobrados: fila.gasto_recurrente_id ? [...new Set([...actual.recurrentesCobrados, fila.gasto_recurrente_id])] : actual.recurrentesCobrados,
    transacciones,
    totalTransaccionesMes: actual.totalTransaccionesMes + 1,
    finanzas: {
      ...f,
      gastosDestino: f.gastosDestino && !esIngreso ? { mes: conDestino(f.gastosDestino.mes), historico: conDestino(f.gastosDestino.historico) } : f.gastosDestino,
      cuentas: f.cuentas.map(c => (c.id === cuenta.id ? { ...c, saldo: mas(c.saldo, delta), variacion: mas(c.variacion, delta) } : c)),
      activos: mas(f.activos, delta),
      disponible: mas(f.disponible, enDisponible),
      ahorro: mas(f.ahorro, delta - enDisponible),
      patrimonio: mas(f.patrimonio, delta),
      ingresosTrabajo: mas(f.ingresosTrabajo, ingreso),
      consumo,
      pendientes: f.pendientes + (fila.requiere_revision ? 1 : 0),
      historicoIngresos: {
        ...f.historicoIngresos,
        trabajo: mas(f.historicoIngresos.trabajo, ingreso),
        total: mas(f.historicoIngresos.total, ingreso),
        entradas: mas(f.historicoIngresos.entradas, ingreso),
        desde: f.historicoIngresos.desde && f.historicoIngresos.desde < fila.fecha ? f.historicoIngresos.desde : fila.fecha,
      },
      compras: esIngreso ? f.compras : {
        cantidad: cantidadCompras,
        promedio: Math.round(centavos(consumo) / cantidadCompras) / 100,
        mayores: [...f.compras.mayores, fila].sort((a, b) => centavos(b.monto) - centavos(a.monto)).slice(0, 5),
      },
      tendencia6Meses: f.tendencia6Meses?.map(p => (p.anio === actual.anio && p.mes === actual.mes ? { ...p, ingresos: mas(p.ingresos, ingreso), gastos: mas(p.gastos, gasto) } : p)),
      comparativaMesAnterior,
    },
  };
}

/** Lo gastado de cada límite con un gasto más. */
export function sumarAPresupuestos(presupuestos: PresupuestoConGasto[], fila: FilaProvisional): PresupuestoConGasto[] {
  if (naturalezaDe(fila) !== "egreso") return presupuestos;
  return presupuestos.map(p => (p.categoria.id === fila.categoria_id ? { ...p, gastado: mas(p.gastado, centavos(fila.monto)) } : p));
}
