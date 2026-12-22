/** Conserva código, estado y detalles de PostgREST en `cause` para el registro del servidor. */
export function errorDeBaseDatos(error: { message: string }): Error {
  return new Error(error.message, { cause: error });
}

export const MENSAJE_ERROR_INESPERADO = "No se pudo completar la acción. Tus datos no cambiaron; inténtalo de nuevo.";
const MENSAJE_SIN_CONEXION = "No hay conexión con tus datos en este momento. Revisa tu internet e inténtalo de nuevo.";

/** Traduce los códigos de Postgres que una persona puede provocar o resolver. */
const MENSAJES_POR_CODIGO: Record<string, string> = {
  "23503": "Un dato relacionado ya no existe. Actualiza la página e inténtalo de nuevo.",
  "23514": "Hay un dato fuera de los valores permitidos. Revisa el monto, la fecha y las cuentas.",
  "22003": "El monto es demasiado grande.",
  "42501": "No tienes permiso para cambiar ese dato.",
  "PGRST301": "Tu sesión venció. Vuelve a iniciar sesión.",
};

function mensajeDeBaseDatos(causa: { code?: unknown; message?: unknown }): string {
  const codigo = typeof causa.code === "string" ? causa.code : "";
  const detalle = typeof causa.message === "string" ? causa.message : "";
  // P0001 son las reglas propias de las migraciones y ya están redactadas en español.
  if (codigo === "P0001" && detalle) return detalle.endsWith(".") ? detalle : `${detalle}.`;
  if (codigo === "23505") {
    return /recurrente/i.test(detalle)
      ? "Este pago recurrente ya está registrado en ese mes."
      : "Ese registro ya existe. Actualiza la página para verlo.";
  }
  if (MENSAJES_POR_CODIGO[codigo]) return MENSAJES_POR_CODIGO[codigo];
  return /fetch failed|network|timeout|timed out|gateway/i.test(detalle) ? MENSAJE_SIN_CONEXION : MENSAJE_ERROR_INESPERADO;
}

/**
 * Separa lo que la persona puede corregir (validaciones del dominio) de los
 * fallos internos, cuyo detalle se queda en el registro del servidor.
 */
export function describirError(error: unknown): { mensaje: string; esperado: boolean } {
  if (error instanceof Error && error.cause && typeof error.cause === "object") {
    return { mensaje: mensajeDeBaseDatos(error.cause), esperado: false };
  }
  // Las validaciones usan `Error` a secas; TypeError, RangeError, etc. son fallos del programa.
  if (error instanceof Error && error.name === "Error" && error.message) {
    return { mensaje: error.message, esperado: true };
  }
  return { mensaje: MENSAJE_ERROR_INESPERADO, esperado: false };
}
