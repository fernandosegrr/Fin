import { errorDeBaseDatos } from "@/lib/dashboard/errors";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { hoyISOEnMexico } from "@/lib/dates";
import { traerTodasLasFilas } from "@/lib/supabase/paginar";
import { normalizarCuenta } from "./accounts";
import { exigirUsuario } from "./shared";
import {
  calcularRendimientosAutomaticosPendientes,
  ETIQUETA_RENDIMIENTO_AUTO,
  type RendimientoDiarioPendiente,
} from "@/lib/finance/returns";
import type { CuentaFinanciera, FilaFinanciera, TraspasoFinanciero } from "@/lib/finance/types";

export async function claveRendimientoAutomatico(
  userId: string,
  cuentaId: string,
  fechaAcreditacion: string,
): Promise<string> {
  const data = new TextEncoder().encode(`rendimiento-auto:v1:${userId}:${cuentaId}:${fechaAcreditacion}`);
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data)).slice(0, 16);
  // RFC 4122 UUID v5-compatible bits
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export interface ResultadoSyncRendimientos {
  acreditados: number;
  montoNeto: number;
  detalle: RendimientoDiarioPendiente[];
}

export async function acreditarRendimientosPendientes(opciones: {
  db: SupabaseClient;
  userId: string;
  cuentas: CuentaFinanciera[];
  pendientes: RendimientoDiarioPendiente[];
}): Promise<ResultadoSyncRendimientos & { transaccionesCreadas: FilaFinanciera[] }> {
  const { db, userId, cuentas, pendientes } = opciones;
  if (!pendientes.length) {
    return { acreditados: 0, montoNeto: 0, detalle: [], transaccionesCreadas: [] };
  }

  const conClave = await Promise.all(
    pendientes.map(async item => ({
      item,
      clave: await claveRendimientoAutomatico(userId, item.cuentaId, item.fecha),
    })),
  );

  // Consultar sin filtrar eliminado_en para respetar si el usuario borró un asiento automático.
  const existentes = new Set<string>();
  for (let i = 0; i < conClave.length; i += 200) {
    const lote = conClave.slice(i, i + 200).map(x => x.clave);
    const { data, error } = await db
      .from("transacciones")
      .select("clave_solicitud")
      .eq("user_id", userId)
      .in("clave_solicitud", lote);
    if (error) throw errorDeBaseDatos(error);
    for (const row of data ?? []) {
      if (row.clave_solicitud) existentes.add(String(row.clave_solicitud));
    }
  }

  const porInsertar = conClave.filter(x => !existentes.has(x.clave));
  if (!porInsertar.length) {
    return { acreditados: 0, montoNeto: 0, detalle: [], transaccionesCreadas: [] };
  }

  const { data: cats, error: ec } = await db
    .from("categorias")
    .select("id, nombre")
    .eq("user_id", userId)
    .eq("naturaleza", "rendimiento")
    .eq("archivada", false)
    .limit(1);
  if (ec) throw errorDeBaseDatos(ec);

  let categoriaId = cats?.[0]?.id as string | undefined;
  let categoriaNombre = (cats?.[0]?.nombre as string | undefined) || "Rendimientos";
  if (!categoriaId) {
    const { data, error } = await db
      .from("categorias")
      .insert({
        user_id: userId,
        nombre: "Rendimientos",
        familia: "Ingresos financieros",
        tipo: "ingreso",
        grupo: null,
        naturaleza: "rendimiento",
      })
      .select("id, nombre")
      .single();
    if (error) throw errorDeBaseDatos(error);
    categoriaId = String(data.id);
    categoriaNombre = String(data.nombre || "Rendimientos");
  }

  const porCuenta = new Map(cuentas.map(c => [c.id, c]));
  const registros = porInsertar.map(({ item, clave }) => {
    const cuenta = porCuenta.get(item.cuentaId);
    return {
      user_id: userId,
      cuenta_id: item.cuentaId,
      categoria_id: categoriaId!,
      naturaleza: "rendimiento" as const,
      monto: item.neto,
      interes_bruto: item.bruto,
      impuesto_retenido: item.retencion,
      fecha: item.fecha,
      metodo_pago: cuenta?.metodo_pago ?? "tarjeta",
      descripcion: `Rendimiento automático · ${item.tasaPonderada.toFixed(2)}%`,
      etiquetas: [ETIQUETA_RENDIMIENTO_AUTO],
      clave_solicitud: clave,
    };
  });

  const insertados: { item: RendimientoDiarioPendiente; clave: string; id: string; creado_en: string }[] = [];
  const { data: dataLote, error: errorLote } = await db
    .from("transacciones")
    .insert(registros)
    .select("id, creado_en, clave_solicitud");

  if (!errorLote && dataLote) {
    const porClave = new Map(porInsertar.map(x => [x.clave, x.item]));
    for (const row of dataLote) {
      const clave = String(row.clave_solicitud);
      const item = porClave.get(clave);
      if (item) {
        insertados.push({
          item,
          clave,
          id: String(row.id),
          creado_en: String(row.creado_en),
        });
      }
    }
  } else if (errorLote?.code === "23505") {
    for (let i = 0; i < registros.length; i++) {
      const { data, error } = await db
        .from("transacciones")
        .insert(registros[i])
        .select("id, creado_en")
        .single();
      if (!error && data) {
        insertados.push({
          item: porInsertar[i].item,
          clave: porInsertar[i].clave,
          id: String(data.id),
          creado_en: String(data.creado_en),
        });
      } else if (error && error.code !== "23505") {
        throw errorDeBaseDatos(error);
      }
    }
  } else if (errorLote) {
    throw new Error(errorLote.message);
  }

  const transaccionesCreadas: FilaFinanciera[] = insertados.map(({ item, clave, id, creado_en }) => {
    const cuenta = porCuenta.get(item.cuentaId);
    return {
      id,
      user_id: userId,
      categoria_id: categoriaId!,
      monto: item.neto,
      fecha: item.fecha,
      descripcion: `Rendimiento automático · ${item.tasaPonderada.toFixed(2)}%`,
      metodo_pago: cuenta?.metodo_pago ?? "tarjeta",
      creado_en,
      naturaleza: "rendimiento",
      cuenta_id: item.cuentaId,
      cuenta_destino_id: null,
      etiquetas: [ETIQUETA_RENDIMIENTO_AUTO],
      interes_bruto: item.bruto,
      impuesto_retenido: item.retencion,
      clave_solicitud: clave,
      categoria: { id: categoriaId!, nombre: categoriaNombre, tipo: "ingreso", grupo: null },
      cliente: null,
    };
  });

  const detalle = insertados.map(x => x.item);
  const montoNeto = Math.round(detalle.reduce((s, r) => s + r.neto, 0) * 100) / 100;
  return { acreditados: detalle.length, montoNeto, detalle, transaccionesCreadas };
}

export async function sincronizarRendimientosAutomaticos(opciones?: {
  db?: SupabaseClient;
  userId?: string;
  hasta?: string;
}): Promise<ResultadoSyncRendimientos> {
  const db = opciones?.db ?? (await createClient());
  const userId = opciones?.userId ?? (await exigirUsuario(db)).id;
  const hasta = opciones?.hasta ?? hoyISOEnMexico();

  const { data: rawCuentas, error: errorCuentas } = await db
    .from("cuentas_financieras")
    .select("*")
    .eq("user_id", userId)
    .order("creado_en")
    .order("id");
  if (errorCuentas) throw new Error(`No se pudieron leer las cuentas: ${errorCuentas.message}`);

  const cuentas = ((rawCuentas ?? []) as CuentaFinanciera[]).map(normalizarCuenta);
  const hayElegibles = cuentas.some(
    c => c.grupo_rendimiento && c.rendimiento_desde && !c.archivada && c.rendimiento_automatico !== false,
  );
  if (!hayElegibles) return { acreditados: 0, montoNeto: 0, detalle: [] };

  const [filas, traspasos] = await Promise.all([
    traerTodasLasFilas<FilaFinanciera>(
      (desde, fin) =>
        db
          .from("transacciones")
          .select("id, user_id, categoria_id, monto, fecha, metodo_pago, naturaleza, cuenta_id, cuenta_destino_id, etiquetas, eliminado_en, creado_en, categoria:categorias(id, nombre, tipo, grupo)")
          .eq("user_id", userId)
          .is("eliminado_en", null)
          .lte("fecha", hasta)
          .order("fecha")
          .order("id")
          .range(desde, fin),
      "No se pudieron leer los movimientos para calcular rendimientos",
    ),
    traerTodasLasFilas<TraspasoFinanciero>(
      (desde, fin) =>
        db
          .from("transferencias")
          .select("*")
          .eq("user_id", userId)
          .is("eliminado_en", null)
          .lte("fecha", hasta)
          .order("fecha")
          .order("id")
          .range(desde, fin),
      "No se pudieron leer los traspasos para calcular rendimientos",
    ),
  ]);

  const pendientes = calcularRendimientosAutomaticosPendientes(cuentas, filas, traspasos, hasta);
  const { acreditados, montoNeto, detalle } = await acreditarRendimientosPendientes({
    db,
    userId,
    cuentas,
    pendientes,
  });
  return { acreditados, montoNeto, detalle };
}
