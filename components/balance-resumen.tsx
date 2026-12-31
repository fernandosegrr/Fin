"use client";

import type { BalanceResumenProps } from "./balance-resumen-anterior";
import { FinancialOverview } from "./finance/financial-overview";
import { diferir } from "./ui/diferir";

// Solo hace falta mientras la base no tenga cuentas financieras: el resto no lo descarga.
const BalanceResumenAnterior = diferir(() => import("./balance-resumen-anterior").then(m => m.BalanceResumenAnterior), { cargando: "Cargando…" });

export function BalanceResumen(props: BalanceResumenProps & { onVerTarjetas?: () => void }) {
  return props.actual.finanzas
    ? <FinancialOverview actual={props.actual} onVerCuentas={props.onVerCuentas} onVerTarjetas={props.onVerTarjetas} />
    : <BalanceResumenAnterior {...props} />;
}
