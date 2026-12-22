import { mesSiguiente } from "@/lib/dates";
import type { GastoRecurrente } from "@/lib/types";
import { centavos } from "./ledger";

export interface PagoProximo {
  id: string;
  nombre: string;
  monto: number;
  fecha: string;
  /** Negativo cuando el día de cobro ya pasó y el pago sigue sin registrarse. */
  dias: number;
}

/** Los pagos del mes siguiente solo se anticipan cuando ya están cerca. */
const DIAS_DE_ANTICIPO = 15;

export function fechaDeCobro(anio: number, mes: number, diaCobro: number): string {
  const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const dia = Math.min(Math.max(1, diaCobro), ultimoDia);
  return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}

/**
 * Compromisos desde hoy: lo que falta de este mes (incluido lo vencido) y lo
 * que se cobra pronto en el siguiente. Solo aplica al mes en curso.
 */
export function proximosPagos(recurrentes: GastoRecurrente[], cobrados: string[], anio: number, mes: number, hoy: string) {
  if (hoy.slice(0, 7) !== `${anio}-${String(mes).padStart(2, "0")}`) return null;
  const pagados = new Set(cobrados);
  const item = (g: GastoRecurrente, a: number, m: number): PagoProximo => {
    const fecha = fechaDeCobro(a, m, g.dia_cobro);
    return { id: g.id, nombre: g.nombre, monto: Number(g.monto), fecha, dias: diasEntre(hoy, fecha) };
  };
  const orden = (a: PagoProximo, b: PagoProximo) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre);
  const esteMes = recurrentes.filter(g => !pagados.has(g.id)).map(g => item(g, anio, mes)).sort(orden);
  const sig = mesSiguiente(anio, mes);
  const siguienteMes = recurrentes.map(g => item(g, sig.anio, sig.mes)).filter(p => p.dias <= DIAS_DE_ANTICIPO).sort(orden);
  return { esteMes, siguienteMes, pendiente: esteMes.reduce((s, p) => s + centavos(p.monto), 0) / 100 };
}

export function cuandoVence(dias: number): string {
  if (dias === 0) return "Vence hoy";
  if (dias === 1) return "Vence mañana";
  if (dias > 1) return `En ${dias} días`;
  return dias === -1 ? "Venció ayer" : `Venció hace ${-dias} días`;
}
