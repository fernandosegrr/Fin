import type { ComparativaMesAnterior } from "./trends";

/** Respuesta a "¿estoy ahorrando o perdiendo?" con las cifras ya calculadas del mes. */
export function resultadoDelMes({ ingresos, balance, movimientos }: { ingresos: number; balance: number; movimientos: number }) {
  if (movimientos === 0) return { tono: "neutro" as const, titulo: "Sin movimientos", detalle: "Registra tu primer movimiento del mes para ver cómo vas." };
  if (balance > 0) {
    return {
      tono: "favor" as const,
      titulo: "Vas a favor",
      detalle: ingresos > 0 ? `Conservas ${Math.min(100, Math.floor((balance / ingresos) * 100))}% de lo que ingresó este mes.` : "Tus reembolsos superan tus gastos.",
    };
  }
  if (balance < 0) return { tono: "contra" as const, titulo: "Vas en contra", detalle: ingresos > 0 ? "Gastaste más de lo que ingresó este mes." : "Aún no registras ingresos este mes." };
  return { tono: "neutro" as const, titulo: "Vas a la par", detalle: "Tus ingresos y gastos del mes son iguales." };
}

/** "vs 1–21 nov" con el mes en curso; "vs nov" cuando se comparan meses completos. */
export function etiquetaComparacion(comparativa: Pick<ComparativaMesAnterior, "nombreMesAnterior" | "diaCorte">): string {
  const mes = comparativa.nombreMesAnterior.slice(0, 3).toLowerCase();
  if (!comparativa.diaCorte) return `vs ${mes}`;
  return comparativa.diaCorte === 1 ? `vs 1 ${mes}` : `vs 1–${comparativa.diaCorte} ${mes}`;
}

export function porcentajeConSigno(valor: number): string {
  return valor > 0 ? `+${valor}%` : `${valor}%`;
}
