import { unstable_rethrow } from "next/navigation";
import { describirError } from "@/lib/dashboard/errors";

/**
 * Next.js sustituye en producción el mensaje de toda excepción lanzada por una
 * Server Action. Por eso el resultado viaja como dato y el cliente lo vuelve a
 * convertir en excepción (`app/dashboard/actions.ts`).
 */
export type RespuestaAccion<T> = { ok: true; datos: T } | { ok: false; mensaje: string };

export async function responder<T>(nombre: string, ejecutar: () => Promise<T>): Promise<RespuestaAccion<T>> {
  try {
    return { ok: true, datos: await ejecutar() };
  } catch (error) {
    // `redirect()` y `notFound()` se comunican con excepciones que Next debe recibir.
    unstable_rethrow(error);
    const { mensaje, esperado } = describirError(error);
    if (!esperado) console.error(`Error en la acción ${nombre}:`, error);
    return { ok: false, mensaje };
  }
}
