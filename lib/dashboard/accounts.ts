import { errorDeBaseDatos } from "@/lib/dashboard/errors";
import { createClient } from "@/lib/supabase/server";
import { aNumero } from "@/lib/format";
import { exigirUsuario } from "./shared";
import { montoPositivo } from "./validation";
import { esFechaISO, hoyISOEnMexico } from "@/lib/dates";
import type { CuentaFinanciera } from "@/lib/finance/types";

export function normalizarCuenta(c: CuentaFinanciera): CuentaFinanciera {
  return { ...c, tasa_anual: aNumero(c.tasa_anual), tasa_excedente: aNumero(c.tasa_excedente), tasa_superior: aNumero(c.tasa_superior), retencion_anual: aNumero(c.retencion_anual), limite_preferente: aNumero(c.limite_preferente), limite_segundo_tramo: aNumero(c.limite_segundo_tramo) };
}

export async function obtenerCuentas(): Promise<CuentaFinanciera[]> {
  const db = await createClient();
  let r = await db.from("cuentas_financieras").select("*").order("creado_en").order("id");
  if (r.error) throw new Error(`No se pudieron cargar las cuentas: ${r.error.message}`);
  if (!r.data?.length) {
    const setup = await db.rpc("asegurar_cuentas_financieras");
    if (setup.error) throw errorDeBaseDatos(setup.error);
    // React memoriza los GET idénticos dentro de un render y devolvería otra vez la lista vacía;
    // pasar una señal es la forma documentada de excluir esta lectura.
    r = await db.from("cuentas_financieras").select("*").order("creado_en").order("id").abortSignal(new AbortController().signal);
    if (r.error) throw errorDeBaseDatos(r.error);
  }
  return ((r.data ?? []) as CuentaFinanciera[]).map(normalizarCuenta);
}

export async function exigirCuenta(id: string): Promise<CuentaFinanciera> {
  const db = await createClient();
  const { data, error } = await db.from("cuentas_financieras").select("*").eq("id", id).maybeSingle();
  if (error) throw errorDeBaseDatos(error);
  if (!data || data.archivada) throw new Error("La cuenta no existe, está archivada o no te pertenece.");
  return normalizarCuenta(data as CuentaFinanciera);
}

export async function guardarCuenta(input: {
  id?: string;
  nombre: string;
  tipo: CuentaFinanciera["tipo"];
  banco?: string | null;
  color?: string | null;
  ultimos_cuatro?: string | null;
  remunerada?: boolean;
  rendimiento_desde?: string | null;
  rendimiento_automatico?: boolean;
  tasa_anual?: number;
  tasa_excedente?: number;
  tasa_superior?: number;
  retencion_anual?: number;
  limite_preferente?: number;
  limite_segundo_tramo?: number;
  plan?: string | null;
}) {
  const db = await createClient(); const user = await exigirUsuario(db);
  const nombre = input.nombre.trim();
  if (!nombre || nombre.length > 80) throw new Error("Usa un nombre de hasta 80 caracteres.");
  if (!["efectivo", "principal", "ahorro", "reserva"].includes(input.tipo)) throw new Error("El tipo de cuenta no es válido.");
  if (input.rendimiento_desde && !esFechaISO(input.rendimiento_desde)) throw new Error("La fecha no es válida.");
  const colorRaw = input.color?.trim() || null;
  if (colorRaw && !/^#[0-9a-fA-F]{6}$/.test(colorRaw)) throw new Error("El color seleccionado no es válido.");
  const digitosRaw = input.tipo === "efectivo" ? null : (input.ultimos_cuatro?.trim() || null);
  if (digitosRaw && !/^[0-9]{4}$/.test(digitosRaw)) throw new Error("Los últimos 4 dígitos deben ser exactamente 4 números.");
  const tasa = Number(input.tasa_anual ?? 0), impuesto = Number(input.retencion_anual ?? 0);
  if (![tasa, impuesto].every(n => Number.isFinite(n) && n >= 0 && n <= 100)) throw new Error("Las tasas deben estar entre 0 y 100%.");
  const existente = input.id ? await exigirCuenta(input.id) : null;
  const todas = await obtenerCuentas();
  const esRevolut = input.banco?.trim().toLocaleLowerCase("es-MX") === "revolut";
  const grupoRendimiento = input.remunerada ? (esRevolut ? "revolut-personal-mxn" : existente?.grupo_rendimiento && existente.banco === (input.banco?.trim() || null) ? existente.grupo_rendimiento : `cuenta-${input.id || crypto.randomUUID()}`) : null;
  const referencia = grupoRendimiento ? todas.find(c => c.grupo_rendimiento === grupoRendimiento && !c.archivada) : null;
  const tasaCompartida = !existente && referencia ? referencia.tasa_anual : tasa;
  const retencionCompartida = !existente && referencia ? referencia.retencion_anual : impuesto;
  const tasaExcedente = input.tasa_excedente !== undefined
    ? Number(input.tasa_excedente)
    : existente
      ? (esRevolut ? existente.tasa_excedente : tasaCompartida)
      : (referencia?.tasa_excedente ?? (esRevolut ? 7 : tasaCompartida));
  const tasaSuperior = input.tasa_superior !== undefined
    ? Number(input.tasa_superior)
    : existente
      ? (esRevolut ? existente.tasa_superior : tasaCompartida)
      : (referencia?.tasa_superior ?? (esRevolut ? 4.5 : tasaCompartida));
  const limitePreferente = input.limite_preferente !== undefined
    ? Number(input.limite_preferente)
    : (referencia?.limite_preferente ?? 25000);
  const limiteSegundoTramo = input.limite_segundo_tramo !== undefined
    ? Number(input.limite_segundo_tramo)
    : (referencia?.limite_segundo_tramo ?? 1000000);
  if (![tasaExcedente, tasaSuperior].every(n => Number.isFinite(n) && n >= 0 && n <= 100)) {
    throw new Error("Las tasas por tramo deben estar entre 0 y 100%.");
  }
  if (!Number.isFinite(limitePreferente) || limitePreferente < 0 || !Number.isFinite(limiteSegundoTramo) || limiteSegundoTramo < limitePreferente) {
    throw new Error("Los límites por tramo no son válidos.");
  }
  const payload = {
    nombre, tipo: input.tipo, banco: input.banco?.trim() || null,
    color: colorRaw,
    ultimos_cuatro: digitosRaw,
    metodo_pago: input.tipo === "efectivo" ? "efectivo" : "tarjeta",
    excluida_disponible: input.tipo === "ahorro" || input.tipo === "reserva",
    grupo_rendimiento: grupoRendimiento,
    rendimiento_desde: input.remunerada ? input.rendimiento_desde : null,
    rendimiento_automatico: input.remunerada ? (input.rendimiento_automatico ?? existente?.rendimiento_automatico ?? true) : false,
    tasa_anual: input.remunerada ? tasaCompartida : 0, retencion_anual: input.remunerada ? retencionCompartida : 0,
    tasa_excedente: input.remunerada ? tasaExcedente : 0,
    tasa_superior: input.remunerada ? tasaSuperior : 0,
    limite_preferente: limitePreferente,
    limite_segundo_tramo: limiteSegundoTramo,
    plan: input.plan || referencia?.plan || null,
  };
  if (input.remunerada && !payload.rendimiento_desde) throw new Error("Indica desde cuándo genera rendimientos.");
  const id = existente?.id || crypto.randomUUID();
  const cambios: { antes: CuentaFinanciera | null; despues: Record<string, unknown> }[] = [{ antes: existente, despues: { ...payload, id, user_id: user.id, ...(existente ? {} : { codigo: `cuenta-${id}` }) } }];
  for (const hermana of todas.filter(c => grupoRendimiento && c.grupo_rendimiento === grupoRendimiento && c.id !== id)) {
    cambios.push({
      antes: hermana,
      despues: {
        id: hermana.id, user_id: user.id,
        tasa_anual: payload.tasa_anual, tasa_excedente: payload.tasa_excedente,
        tasa_superior: payload.tasa_superior, retencion_anual: payload.retencion_anual,
        limite_preferente: payload.limite_preferente, limite_segundo_tramo: payload.limite_segundo_tramo,
        plan: payload.plan,
      },
    });
  }
  cambios.sort((a, b) => String(a.despues.id).localeCompare(String(b.despues.id)));
  const r = await db.rpc("aplicar_plan_financiero", { p_plan: { cuentas_financieras: cambios }, p_lote: crypto.randomUUID(), p_nombre: "Actualizar cuentas y tasas" });
  if (r.error) throw errorDeBaseDatos(r.error);
}

export async function alternarRendimientoAutomatico(cuentaId: string, activo: boolean) {
  const cuenta = await exigirCuenta(cuentaId);
  if (!cuenta.grupo_rendimiento) throw new Error("Esta cuenta no tiene rendimientos configurados.");
  const db = await createClient();
  const user = await exigirUsuario(db);
  const { error } = await db
    .from("cuentas_financieras")
    .update({ rendimiento_automatico: Boolean(activo) })
    .eq("id", cuenta.id)
    .eq("user_id", user.id);
  if (error) {
    if (error.code === "42703" || /rendimiento_automatico/i.test(error.message)) {
      throw new Error("Falta ejecutar la migración de rendimientos automáticos en Supabase.");
    }
    throw errorDeBaseDatos(error);
  }
}

export async function registrarRendimiento(input: { cuenta_id: string; fecha: string; neto?: number; bruto?: number; retencion?: number; descripcion?: string; clave_solicitud: string }) {
  const cuenta = await exigirCuenta(input.cuenta_id);
  if (!cuenta.grupo_rendimiento) throw new Error("Esta cuenta no tiene rendimientos configurados.");
  if (!esFechaISO(input.fecha)) throw new Error("La fecha no es válida.");
  const db = await createClient(); const user = await exigirUsuario(db);
  const bruto = input.bruto == null ? null : montoPositivo(input.bruto);
  const retencion = input.retencion == null ? null : Number(input.retencion);
  if (retencion !== null && (!Number.isFinite(retencion) || retencion < 0)) throw new Error("La retención no es válida.");
  if ((bruto === null) !== (retencion === null)) throw new Error("Indica bruto y retención juntos, o solamente el neto.");
  const neto = montoPositivo(bruto === null ? Number(input.neto) : bruto - retencion!);
  const { data: cats, error: ec } = await db.from("categorias").select("id").eq("naturaleza", "rendimiento").eq("archivada", false).limit(1);
  if (ec) throw new Error(ec.message);
  let categoriaId = cats?.[0]?.id;
  if (!categoriaId) {
    const { data, error } = await db.from("categorias").insert({ user_id: user.id, nombre: "Rendimientos", familia: "Ingresos financieros", tipo: "ingreso", grupo: null, naturaleza: "rendimiento" }).select("id").single();
    if (error) throw errorDeBaseDatos(error);
    categoriaId = data.id;
  }
  const { error } = await db.from("transacciones").insert({ user_id: user.id, cuenta_id: cuenta.id, categoria_id: categoriaId, naturaleza: "rendimiento", monto: neto, interes_bruto: bruto, impuesto_retenido: retencion, fecha: input.fecha, metodo_pago: cuenta.metodo_pago, descripcion: input.descripcion?.trim() || "Interés acreditado", clave_solicitud: input.clave_solicitud });
  if (error) {
    const repetida = error.code === "23505" ? await db.from("transacciones").select("id").eq("user_id", user.id).eq("clave_solicitud", input.clave_solicitud).maybeSingle() : null;
    if (!repetida?.data) throw errorDeBaseDatos(error);
  }
}

export async function ajustarSaldoCuenta(cuentaId: string, saldoObjetivo: number, motivo: string) {
  if (!Number.isFinite(saldoObjetivo)) throw new Error("El saldo no es válido.");
  if (!motivo.trim()) throw new Error("Indica el motivo de la conciliación.");
  const cuenta = await exigirCuenta(cuentaId);
  const { obtenerBalanceMensual } = await import("./balance");
  const balance = await obtenerBalanceMensual();
  const saldo = balance.actual.finanzas?.cuentas.find(c => c.id === cuentaId)?.saldo;
  if (saldo === undefined) throw new Error("No se pudo leer el saldo actual.");
  const diferencia = Math.round((saldoObjetivo - saldo) * 100) / 100;
  if (Math.abs(diferencia) < .01) return { diferencia: 0 };
  const db = await createClient(); const user = await exigirUsuario(db);
  const naturaleza = diferencia > 0 ? "ajuste_entrada" : "ajuste_salida";
  const { data: existentes, error: ec } = await db.from("categorias").select("id").eq("naturaleza", naturaleza).limit(1);
  if (ec) throw new Error(ec.message);
  let id = existentes?.[0]?.id;
  if (!id) {
    const { data, error } = await db.from("categorias").insert({ user_id: user.id, nombre: diferencia > 0 ? "Conciliación positiva" : "Conciliación negativa", familia: "Conciliación", tipo: diferencia > 0 ? "ingreso" : "egreso", grupo: diferencia > 0 ? null : "variable", naturaleza }).select("id").single();
    if (error) throw errorDeBaseDatos(error); id = data.id;
  }
  const { error } = await db.from("transacciones").insert({ user_id: user.id, categoria_id: id, cuenta_id: cuentaId, naturaleza, monto: Math.abs(diferencia), descripcion: motivo.trim(), metodo_pago: cuenta.metodo_pago, fecha: hoyISOEnMexico() });
  if (error) throw errorDeBaseDatos(error);
  return { diferencia };
}

/**
 * Cierra o elimina una cuenta financiera.
 * - Si no tiene movimientos ni traspasos (y no es cuenta base del sistema), la borra permanentemente.
 * - Si tiene historial, la archiva (`archivada = true`) para conservar reportes y auditoría,
 *   desactivando sus rendimientos automáticos y ofreciendo conciliar su saldo a $0 antes de cerrarla.
 */
export async function eliminarCuenta(
  cuentaId: string,
  opciones?: { conciliarACero?: boolean },
): Promise<{ modo: "eliminada" | "archivada"; ajuste?: number }> {
  if (!cuentaId) throw new Error("Cuenta inválida.");
  const cuenta = await exigirCuenta(cuentaId);
  const todas = await obtenerCuentas();
  const otrasActivas = todas.filter(c => !c.archivada && c.id !== cuenta.id);
  if (otrasActivas.length === 0) {
    throw new Error("Debes conservar al menos una cuenta activa.");
  }

  let ajuste = 0;
  if (opciones?.conciliarACero) {
    const res = await ajustarSaldoCuenta(cuenta.id, 0, `Cierre de cuenta ${cuenta.nombre}`);
    ajuste = res.diferencia;
  }

  const db = await createClient();
  const user = await exigirUsuario(db);

  const [txRef, trRef] = await Promise.all([
    db
      .from("transacciones")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .or(`cuenta_id.eq.${cuenta.id},cuenta_destino_id.eq.${cuenta.id}`),
    db
      .from("transferencias")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .or(`cuenta_origen_id.eq.${cuenta.id},cuenta_destino_id.eq.${cuenta.id}`),
  ]);
  if (txRef.error) throw errorDeBaseDatos(txRef.error);
  if (trRef.error) throw errorDeBaseDatos(trRef.error);

  // Si alguna meta apuntaba a esta cuenta, desvincularla para no dejar referencias rotas.
  const desvincularMeta = await db
    .from("metas_ahorro")
    .update({ cuenta_id: null })
    .eq("user_id", user.id)
    .eq("cuenta_id", cuenta.id);
  if (desvincularMeta.error) throw errorDeBaseDatos(desvincularMeta.error);

  const tieneHistorial = (txRef.count ?? 0) > 0 || (trRef.count ?? 0) > 0;
  const esBaseSistema = cuenta.codigo === "efectivo" || cuenta.codigo === "principal";

  if (!tieneHistorial && !esBaseSistema) {
    const { error } = await db
      .from("cuentas_financieras")
      .delete()
      .eq("id", cuenta.id)
      .eq("user_id", user.id);
    if (error) throw errorDeBaseDatos(error);
    return { modo: "eliminada" };
  }

  const { error } = await db
    .from("cuentas_financieras")
    .update({ archivada: true, rendimiento_automatico: false })
    .eq("id", cuenta.id)
    .eq("user_id", user.id);
  if (error) {
    if (error.code === "42703" || /rendimiento_automatico/i.test(error.message)) {
      const fallback = await db
        .from("cuentas_financieras")
        .update({ archivada: true })
        .eq("id", cuenta.id)
        .eq("user_id", user.id);
      if (fallback.error) throw errorDeBaseDatos(fallback.error);
    } else {
      throw errorDeBaseDatos(error);
    }
  }
  return { modo: "archivada", ajuste };
}

export async function restaurarCuenta(cuentaId: string): Promise<void> {
  if (!cuentaId) throw new Error("Cuenta inválida.");
  const db = await createClient();
  const user = await exigirUsuario(db);
  const { data, error } = await db
    .from("cuentas_financieras")
    .update({ archivada: false })
    .eq("id", cuentaId)
    .eq("user_id", user.id)
    .select("id");
  if (error) throw errorDeBaseDatos(error);
  if (!data?.length) throw new Error("No se encontró la cuenta que quieres reactivar.");
}
