import { errorDeBaseDatos } from "@/lib/dashboard/errors";
import { esErrorTransitorio } from "@/lib/supabase/retry";
import { createClient } from "@/lib/supabase/server";
import { esFechaISO, hoyISOEnMexico } from "@/lib/dates";
import type { Categoria, Cliente, MetodoPago, MetodoPagoTransaccion } from "@/lib/types";

export type ClienteSupabase = Awaited<ReturnType<typeof createClient>>;

export function esMetodoPago(valor: unknown): valor is MetodoPago {
  return valor === "tarjeta" || valor === "efectivo";
}

export function esMetodoPagoTransaccion(valor: unknown): valor is MetodoPagoTransaccion {
  return valor === "tarjeta" || valor === "efectivo" || valor === "credito";
}

export function fechaOHoy(fecha?: string): string {
  if (!fecha) return hoyISOEnMexico();
  if (!esFechaISO(fecha)) throw new Error("La fecha no es válida.");
  return fecha;
}

/**
 * Valida la firma y la vigencia del token, igual que el middleware y la página.
 * No consulta a Auth en cada escritura: RLS vuelve a comprobar el mismo token
 * en la base de datos, que es quien decide qué filas se pueden tocar.
 */
export async function exigirUsuario(supabase: ClienteSupabase): Promise<{ id: string }> {
  const { data, error } = await supabase.auth.getClaims();
  if (error && esErrorTransitorio(error)) throw new Error("No se pudo comprobar tu sesión. Inténtalo de nuevo.");
  const id = data?.claims?.sub;
  if (!id) throw new Error("Tu sesión venció. Vuelve a iniciar sesión.");
  return { id };
}

export async function exigirCategoriaDelUsuario(
  supabase: ClienteSupabase,
  categoriaId: string,
): Promise<Categoria> {
  const { data, error } = await supabase
    .from("categorias")
    .select("*")
    .eq("id", categoriaId)
    .maybeSingle();
  if (error) throw errorDeBaseDatos(error);
  if (!data) throw new Error("La categoría no existe o no te pertenece.");
  return data as Categoria;
}

export async function exigirClienteDelUsuario(
  supabase: ClienteSupabase,
  clienteId: string,
): Promise<Cliente> {
  const { data, error } = await supabase.from("clientes").select("*").eq("id", clienteId).maybeSingle();
  if (error) throw errorDeBaseDatos(error);
  if (!data) throw new Error("El cliente no existe o no te pertenece.");
  return data as Cliente;
}

// ─────────────────────────────────────────────

export function esErrorEsquemaClientes(mensaje: string): boolean {
  return /clientes|cliente_id/i.test(mensaje) &&
    /could not find .* in the schema cache|(?:relation|column) .* does not exist/i.test(mensaje);
}
