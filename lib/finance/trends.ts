import { mesAnterior, mesSiguiente, nombreDelMes, primerDiaDelMes } from "@/lib/dates";
import { capitalizarPrimeraLetra } from "@/lib/format";
import { centavos, naturalezaDe } from "./ledger";
import type { CuentaFinanciera, FilaFinanciera, TraspasoFinanciero } from "./types";

const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export interface PuntoTendencia6Meses {
  anio: number;
  mes: number;
  etiquetaCorta: string;
  nombreMes: string;
  ingresos: number;
  gastos: number;
  ahorroNeto: number;
  rendimientos: number;
}

export interface ComparativaMesAnterior {
  nombreMesAnterior: string;
  ingresosAnterior: number;
  gastosAnterior: number;
  rendimientoAnterior: number;
  /** Con el mes en curso compara los mismos días; con un mes cerrado, los meses completos. */
  deltaIngresosPct: number | null;
  deltaGastosPct: number | null;
  /** Último día incluido en ambos lados, o `null` si se comparan meses completos. */
  diaCorte?: number | null;
  ingresosAnteriorAlCorte?: number;
  gastosAnteriorAlCorte?: number;
}

function variacionPct(actual: number, previo: number): number | null {
  return previo > 0 ? Math.round(((actual - previo) / previo) * 100) : null;
}

export function calcularTendenciaYComparativa(
  cuentas: CuentaFinanciera[],
  filas: FilaFinanciera[],
  traspasos: TraspasoFinanciero[],
  anio: number,
  mes: number,
  cantidadMeses = 6,
  fechaHoy?: string,
): { tendencia6Meses: PuntoTendencia6Meses[]; comparativaMesAnterior: ComparativaMesAnterior } {
  const totalMeses = Math.max(2, Math.trunc(cantidadMeses));
  const periodos: { anio: number; mes: number; clave: string }[] = [];
  let cursor = { anio, mes };
  for (let i = 0; i < totalMeses; i++) {
    periodos.unshift({
      anio: cursor.anio,
      mes: cursor.mes,
      clave: `${cursor.anio}-${String(cursor.mes).padStart(2, "0")}`,
    });
    cursor = mesAnterior(cursor.anio, cursor.mes);
  }

  const inicio = primerDiaDelMes(periodos[0].anio, periodos[0].mes);
  const sig = mesSiguiente(anio, mes);
  const finExclusivo = primerDiaDelMes(sig.anio, sig.mes);

  const buckets = new Map<string, { ingresos: number; gastos: number; ahorroNeto: number; rendimientos: number }>();
  for (const p of periodos) {
    buckets.set(p.clave, { ingresos: 0, gastos: 0, ahorroNeto: 0, rendimientos: 0 });
  }

  // A mitad de mes, comparar contra el mes anterior completo haría parecer que siempre se gasta menos.
  const esMesEnCurso = fechaHoy?.slice(0, 7) === periodos[periodos.length - 1].clave;
  const diaHoy = esMesEnCurso ? Number(fechaHoy!.slice(8, 10)) : 0;
  const diaCorte = esMesEnCurso && diaHoy < new Date(Date.UTC(anio, mes, 0)).getUTCDate() ? diaHoy : null;
  const clavesComparadas = periodos.slice(-2).map(p => p.clave);
  const alCorte = new Map(clavesComparadas.map(clave => [clave, { ingresos: 0, gastos: 0 }]));

  const porId = new Map(cuentas.map(c => [c.id, c]));
  const defecto = (metodo?: string) => cuentas.find(c => c.codigo === (metodo === "efectivo" ? "efectivo" : "principal"))?.id;

  function registrarTraspaso(clave: string, origenId: string | null | undefined, destinoId: string | null | undefined, montoCent: number) {
    const bucket = buckets.get(clave);
    if (!bucket) return;
    const origen = origenId ? porId.get(origenId) : undefined;
    const destino = destinoId ? porId.get(destinoId) : undefined;
    if (!origen?.excluida_disponible && destino?.excluida_disponible) bucket.ahorroNeto += montoCent;
    else if (origen?.excluida_disponible && !destino?.excluida_disponible) bucket.ahorroNeto -= montoCent;
  }

  for (const t of filas) {
    if (t.eliminado_en || t.fecha < inicio || t.fecha >= finExclusivo) continue;
    const clave = t.fecha.slice(0, 7);
    const bucket = buckets.get(clave);
    if (!bucket) continue;
    const n = naturalezaDe(t);
    const montoCent = centavos(t.monto);
    const corte = diaCorte === null || Number(t.fecha.slice(8, 10)) <= diaCorte ? alCorte.get(clave) : undefined;
    if (n === "traspaso") {
      registrarTraspaso(clave, t.cuenta_id ?? defecto(t.metodo_pago), t.cuenta_destino_id, montoCent);
    } else if (n === "ingreso" || n === "apoyo" || n === "rendimiento") {
      bucket.ingresos += montoCent;
      if (corte) corte.ingresos += montoCent;
      if (n === "rendimiento") bucket.rendimientos += montoCent;
    } else if (n === "egreso") {
      bucket.gastos += montoCent;
      if (corte) corte.gastos += montoCent;
    } else if (n === "reembolso") {
      bucket.gastos -= montoCent;
      if (corte) corte.gastos -= montoCent;
    }
  }

  for (const t of traspasos) {
    if (t.eliminado_en || t.fecha < inicio || t.fecha >= finExclusivo) continue;
    const clave = t.fecha.slice(0, 7);
    registrarTraspaso(
      clave,
      t.cuenta_origen_id ?? defecto(t.origen),
      t.cuenta_destino_id ?? defecto(t.destino),
      centavos(t.monto),
    );
  }

  const serie: PuntoTendencia6Meses[] = periodos.map(p => {
    const b = buckets.get(p.clave)!;
    return {
      anio: p.anio,
      mes: p.mes,
      etiquetaCorta: MESES_CORTOS[p.mes - 1],
      nombreMes: capitalizarPrimeraLetra(nombreDelMes(p.anio, p.mes)),
      ingresos: b.ingresos / 100,
      gastos: b.gastos / 100,
      ahorroNeto: b.ahorroNeto / 100,
      rendimientos: b.rendimientos / 100,
    };
  });

  const previo = serie[serie.length - 2];
  const [previoAlCorte, actualAlCorte] = clavesComparadas.map(clave => alCorte.get(clave)!);

  const comparativaMesAnterior: ComparativaMesAnterior = {
    nombreMesAnterior: previo.nombreMes,
    ingresosAnterior: previo.ingresos,
    gastosAnterior: previo.gastos,
    rendimientoAnterior: previo.rendimientos,
    deltaIngresosPct: variacionPct(actualAlCorte.ingresos, previoAlCorte.ingresos),
    deltaGastosPct: variacionPct(actualAlCorte.gastos, previoAlCorte.gastos),
    diaCorte,
    ingresosAnteriorAlCorte: previoAlCorte.ingresos / 100,
    gastosAnteriorAlCorte: previoAlCorte.gastos / 100,
  };

  return {
    tendencia6Meses: serie.slice(-Math.max(1, Math.trunc(cantidadMeses))),
    comparativaMesAnterior,
  };
}
