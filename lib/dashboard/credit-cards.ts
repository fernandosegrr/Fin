import { errorDeBaseDatos } from "@/lib/dashboard/errors";
import { createClient } from "@/lib/supabase/server";
import { traerTodasLasFilas } from "@/lib/supabase/paginar";
import { normalizarTarjetaCredito, type TarjetaCredito } from "@/lib/finance/credit-cards";
import type { FilaFinanciera } from "@/lib/finance/types";
import { exigirCuenta } from "./accounts";
import { exigirUsuario, fechaOHoy } from "./shared";
import { montoPositivo } from "./validation";

const SELECT_MOVIMIENTO_TARJETA =
  "*, categoria:categorias(id, nombre, tipo, grupo), cliente:clientes(id, nombre)";

export function esErrorEsquemaTarjetas(mensaje: string): boolean {
  return /credit_cards|credit_card_id/i.test(mensaje) &&
    /could not find .* in the schema cache|(?:relation|column) .* does not exist|42P01|42703/i.test(mensaje);
}

const ERROR_MIGRACION = "Falta ejecutar la migración de tarjetas de crédito en Supabase.";

export async function obtenerTarjetasCredito(): Promise<TarjetaCredito[]> {
  const db = await createClient();
  const { data, error } = await db
    .from("credit_cards")
    .select("*")
    .order("created_at")
    .order("id");
  if (error) {
    if (esErrorEsquemaTarjetas(`${error.code ?? ""} ${error.message}`)) return [];
    throw errorDeBaseDatos(error);
  }
  return ((data ?? []) as TarjetaCredito[]).map(normalizarTarjetaCredito);
}

export async function obtenerMovimientosTarjetas(): Promise<FilaFinanciera[]> {
  const db = await createClient();
  try {
    return await traerTodasLasFilas<FilaFinanciera>(
      (desde, hasta) =>
        db
          .from("transacciones")
          .select(SELECT_MOVIMIENTO_TARJETA)
          .is("eliminado_en", null)
          .not("credit_card_id", "is", null)
          .order("fecha", { ascending: false })
          .order("creado_en", { ascending: false })
          .order("id")
          .range(desde, hasta),
      "No se pudieron cargar los movimientos de tarjetas de crédito",
    );
  } catch (err) {
    if (esErrorEsquemaTarjetas(err instanceof Error ? err.message : String(err))) return [];
    throw err;
  }
}

export async function exigirTarjetaCredito(id: string): Promise<TarjetaCredito> {
  const db = await createClient();
  const { data, error } = await db.from("credit_cards").select("*").eq("id", id).maybeSingle();
  if (error) {
    if (esErrorEsquemaTarjetas(`${error.code ?? ""} ${error.message}`)) throw new Error(ERROR_MIGRACION);
    throw errorDeBaseDatos(error);
  }
  if (!data || data.archived) throw new Error("La tarjeta de crédito no existe, está archivada o no te pertenece.");
  return normalizarTarjetaCredito(data as TarjetaCredito);
}

export interface GuardarTarjetaCreditoInput {
  id?: string;
  name: string;
  bank?: string | null;
  credit_limit: number;
  closing_day: number;
  due_day: number;
  color?: string;
  last_four?: string | null;
}

const COLORES_VALIDOS = /^#[0-9a-fA-F]{6}$/;

export async function guardarTarjetaCredito(input: GuardarTarjetaCreditoInput): Promise<TarjetaCredito> {
  const name = input.name.trim();
  if (!name || name.length > 80) throw new Error("Usa un nombre de hasta 80 caracteres.");
  const bank = input.bank?.trim().slice(0, 80) || null;
  const creditLimit = montoPositivo(input.credit_limit);
  const closingDay = Math.trunc(Number(input.closing_day));
  const dueDay = Math.trunc(Number(input.due_day));
  if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) {
    throw new Error("El día de corte debe estar entre 1 y 31.");
  }
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw new Error("El día límite de pago debe estar entre 1 y 31.");
  }
  const color = input.color?.trim() && COLORES_VALIDOS.test(input.color.trim()) ? input.color.trim() : "#1F4B38";
  const lastFourRaw = input.last_four?.trim() || null;
  if (lastFourRaw && !/^[0-9]{4}$/.test(lastFourRaw)) {
    throw new Error("Los últimos 4 dígitos deben ser exactamente 4 números.");
  }

  const db = await createClient();
  const user = await exigirUsuario(db);

  const camposBase = {
    name,
    credit_limit: creditLimit,
    closing_day: closingDay,
    due_day: dueDay,
    color,
    last_four: lastFourRaw,
  };

  if (input.id) {
    await exigirTarjetaCredito(input.id);
    let res = await db
      .from("credit_cards")
      .update({ ...camposBase, bank, updated_at: new Date().toISOString() })
      .eq("id", input.id)
      .eq("user_id", user.id)
      .select("*")
      .single();
    if (res.error && (res.error.code === "42703" || /column.*bank.*does not exist|could not find.*bank/i.test(res.error.message))) {
      res = await db
        .from("credit_cards")
        .update({ ...camposBase, updated_at: new Date().toISOString() })
        .eq("id", input.id)
        .eq("user_id", user.id)
        .select("*")
        .single();
    }
    if (res.error) {
      if (esErrorEsquemaTarjetas(`${res.error.code ?? ""} ${res.error.message}`)) throw new Error(ERROR_MIGRACION);
      throw errorDeBaseDatos(res.error);
    }
    return normalizarTarjetaCredito(res.data as TarjetaCredito);
  }

  let res = await db
    .from("credit_cards")
    .insert({ user_id: user.id, ...camposBase, bank })
    .select("*")
    .single();
  if (res.error && (res.error.code === "42703" || /column.*bank.*does not exist|could not find.*bank/i.test(res.error.message))) {
    res = await db
      .from("credit_cards")
      .insert({ user_id: user.id, ...camposBase })
      .select("*")
      .single();
  }
  if (res.error) {
    if (esErrorEsquemaTarjetas(`${res.error.code ?? ""} ${res.error.message}`)) throw new Error(ERROR_MIGRACION);
    throw errorDeBaseDatos(res.error);
  }
  return normalizarTarjetaCredito(res.data as TarjetaCredito);
}

export async function eliminarTarjetaCredito(id: string): Promise<{ modo: "eliminada" | "archivada" }> {
  if (!id) throw new Error("Tarjeta inválida.");
  await exigirTarjetaCredito(id);
  const db = await createClient();
  const user = await exigirUsuario(db);

  const ref = await db
    .from("transacciones")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("credit_card_id", id);
  if (ref.error) throw errorDeBaseDatos(ref.error);

  if ((ref.count ?? 0) === 0) {
    const { error } = await db.from("credit_cards").delete().eq("id", id).eq("user_id", user.id);
    if (error) throw errorDeBaseDatos(error);
    return { modo: "eliminada" };
  }

  const { error } = await db
    .from("credit_cards")
    .update({ archived: true, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) throw errorDeBaseDatos(error);
  return { modo: "archivada" };
}

export async function restaurarTarjetaCredito(id: string): Promise<void> {
  if (!id) throw new Error("Tarjeta inválida.");
  const db = await createClient();
  const user = await exigirUsuario(db);
  const { data, error } = await db
    .from("credit_cards")
    .update({ archived: false, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) throw errorDeBaseDatos(error);
  if (!data?.length) throw new Error("No se encontró la tarjeta que quieres reactivar.");
}

export interface PagarTarjetaCreditoInput {
  credit_card_id: string;
  cuenta_id: string;
  monto: number;
  fecha?: string;
  descripcion?: string | null;
  clave_solicitud?: string;
}

export async function pagarTarjetaCredito(input: PagarTarjetaCreditoInput): Promise<{ id: string }> {
  const monto = montoPositivo(input.monto);
  const fecha = fechaOHoy(input.fecha);
  const [card, cuenta] = await Promise.all([
    exigirTarjetaCredito(input.credit_card_id),
    exigirCuenta(input.cuenta_id),
  ]);

  const db = await createClient();
  const user = await exigirUsuario(db);

  // Asegurar categoría del sistema para pagos a tarjeta (naturaleza = 'credit_card_payment')
  const { data: existentes, error: ec } = await db
    .from("categorias")
    .select("id")
    .eq("user_id", user.id)
    .eq("naturaleza", "credit_card_payment")
    .eq("archivada", false)
    .limit(1);
  if (ec) throw errorDeBaseDatos(ec);

  let categoriaId = existentes?.[0]?.id as string | undefined;
  if (!categoriaId) {
    const { data: creadaCat, error: eCrear } = await db
      .from("categorias")
      .insert({
        user_id: user.id,
        nombre: "Pago a tarjeta de crédito",
        familia: "Tarjetas de crédito",
        tipo: "egreso",
        grupo: "variable",
        naturaleza: "credit_card_payment",
      })
      .select("id")
      .single();
    if (eCrear) throw errorDeBaseDatos(eCrear);
    categoriaId = creadaCat.id as string;
  }

  const { data: creada, error } = await db
    .from("transacciones")
    .insert({
      user_id: user.id,
      categoria_id: categoriaId,
      monto,
      fecha,
      descripcion: input.descripcion?.trim() || `Pago a ${card.name}`,
      metodo_pago: cuenta.metodo_pago,
      naturaleza: "credit_card_payment",
      cuenta_id: cuenta.id,
      credit_card_id: card.id,
      clave_solicitud: input.clave_solicitud ?? null,
    })
    .select("id")
    .single();

  if (error) {
    if (esErrorEsquemaTarjetas(`${error.code ?? ""} ${error.message}`)) throw new Error(ERROR_MIGRACION);
    const repetida = error.code === "23505" && input.clave_solicitud
      ? await db.from("transacciones").select("id").eq("user_id", user.id).eq("clave_solicitud", input.clave_solicitud).maybeSingle()
      : null;
    if (!repetida?.data) throw errorDeBaseDatos(error);
    return { id: repetida.data.id as string };
  }

  return { id: creada.id as string };
}
