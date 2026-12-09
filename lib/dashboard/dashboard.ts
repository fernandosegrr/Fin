import { reintentarLectura } from "@/lib/supabase/retry";
import { obtenerCuentas } from "@/lib/dashboard/accounts";
import { obtenerBalanceMensual } from "@/lib/dashboard/balance";
import { obtenerPresupuestosConCategorias } from "@/lib/dashboard/budgets";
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
 * Respeta el límite de 6 conexiones salientes simultáneas de Cloudflare Workers
 * agrupando lecturas en etapas de <= 5 subrequests y reutilizando cuentas,
 * categorías y transacciones en memoria para evitar consultas duplicadas.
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

  // Etapa 1 (5 conexiones paralelas): catálogos y configuración base.
  const [cuentas, categorias, gastosRecurrentes, clientes, meta] = await Promise.all([
    cargar("cuentas", () =>
      obtenerCuentas().catch(error => {
        if (/cuentas_financieras.*(?:schema cache|does not exist)|could not find.*cuentas_financieras/i.test(String(error))) {
          return null;
        }
        throw error;
      }),
    ),
    cargar("categorias", obtenerCategorias),
    cargar("gastos recurrentes", obtenerGastosRecurrentes),
    cargar("clientes", obtenerClientes),
    cargar("meta de ahorro", obtenerMetaAhorro),
  ]);

  // Etapa 2 (2 conexiones paralelas): libro completo + sincronización de rendimientos en memoria/delta.
  const balance = await cargar("balance", () =>
    obtenerBalanceMensual(anioTarget, mesTarget, {
      cuentasPreloaded: cuentas ?? undefined,
      sincronizarAutomaticos: !anioTarget && !mesTarget,
    }),
  );

  // Etapa 3 (1 sola consulta): presupuestos reutilizando categorías y transacciones del mes.
  const presupuestos = await cargar("presupuestos", () =>
    obtenerPresupuestosConCategorias(
      anioTarget,
      mesTarget,
      categorias,
      balance.actual.finanzas ? balance.actual.transacciones : undefined,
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
