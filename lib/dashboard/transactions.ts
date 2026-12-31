import { errorDeBaseDatos } from "@/lib/dashboard/errors";
import { createClient } from "@/lib/supabase/server";
import { esFechaISO, primerDiaDelMes, rangoDelMes } from "@/lib/dates";
import { esMetodoPagoTransaccion, fechaOHoy, exigirUsuario, exigirCategoriaDelUsuario, exigirClienteDelUsuario } from "@/lib/dashboard/shared";
import { montoPositivo } from "@/lib/dashboard/validation";
import type { MetodoPagoTransaccion } from "@/lib/types";
import { exigirCuenta } from "./accounts";
import { exigirTarjetaCredito } from "./credit-cards";
import { dividirEnMensualidades } from "@/lib/finance/credit-cards";
import { NATURALEZAS, type NaturalezaMovimiento } from "@/lib/finance/types";

// TRANSACCIONES
// ─────────────────────────────────────────────

export interface NuevaTransaccion {
  categoria_id: string;
  monto: number;
  descripcion: string | null;
  metodo_pago?: MetodoPagoTransaccion;
  fecha?: string;
  /** Suscripción/gasto recurrente que originó este cobro, si aplica. */
  gasto_recurrente_id?: string | null;
  cliente_id?: string | null;
  naturaleza?: NaturalezaMovimiento;
  cuenta_id?: string | null;
  cuenta_destino_id?: string | null;
  credit_card_id?: string | null;
  installments_total?: number | null;
  /** Primer día del mes (YYYY-MM-01) que cubre un pago recurrente (permite adelantar meses siguientes). */
  periodo_cubierto?: string | null;
  etiquetas?: string[];
  requiere_revision?: boolean;
  motivo_revision?: string | null;
  clave_solicitud?: string;
  interes_bruto?: number | null;
  impuesto_retenido?: number | null;
  movimiento_relacionado_id?: string | null;
}

export async function crearTransaccion(input: NuevaTransaccion): Promise<{ id: string }> {
  if (!input.categoria_id) {
    throw new Error("Selecciona una categoría.");
  }
  const monto = montoPositivo(input.monto);
  const supabase = await createClient();
  const user = await exigirUsuario(supabase);
  const [cuenta, tarjeta, categoria] = await Promise.all([
    input.cuenta_id ? exigirCuenta(input.cuenta_id) : null,
    input.credit_card_id ? exigirTarjetaCredito(input.credit_card_id) : null,
    exigirCategoriaDelUsuario(supabase, input.categoria_id),
    input.cliente_id ? exigirClienteDelUsuario(supabase, input.cliente_id) : null,
  ]);
  if (categoria.archivada) throw new Error("Esta categoría fue archivada. Actualiza la lista y elige una categoría activa.");
  const naturaleza = input.naturaleza ?? categoria.naturaleza ?? categoria.tipo;
  if (categoria.naturaleza === "traspaso" && naturaleza !== "traspaso") throw new Error("El ahorro se registra como traspaso. Selecciona una cuenta de destino.");
  if (!(NATURALEZAS as readonly string[]).includes(naturaleza)) throw new Error("El tipo de movimiento no es válido.");

  const esPagoTarjeta = naturaleza === "credit_card_payment";
  const esCargoTarjeta = Boolean(tarjeta) && !esPagoTarjeta;
  if (esPagoTarjeta) {
    if (!tarjeta) throw new Error("Selecciona la tarjeta de crédito que estás pagando.");
    if (!cuenta) throw new Error("Selecciona la cuenta desde donde pagas la tarjeta.");
  }
  if (esCargoTarjeta && !["egreso", "reembolso", "egreso_pendiente"].includes(naturaleza)) {
    throw new Error("En una tarjeta de crédito solo puedes registrar gastos, reembolsos o pagos.");
  }

  const metodoPago: MetodoPagoTransaccion = esCargoTarjeta
    ? "credito"
    : (cuenta?.metodo_pago ?? input.metodo_pago ?? "tarjeta");
  if (!esMetodoPagoTransaccion(metodoPago)) {
    throw new Error("El método de pago no es válido.");
  }
  if (naturaleza === "traspaso") {
    if (!input.cuenta_destino_id || input.cuenta_destino_id === cuenta?.id) throw new Error("Selecciona otra cuenta de destino.");
    await exigirCuenta(input.cuenta_destino_id);
  }

  const fecha = fechaOHoy(input.fecha);
  let periodoCubierto: string | null = null;
  if (input.periodo_cubierto) {
    if (!esFechaISO(input.periodo_cubierto) || !input.periodo_cubierto.endsWith("-01")) {
      throw new Error("El mes cubierto debe tener formato YYYY-MM-01.");
    }
    periodoCubierto = input.periodo_cubierto;
  }

  if (input.gasto_recurrente_id) {
    const recurrente = await supabase.from("gastos_recurrentes").select("id").eq("id", input.gasto_recurrente_id).eq("user_id", user.id).maybeSingle();
    if (recurrente.error) throw errorDeBaseDatos(recurrente.error);
    if (!recurrente.data || categoria.tipo !== "egreso") throw new Error("El gasto recurrente no es válido.");
    const [anio, mes] = (periodoCubierto ?? fecha).split("-").map(Number);
    const mesObjetivoISO = primerDiaDelMes(anio, mes);
    const rango = rangoDelMes(anio, mes);
    if (periodoCubierto) {
      // Buscar duplicados por periodo_cubierto o pagos normales en ese mes
      const { data: existentes, error: eEx } = await supabase
        .from("transacciones")
        .select("id, fecha, periodo_cubierto")
        .is("eliminado_en", null)
        .eq("user_id", user.id)
        .eq("gasto_recurrente_id", input.gasto_recurrente_id);
      if (eEx) {
        if (eEx.code === "42703" || /periodo_cubierto/i.test(eEx.message)) {
          throw new Error("Falta ejecutar la migración más reciente en Supabase para adelantar pagos fijos.");
        }
        throw errorDeBaseDatos(eEx);
      }
      const yaCubierto = (existentes ?? []).some(row => {
        const cub = (row.periodo_cubierto as string | null) ?? `${String(row.fecha).slice(0, 7)}-01`;
        return cub === mesObjetivoISO;
      });
      if (yaCubierto) throw new Error("Este pago recurrente ya está cubierto para ese mes.");
    } else {
      const existente = await supabase.from("transacciones").select("id").is("eliminado_en", null).eq("user_id", user.id).eq("gasto_recurrente_id", input.gasto_recurrente_id).gte("fecha", rango.inicio).lt("fecha", rango.finExclusivo).limit(1);
      if (existente.error) throw errorDeBaseDatos(existente.error);
      if (existente.data?.length) throw new Error("Este pago recurrente ya está registrado en ese mes.");
    }
  }

  const etiquetasLimpias = (input.etiquetas ?? []).map(x => x.trim()).filter(Boolean).slice(0, 12);
  const cuotasMsi = input.installments_total && input.installments_total >= 2
    ? (() => {
        if (!esCargoTarjeta || naturaleza !== "egreso") {
          throw new Error("Los meses sin intereses (MSI) solo aplican a gastos con tarjeta de crédito.");
        }
        return dividirEnMensualidades(monto, input.installments_total, fecha);
      })()
    : null;

  if (cuotasMsi) {
    const grupoId = crypto.randomUUID();
    const filas = cuotasMsi.map((cuota, idx) => ({
      user_id: user.id,
      categoria_id: input.categoria_id,
      monto: cuota.monto,
      fecha: cuota.fecha,
      descripcion: input.descripcion?.trim() || null,
      metodo_pago: "credito" as const,
      gasto_recurrente_id: null,
      cliente_id: null,
      naturaleza,
      cuenta_id: null,
      cuenta_destino_id: null,
      credit_card_id: tarjeta!.id,
      installments_total: cuota.installments_total,
      installment_number: cuota.installment_number,
      installment_group_id: grupoId,
      etiquetas: etiquetasLimpias,
      requiere_revision: input.requiere_revision ?? false,
      motivo_revision: input.requiere_revision ? input.motivo_revision?.trim() || "Concepto por precisar" : null,
      clave_solicitud: idx === 0 ? (input.clave_solicitud ?? null) : null,
      interes_bruto: null,
      impuesto_retenido: null,
      movimiento_relacionado_id: null,
    }));

    const { data: creadas, error } = await supabase.from("transacciones").insert(filas).select("id");
    let id = creadas?.[0]?.id as string | undefined;
    if (error) {
      const repetida = error.code === "23505" && input.clave_solicitud
        ? await supabase.from("transacciones").select("id").eq("user_id", user.id).eq("clave_solicitud", input.clave_solicitud).maybeSingle()
        : null;
      if (!repetida?.data) throw errorDeBaseDatos(error);
      id = repetida.data.id as string;
    }
    return { id: id! };
  }

  const filaInsert: Record<string, unknown> = {
    user_id: user.id,
    categoria_id: input.categoria_id,
    monto,
    fecha,
    descripcion: input.descripcion?.trim() || null,
    metodo_pago: metodoPago,
    gasto_recurrente_id: input.gasto_recurrente_id ?? null,
    cliente_id: input.cliente_id ?? null,
    naturaleza,
    cuenta_id: esCargoTarjeta ? null : (input.cuenta_id ?? null),
    cuenta_destino_id: naturaleza === "traspaso" ? input.cuenta_destino_id : null,
    etiquetas: etiquetasLimpias,
    requiere_revision: input.requiere_revision ?? false,
    motivo_revision: input.requiere_revision ? input.motivo_revision?.trim() || "Concepto por precisar" : null,
    clave_solicitud: input.clave_solicitud ?? null,
    interes_bruto: naturaleza === "rendimiento" ? input.interes_bruto ?? null : null,
    impuesto_retenido: naturaleza === "rendimiento" ? input.impuesto_retenido ?? null : null,
    movimiento_relacionado_id: input.movimiento_relacionado_id ?? null,
  };
  if (tarjeta) {
    filaInsert.credit_card_id = tarjeta.id;
  }
  if (periodoCubierto) {
    filaInsert.periodo_cubierto = periodoCubierto;
  }

  const { data: creada, error } = await supabase.from("transacciones").insert(filaInsert).select("id").single();

  let id = creada?.id as string | undefined;
  if (error) {
    const repetida = error.code === "23505" && input.clave_solicitud ? await supabase.from("transacciones").select("id").eq("user_id", user.id).eq("clave_solicitud", input.clave_solicitud).maybeSingle() : null;
    if (!repetida?.data) throw errorDeBaseDatos(error);
    id = repetida.data.id as string;
  }

  return { id: id! };
}

export interface ActualizarTransaccionInput {
  categoria_id: string;
  monto: number;
  descripcion: string | null;
  metodo_pago?: MetodoPagoTransaccion;
  fecha?: string;
  cliente_id?: string | null;
  naturaleza?: NaturalezaMovimiento;
  cuenta_id?: string | null;
  cuenta_destino_id?: string | null;
  credit_card_id?: string | null;
  etiquetas?: string[];
  requiere_revision?: boolean;
  motivo_revision?: string | null;
  interes_bruto?: number | null;
  impuesto_retenido?: number | null;
  movimiento_relacionado_id?: string | null;
}

export async function actualizarTransaccion(
  id: string,
  input: ActualizarTransaccionInput,
): Promise<void> {
  if (!id) throw new Error("ID de transacción inválido.");
  if (!input.categoria_id) throw new Error("Selecciona una categoría.");
  const monto = montoPositivo(input.monto);
  const supabase = await createClient();
  const user = await exigirUsuario(supabase);
  const [cuenta, tarjeta, categoria, anterior] = await Promise.all([
    input.cuenta_id ? exigirCuenta(input.cuenta_id) : null,
    input.credit_card_id ? exigirTarjetaCredito(input.credit_card_id) : null,
    exigirCategoriaDelUsuario(supabase, input.categoria_id),
    supabase.from("transacciones").select("id, categoria_id, naturaleza, metodo_pago, cuenta_id, cuenta_destino_id, credit_card_id").eq("id", id).eq("user_id", user.id).is("eliminado_en", null).maybeSingle(),
  ]);
  if (anterior.error) throw errorDeBaseDatos(anterior.error);
  if (!anterior.data) throw new Error("El movimiento no existe o ya fue eliminado.");

  const naturaleza = input.naturaleza ?? (anterior.data.categoria_id === categoria.id ? anterior.data.naturaleza : categoria.naturaleza ?? categoria.tipo);
  if (!(NATURALEZAS as readonly string[]).includes(naturaleza)) throw new Error("El tipo de movimiento no es válido.");

  const creditCardIdFinal = input.credit_card_id !== undefined ? (input.credit_card_id || null) : (anterior.data.credit_card_id ?? null);
  const esPagoTarjeta = naturaleza === "credit_card_payment";
  const esCargoTarjeta = Boolean(creditCardIdFinal) && !esPagoTarjeta;
  if (esPagoTarjeta && !creditCardIdFinal) throw new Error("Selecciona la tarjeta de crédito del pago.");

  const metodoPago: MetodoPagoTransaccion = esCargoTarjeta
    ? "credito"
    : (cuenta?.metodo_pago ?? input.metodo_pago ?? anterior.data.metodo_pago);
  if (!esMetodoPagoTransaccion(metodoPago)) throw new Error("El método de pago no es válido.");

  const destino = input.cuenta_destino_id ?? anterior.data.cuenta_destino_id;
  if (naturaleza === "traspaso") {
    if (!destino || destino === (cuenta?.id ?? anterior.data.cuenta_id)) throw new Error("Selecciona otra cuenta de destino.");
    await exigirCuenta(destino);
  }
  if (categoria.tipo === "ingreso" && input.cliente_id) {
    await exigirClienteDelUsuario(supabase, input.cliente_id);
  }

  // Cambiar solo el método debe mover también el dinero de cuenta; si no, el saldo sigue en la anterior.
  let cuentaId: string | null | undefined = esCargoTarjeta ? null : (input.cuenta_id || undefined);
  if (!esCargoTarjeta && !cuentaId && (input.metodo_pago && input.metodo_pago !== anterior.data.metodo_pago || (!anterior.data.cuenta_id && !esCargoTarjeta))) {
    const porMetodo = await supabase.from("cuentas_financieras").select("id").eq("user_id", user.id).eq("codigo", metodoPago === "efectivo" ? "efectivo" : "principal").maybeSingle();
    if (porMetodo.error) throw errorDeBaseDatos(porMetodo.error);
    cuentaId = porMetodo.data?.id;
  }

  const updatePayload: Record<string, unknown> = {
    categoria_id: input.categoria_id,
    monto,
    descripcion: input.descripcion?.trim() || null,
    metodo_pago: metodoPago,
    naturaleza,
    ...(cuentaId !== undefined ? { cuenta_id: cuentaId } : {}),
    cuenta_destino_id: naturaleza === "traspaso" ? destino : null,
    ...(input.credit_card_id !== undefined ? { credit_card_id: tarjeta?.id ?? null } : {}),
    ...(input.interes_bruto !== undefined || naturaleza !== "rendimiento" ? { interes_bruto: naturaleza === "rendimiento" ? input.interes_bruto : null } : {}),
    ...(input.impuesto_retenido !== undefined || naturaleza !== "rendimiento" ? { impuesto_retenido: naturaleza === "rendimiento" ? input.impuesto_retenido : null } : {}),
    ...(input.movimiento_relacionado_id !== undefined ? { movimiento_relacionado_id: input.movimiento_relacionado_id } : {}),
    ...(input.etiquetas ? { etiquetas: input.etiquetas.map(x => x.trim()).filter(Boolean).slice(0, 12) } : {}),
    ...(input.requiere_revision !== undefined ? { requiere_revision: input.requiere_revision, motivo_revision: input.requiere_revision ? input.motivo_revision || "Concepto por precisar" : null } : {}),
    cliente_id: categoria.tipo === "ingreso" ? (input.cliente_id ?? null) : null,
    ...(naturaleza !== "egreso" ? { gasto_recurrente_id: null } : {}),
    ...(input.fecha ? { fecha: fechaOHoy(input.fecha) } : {}),
  };

  const { error } = await supabase
    .from("transacciones")
    .update(updatePayload)
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) throw errorDeBaseDatos(error);
}

export async function eliminarTransaccion(id: string): Promise<void> {
  if (!id) throw new Error("ID de transacción inválido.");

  const supabase = await createClient();
  const user = await exigirUsuario(supabase);

  const { data, error } = await supabase
    .from("transacciones")
    .update({ eliminado_en: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id)
    .is("eliminado_en", null)
    .select("id");

  if (error) throw errorDeBaseDatos(error);
  if (!data?.length) throw new Error("El movimiento no existe o ya fue eliminado.");

}

export async function restaurarTransaccion(id: string): Promise<void> {
  const db = await createClient(); const user = await exigirUsuario(db);
  const { data, error } = await db.from("transacciones").update({ eliminado_en: null }).eq("id", id).eq("user_id", user.id).select("id");
  if (error) throw errorDeBaseDatos(error);
  if (!data?.length) throw new Error("No se encontró el movimiento que quieres restaurar.");
}

// ─────────────────────────────────────────────
