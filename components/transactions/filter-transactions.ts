import type { MetodoPago, TipoCategoria, TransaccionConCategoria } from "@/lib/types";
import { naturalezaDe } from "@/lib/finance/ledger";

export interface TransactionFilters {
  busqueda: string;
  tipo: "todos" | TipoCategoria;
  metodo: "todos" | MetodoPago;
  cuentaId?: string;
}

/** "nomina" debe encontrar "Nómina": en el teléfono casi nadie escribe acentos al buscar. */
function sinAcentos(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function filterTransactions<T extends TransaccionConCategoria>(items: T[], filters: TransactionFilters): T[] {
  const busqueda = sinAcentos(filters.busqueda.trim());
  const cuentaId = filters.cuentaId?.trim() || "";
  return items.filter((item) => {
    const naturaleza = naturalezaDe(item);
    if (filters.tipo === "ingreso" && !["ingreso", "apoyo", "rendimiento"].includes(naturaleza)) return false;
    if (filters.tipo === "egreso" && naturaleza !== "egreso" && naturaleza !== "retencion") return false;
    if (filters.metodo !== "todos" && (item.metodo_pago || "tarjeta") !== filters.metodo) return false;
    if (cuentaId && item.cuenta_id !== cuentaId && item.cuenta_destino_id !== cuentaId && item.credit_card_id !== cuentaId) return false;
    if (!busqueda) return true;
    return [item.descripcion, item.categoria?.nombre, item.cliente?.nombre, item.credit_card?.name, ...(item.etiquetas || [])]
      .some((valor) => valor && sinAcentos(valor).includes(busqueda));
  });
}
