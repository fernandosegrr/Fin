import { reintentarLectura } from "@/lib/supabase/retry";
import { obtenerCuentas } from "@/lib/dashboard/accounts";
import { obtenerMovimientosTarjetas, obtenerTarjetasCredito } from "@/lib/dashboard/credit-cards";
import { leerLibro, obtenerBalanceMensual } from "@/lib/dashboard/balance";
import { obtenerLimitesDelMes, obtenerPresupuestosConCategorias } from "@/lib/dashboard/budgets";
import { obtenerCategorias } from "@/lib/dashboard/categories";
import { obtenerGastosRecurrentes } from "@/lib/dashboard/recurring";
import { obtenerClientes } from "@/lib/dashboard/clients";
import { obtenerMetaAhorro } from "@/lib/dashboard/goals";
import type { Categoria, Cliente, GastoRecurrente, MetaAhorro, PresupuestoConGasto } from "@/lib/types";
import type { BalanceMensual } from "@/lib/dashboard/balance";

export interface DatosDashboard {
  balance: BalanceMensual;
  presupuestos: PresupuestoConGasto[];
  gastosRecurrentes: GastoRecurrente[];
  clientes: Cliente[];
  meta: MetaAhorro | null;
  categorias: Categoria[];
  rendimientosAcreditados?: { cantidad: number; montoNeto: number };
}

/**
 * Carga unificada de TODO el estado del dashboard en una sola Server Action.
 * Nada de lo que se lee depende de otra lectura, así que todo sale en una tanda
 * y el tiempo total es el de la consulta más lenta. Cloudflare Workers admite 6
 * conexiones salientes a la vez: las dos lecturas más ligeras esperan a que
 * termine otra en lugar de abrir la séptima y la octava.
 */
export async function obtenerDatosDashboard(
  anioTarget?: number,
  mesTarget?: number,
): Promise<DatosDashboard> {
  async function cargar<T>(etapa: string, leer: () => Promise<T>): Promise<T> {
    try {
      return await reintentarLectura(leer);
    } catch (error) {
      console.error(`Error definitivo al cargar dashboard (${etapa}):`, error);
      throw error;
    }
  }

  const [[cuentas, tarjetasCredito], libro, limites, [categorias, clientes], [gastosRecurrentes, meta, movimientosTarjetas]] = await Promise.all([
    (async () => [
      await cargar("cuentas", () =>
        obtenerCuentas().catch(error => {
          if (/cuentas_financieras.*(?:schema cache|does not exist)|could not find.*cuentas_financieras/i.test(String(error))) {
            return null;
          }
          throw error;
        }),
      ),
      await cargar("tarjetas de crédito", obtenerTarjetasCredito),
    ] as const)(),
    // El fallo se guarda en vez de lanzarse: sin cuentas (esquema anterior) el libro no se usa.
    cargar("movimientos", () => leerLibro(anioTarget, mesTarget)).then(valor => ({ valor }), (error: unknown) => ({ error })),
    cargar("limites", () => obtenerLimitesDelMes(anioTarget, mesTarget)),
    (async () => [await cargar("categorias", obtenerCategorias), await cargar("clientes", obtenerClientes)] as const)(),
    (async () => [
      await cargar("gastos recurrentes", obtenerGastosRecurrentes),
      await cargar("meta de ahorro", obtenerMetaAhorro),
      await cargar("movimientos tarjetas", obtenerMovimientosTarjetas),
    ] as const)(),
  ]);
  if (cuentas && "error" in libro) throw libro.error;

  // Desde aquí solo se calcula en memoria, salvo que haya rendimientos por acreditar.
  const balance = await cargar("balance", () =>
    obtenerBalanceMensual(anioTarget, mesTarget, {
      cuentasPreloaded: cuentas ?? undefined,
      libroPreloaded: cuentas && "valor" in libro ? libro.valor : undefined,
      tarjetasPreloaded: tarjetasCredito,
      movimientosTarjetasPreloaded: movimientosTarjetas,
      sincronizarAutomaticos: !anioTarget && !mesTarget,
    }),
  );
  const presupuestos = await cargar("presupuestos", () =>
    obtenerPresupuestosConCategorias(
      anioTarget,
      mesTarget,
      categorias,
      balance.actual.finanzas ? balance.actual.transacciones : undefined,
      limites,
    ),
  );

  return {
    balance,
    presupuestos,
    gastosRecurrentes,
    clientes,
    meta,
    categorias,
    rendimientosAcreditados: balance.rendimientosAcreditados,
  };
}
