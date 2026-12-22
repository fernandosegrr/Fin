import { describirError, errorDeBaseDatos } from "@/lib/dashboard/errors";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { esFechaISO, hoyEnMexico, mesAnterior, primerDiaDelMes, rangoDelMes } from "@/lib/dates";
import { aNumero, formatearMonto, MONTO_MAXIMO, redondearMonto } from "@/lib/format";
import { traerTodasLasFilas } from "@/lib/supabase/paginar";
import { exigirUsuario } from "@/lib/dashboard/shared";
import type { Categoria, Presupuesto, PresupuestoConGasto, Transaccion } from "@/lib/types";
import { copiarLimitesCompatibles, esIndicePresupuestoAusente, guardarLimitesCompatibles } from "./budget-compat";

// PRESUPUESTOS
// ─────────────────────────────────────────────

export async function obtenerPresupuestosConGasto(
  anioTarget?: number,
  mesTarget?: number,
): Promise<PresupuestoConGasto[]> {
  return cargarPresupuestos(anioTarget, mesTarget);
}

/** Reutiliza lo que el dashboard ya leyó: categorías, límites y, si las hay, transacciones del mes. */
export async function obtenerPresupuestosConCategorias(
  anioTarget: number | undefined,
  mesTarget: number | undefined,
  categorias: Categoria[],
  transaccionesMes?: Pick<Transaccion, "categoria_id" | "monto" | "naturaleza" | "eliminado_en">[],
  limites?: Presupuesto[],
): Promise<PresupuestoConGasto[]> {
  return cargarPresupuestos(anioTarget, mesTarget, categorias, transaccionesMes, limites);
}

/** Límites del mes. El mes en curso hereda los últimos vigentes la primera vez que se consulta. */
export async function obtenerLimitesDelMes(anioTarget?: number, mesTarget?: number): Promise<Presupuesto[]> {
  const supabase = await createClient();
  const hoy = hoyEnMexico();
  const anio = anioTarget ?? hoy.anio;
  const mes = mesTarget ?? hoy.mes;
  const mesISO = primerDiaDelMes(anio, mes);

  const { data, error } = await supabase.from("presupuestos").select("*").eq("mes", mesISO);
  if (error) throw new Error(`No se pudieron cargar los presupuestos: ${error.message}`, { cause: error });
  if (data?.length || anio !== hoy.anio || mes !== hoy.mes) return (data ?? []) as Presupuesto[];

  const copia = await supabase.rpc("copiar_presupuestos_vigentes", { p_mes: mesISO });
  if (copia.error) {
    if (esIndicePresupuestoAusente(copia.error)) await copiarLimitesCompatibles(supabase, mesISO);
    else throw errorDeBaseDatos(copia.error);
  }
  // Sin la señal, React devolvería la lectura vacía de arriba (ver obtenerCuentas).
  const lectura = await supabase.from("presupuestos").select("*").eq("mes", mesISO).abortSignal(new AbortController().signal);
  if (lectura.error) throw errorDeBaseDatos(lectura.error);
  return (lectura.data ?? []) as Presupuesto[];
}

async function cargarPresupuestos(
  anioTarget?: number,
  mesTarget?: number,
  categoriasDisponibles?: Categoria[],
  transaccionesMes?: Pick<Transaccion, "categoria_id" | "monto" | "naturaleza" | "eliminado_en">[],
  limites?: Presupuesto[],
): Promise<PresupuestoConGasto[]> {
  const supabase = await createClient();
  const hoy = hoyEnMexico();
  const anio = anioTarget ?? hoy.anio;
  const mes = mesTarget ?? hoy.mes;
  const rango = rangoDelMes(anio, mes);

  const categoriasEgresoPromise = categoriasDisponibles
    ? Promise.resolve(categoriasDisponibles.filter((c) => c.tipo === "egreso" && !c.archivada && (!c.naturaleza || c.naturaleza === "egreso")))
    : (async () => {
        const { data, error } = await supabase.from("categorias").select("*").eq("tipo", "egreso").eq("archivada", false).order("nombre");
        if (error) throw new Error(`No se pudieron cargar las categorías del presupuesto: ${error.message}`, { cause: error });
        return ((data ?? []) as Categoria[]).filter(c => !c.naturaleza || c.naturaleza === "egreso");
      })();

  const transaccionesPromise: Promise<Pick<Transaccion, "categoria_id" | "monto" | "naturaleza">[]> = transaccionesMes
    ? Promise.resolve(
        transaccionesMes.filter(
          (t) => !t.eliminado_en && (t.naturaleza === "egreso" || t.naturaleza === "reembolso"),
        ),
      )
    : traerTodasLasFilas<Pick<Transaccion, "categoria_id" | "monto" | "naturaleza">>(
        (desde, hasta) =>
          supabase
            .from("transacciones")
            .select("categoria_id, monto, naturaleza")
            .is("eliminado_en", null)
            .in("naturaleza", ["egreso", "reembolso"])
            .gte("fecha", rango.inicio)
            .lt("fecha", rango.finExclusivo)
            .range(desde, hasta),
        "No se pudieron cargar los gastos del presupuesto",
      );

  const [categoriasEgreso, presupuestos, transacciones] = await Promise.all([
    categoriasEgresoPromise,
    limites ?? obtenerLimitesDelMes(anio, mes),
    transaccionesPromise,
  ]);

  const gastoPorCategoria = new Map<string, number>();
  for (const t of transacciones) {
    gastoPorCategoria.set(
      t.categoria_id,
      redondearMonto((gastoPorCategoria.get(t.categoria_id) ?? 0) + (t.naturaleza === "reembolso" ? -1 : 1) * aNumero(t.monto)),
    );
  }
  const presupuestoPorCategoria = new Map(presupuestos.map((p) => [p.categoria_id, p]));

  return categoriasEgreso.map((categoria) => ({
    categoria,
    presupuesto: presupuestoPorCategoria.get(categoria.id) ?? null,
    gastado: gastoPorCategoria.get(categoria.id) ?? 0,
  }));
}

export async function guardarPresupuesto(categoria_id: string, monto_limite: number, mesISO: string): Promise<void> {
  return guardarPresupuestosMultiples(mesISO, [{ categoria_id, monto_limite }]);
}

export interface PresupuestoEntrada {
  categoria_id: string;
  monto_limite: number;
}

/**
 * Guarda o elimina múltiples presupuestos en una sola petición.
 * Evita disparar N Server Actions simultáneas desde el cliente.
 */
export async function guardarPresupuestosMultiples(mesISO: string, presupuestos: PresupuestoEntrada[]): Promise<void> {
  if (!esFechaISO(mesISO) || !mesISO.endsWith("-01")) throw new Error("El mes del presupuesto no es válido.");
  if (!Array.isArray(presupuestos) || !presupuestos.length) return;
  if (presupuestos.some(p => !p.categoria_id || !Number.isFinite(Number(p.monto_limite)) || Number(p.monto_limite) < 0)) throw new Error("Los límites no son válidos.");
  if (presupuestos.some(p => Number(p.monto_limite) > MONTO_MAXIMO)) throw new Error(`Un límite no puede superar ${formatearMonto(MONTO_MAXIMO)}.`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("guardar_presupuestos_financieros", { p_mes: mesISO, p_limites: presupuestos.map(p => ({ categoria_id: p.categoria_id, monto_limite: redondearMonto(Number(p.monto_limite)) })) });
  if (error) {
    if (esIndicePresupuestoAusente(error)) await guardarLimitesCompatibles(supabase, mesISO, presupuestos.map(p => ({ categoria_id: p.categoria_id, monto_limite: redondearMonto(Number(p.monto_limite)) })));
    else throw errorDeBaseDatos(error);
  }
}

export type ResultadoCopiaPresupuestos =
  | { ok: true; copiados: number }
  | { ok: false; error: string };

/**
 * Copia al mes `mesISO` los presupuestos del mes anterior que todavía no
 * existen en ese mes. No pisa límites que el usuario ya haya puesto.
 */
export async function copiarPresupuestosMesAnterior(
  mesISO: string,
): Promise<ResultadoCopiaPresupuestos> {
  try {
    if (!esFechaISO(mesISO) || !mesISO.endsWith("-01")) {
      return { ok: false, error: "El mes del presupuesto no es válido." };
    }
    const [anioStr, mesStr] = mesISO.split("-");
    const anio = Number(anioStr);
    const mes = Number(mesStr);
    const previo = mesAnterior(anio, mes);
    const mesAnteriorISO = primerDiaDelMes(previo.anio, previo.mes);

    const supabase = await createClient();
    const user = await exigirUsuario(supabase);

    const [resAnterior, resActual] = await Promise.all([
      supabase
        .from("presupuestos")
        .select("categoria_id, monto_limite")
        .eq("user_id", user.id)
        .eq("mes", mesAnteriorISO),
      supabase
        .from("presupuestos")
        .select("categoria_id")
        .eq("user_id", user.id)
        .eq("mes", mesISO),
    ]);
    if (resAnterior.error) throw errorDeBaseDatos(resAnterior.error);
    if (resActual.error) throw errorDeBaseDatos(resActual.error);

    // Una categoría archivada no aparece en la lista: copiar su límite dejaría un presupuesto invisible.
    const { data: activas, error: errorActivas } = await supabase.from("categorias").select("id").eq("user_id", user.id).eq("archivada", false);
    if (errorActivas) throw errorDeBaseDatos(errorActivas);
    const idsActivos = new Set((activas ?? []).map(c => c.id as string));
    const anteriores = (resAnterior.data ?? []).filter(p => idsActivos.has(p.categoria_id as string));
    if (anteriores.length === 0) {
      return { ok: false, error: "El mes anterior no tiene presupuestos para copiar." };
    }

    const yaTienen = new Set((resActual.data ?? []).map((p) => p.categoria_id as string));
    const aCopiar = anteriores.filter((p) => !yaTienen.has(p.categoria_id as string));
    if (aCopiar.length === 0) {
      return { ok: false, error: "Este mes ya tiene límite en todas las categorías del mes anterior." };
    }

    const { error } = await supabase.from("presupuestos").insert(
      aCopiar.map((p) => ({
        user_id: user.id,
        categoria_id: p.categoria_id,
        monto_limite: p.monto_limite,
        mes: mesISO,
      })),
    );
    if (error) throw errorDeBaseDatos(error);

    return { ok: true, copiados: aCopiar.length };
  } catch (err) {
    unstable_rethrow(err);
    if (!describirError(err).esperado) console.error("Error guardando datos financieros:", err);
    return {
      ok: false,
      error: describirError(err).mensaje,
    };
  }
}

// ─────────────────────────────────────────────
