"use server";

import * as advisorHistory from "@/lib/advisor/history";
import * as advisorMessage from "@/lib/advisor/message";
export type {
  NotaMemoriaAsesor,
  ResultadoBorrarHistorialAsesor,
  ResultadoEliminarNotaMemoria,
  ResultadoHistorialAsesor,
  ResultadoMensajeAsesor,
  ResultadoNotasMemoriaAsesor,
} from "@/lib/advisor/types";

export async function obtenerHistorialAsesor(...args: Parameters<typeof advisorHistory.obtenerHistorialAsesor>) {
  return advisorHistory.obtenerHistorialAsesor(...args);
}

export async function borrarHistorialAsesor(...args: Parameters<typeof advisorHistory.borrarHistorialAsesor>) {
  return advisorHistory.borrarHistorialAsesor(...args);
}

export async function obtenerNotasMemoriaAsesor(...args: Parameters<typeof advisorHistory.obtenerNotasMemoriaAsesor>) {
  return advisorHistory.obtenerNotasMemoriaAsesor(...args);
}

export async function eliminarNotaMemoriaAsesor(...args: Parameters<typeof advisorHistory.eliminarNotaMemoriaAsesor>) {
  return advisorHistory.eliminarNotaMemoriaAsesor(...args);
}

export async function enviarMensajeAsesor(...args: Parameters<typeof advisorMessage.enviarMensajeAsesor>) {
  return advisorMessage.enviarMensajeAsesor(...args);
}
