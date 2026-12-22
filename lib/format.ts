// Asume pesos mexicanos (MXN), acorde a la zona horaria de referencia
// America/Mexico_City. Cambia `currency` aquí si no aplica.
const FORMATO_MONEDA = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  maximumFractionDigits: 2,
});

export function formatearMonto(monto: number): string {
  return FORMATO_MONEDA.format(monto);
}

/**
 * PostgREST a veces entrega `numeric` como string. Sumar sin convertir
 * concatena ("0" + "100" = "0100") y los totales del mes salen basura.
 */
export function aNumero(valor: unknown): number {
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : 0;
}

export function redondearMonto(valor: number): number {
  return Math.sign(valor) * Math.round((Math.abs(valor) + Number.EPSILON) * 100) / 100;
}

/** Tope por movimiento. Muy por debajo de lo que el libro puede sumar en centavos sin perder precisión. */
export const MONTO_MAXIMO = 999_999_999.99;

/**
 * Decimal exacto: no acepta sufijos, notación exponencial ni separadores ambiguos.
 * La coma agrupa miles cuando separa bloques de tres cifras ("1,500.50", como
 * los muestra la propia app) y es decimal cuando le siguen una o dos ("12,50").
 */
export function parsearMonto(texto: string): number {
  const limpio = texto.trim();
  const normalizado = /^-?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d{1,2})?$/.test(limpio)
    ? limpio.replaceAll(",", "")
    : limpio.replace(",", ".");
  if (!/^-?(?:\d+|\d*\.\d{1,2})$/.test(normalizado)) return NaN;
  const valor = Number(normalizado);
  return Number.isFinite(valor) && Math.abs(valor) <= Number.MAX_SAFE_INTEGER / 100 ? valor : NaN;
}

/** Tasas anuales: hasta cuatro decimales, que es lo que guarda la base de datos. */
export function parsearTasa(texto: string): number {
  const normalizado = texto.trim().replace(",", ".");
  return /^\d{1,3}(?:\.\d{1,4})?$/.test(normalizado) ? Number(normalizado) : NaN;
}

/** Explica por qué un importe escrito a mano no se puede guardar; `null` si es válido. */
export function errorDeMonto(texto: string, { permitirCero = false } = {}): string | null {
  const valor = parsearMonto(texto);
  if (!texto.trim()) return "Escribe el monto.";
  if (Number.isNaN(valor) && !/^-?[\d,]+(?:\.\d{1,2})?$/.test(texto.trim())) return "Escribe el monto solo con números, por ejemplo 1,250.50.";
  if (Number.isNaN(valor) || Math.abs(valor) > MONTO_MAXIMO) return `Revisa el monto: el máximo por movimiento es ${formatearMonto(MONTO_MAXIMO)}.`;
  if (permitirCero ? valor < 0 : valor <= 0) return permitirCero ? "El monto no puede ser negativo." : "El monto debe ser mayor a 0.";
  return null;
}

/**
 * Mayúscula solo en la primera letra ("julio de 2026" → "Julio de 2026").
 * La clase de Tailwind `capitalize` pone mayúscula en CADA palabra (incluida
 * "de"), que es incorrecto en español — por eso esto se hace en JS.
 */
export function capitalizarPrimeraLetra(texto: string): string {
  return texto.length === 0 ? texto : texto.charAt(0).toUpperCase() + texto.slice(1);
}
