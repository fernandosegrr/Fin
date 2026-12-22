import { formatearMonto, MONTO_MAXIMO, redondearMonto } from "@/lib/format";

/** Normaliza importes antes de escribirlos: un valor que redondea a cero es inválido. */
export function montoPositivo(valor: number): number {
  const monto = redondearMonto(valor);
  if (!Number.isFinite(valor) || monto <= 0) {
    throw new Error("El monto debe ser mayor a 0.");
  }
  // Sin este tope, un solo dedazo deja importes que el libro no puede sumar y el tablero deja de abrir.
  if (monto > MONTO_MAXIMO) throw new Error(`El monto no puede superar ${formatearMonto(MONTO_MAXIMO)}.`);
  return monto;
}
