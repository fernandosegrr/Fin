import { esFechaISO } from "@/lib/dates";
import { aNumero, formatearMonto } from "@/lib/format";
import { crearCliente } from "@/lib/dashboard/clients";
import { actualizarTransaccion, crearTransaccion, eliminarTransaccion } from "@/lib/dashboard/transactions";
import { obtenerCategorias } from "@/lib/dashboard/categories";
import { MAX_NOTAS_MEMORIA } from "./config";
import { sanitizarDato } from "./utils";
import type { SupabaseServerClient } from "./types";
import type { Categoria, MetodoPago, MetodoPagoTransaccion } from "@/lib/types";
import { obtenerCuentas } from "@/lib/dashboard/accounts";
import { obtenerTarjetasCredito } from "@/lib/dashboard/credit-cards";
import { resolverCuenta, resolverTarjetaCredito } from "./finance-tools";
import { NATURALEZAS, type NaturalezaMovimiento } from "@/lib/finance/types";

function resolverCategoriaPorNombre(categorias: Categoria[], nombreBuscado: string, tipo?: "ingreso" | "egreso" | null) {
  const disponibles = categorias.filter(c => !c.archivada);
  const candidatas = tipo ? disponibles.filter((c) => c.tipo === tipo) : disponibles;
  const norm = nombreBuscado.toLocaleLowerCase("es-MX");
  const exacta = candidatas.find((c) => c.nombre.toLocaleLowerCase("es-MX") === norm);
  const parciales = candidatas.filter(
    (c) =>
      c.nombre.toLocaleLowerCase("es-MX").includes(norm) ||
      norm.includes(c.nombre.toLocaleLowerCase("es-MX")),
  );
  const categoria = exacta ?? (parciales.length === 1 ? parciales[0] : null);
  return { categoria, parciales, candidatas };
}

function limpiarId(idCrudo: unknown): string {
  if (typeof idCrudo !== "string") return "";
  return idCrudo.trim().replace(/^id:/i, "").trim();
}

export async function ejecutarGuardarNotaMemoria(
  supabase: SupabaseServerClient,
  userId: string,
  argumentosCrudos: string,
): Promise<string> {
  let contenido = "";
  try {
    const parsed: unknown = JSON.parse(argumentosCrudos);
    if (typeof (parsed as { contenido?: unknown })?.contenido === "string") {
      contenido = (parsed as { contenido: string }).contenido.trim();
    }
  } catch {
    return "Error: argumentos inválidos, no se guardó nada.";
  }

  if (!contenido) return "Error: contenido vacío o inválido, no se guardó nada.";
  if (contenido.length > 500) return "Error: la nota es demasiado larga (máx. 500 caracteres), no se guardó.";

  const { data: existentes, error: errorExistentes } = await supabase
    .from("notas_memoria_asesor")
    .select("id, contenido, creado_en")
    .eq("user_id", userId)
    .order("creado_en", { ascending: true });
  if (errorExistentes) {
    console.error("Error leyendo notas de memoria:", errorExistentes);
    return "Error: no se pudo guardar la nota.";
  }

  const notas = existentes ?? [];
  const contenidoNorm = contenido.toLocaleLowerCase("es-MX");
  if (notas.some((n) => String(n.contenido).toLocaleLowerCase("es-MX") === contenidoNorm)) {
    return "Esa nota ya estaba guardada; no se duplicó.";
  }

  if (notas.length >= MAX_NOTAS_MEMORIA) {
    const sobran = notas.length - MAX_NOTAS_MEMORIA + 1;
    const idsViejas = notas.slice(0, sobran).map((n) => n.id as string);
    const { error: errorPrune } = await supabase.from("notas_memoria_asesor").delete().in("id", idsViejas);
    if (errorPrune) {
      console.error("Error recortando notas de memoria:", errorPrune);
      return "Error: no se pudo guardar la nota (memoria llena).";
    }
  }

  const { error } = await supabase.from("notas_memoria_asesor").insert({ user_id: userId, contenido });
  if (error) {
    console.error("Error guardando nota de memoria:", error);
    return "Error: no se pudo guardar la nota.";
  }
  return "Nota guardada correctamente.";
}

export async function ejecutarEliminarNotaMemoria(
  supabase: SupabaseServerClient,
  userId: string,
  argumentosCrudos: string,
): Promise<string> {
  let parsed: { id?: unknown; texto?: unknown; contenido?: unknown };
  try {
    parsed = JSON.parse(argumentosCrudos || "{}") as typeof parsed;
  } catch {
    return "Error: argumentos inválidos para eliminar_nota_memoria.";
  }

  const id = limpiarId(parsed.id);
  const textoBuscado =
    typeof parsed.texto === "string"
      ? parsed.texto.trim()
      : typeof parsed.contenido === "string"
        ? parsed.contenido.trim()
        : "";

  if (!id && !textoBuscado) {
    return "Error: indica el id o el texto de la nota que quieres olvidar.";
  }

  if (id) {
    if (!/^[a-f0-9-]{36}$/i.test(id)) {
      return `Error: el id "${id}" no es válido.`;
    }
    const { data: encontrada, error: errorLectura } = await supabase
      .from("notas_memoria_asesor")
      .select("id, contenido")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (errorLectura) {
      return `Error: no se pudo buscar la nota (${errorLectura.message}).`;
    }
    if (!encontrada) {
      return `Error: no encontré ninguna nota de memoria con id "${id}".`;
    }
    const { error: errorBorrado } = await supabase
      .from("notas_memoria_asesor")
      .delete()
      .eq("id", encontrada.id)
      .eq("user_id", userId);
    if (errorBorrado) {
      return `Error: no se pudo eliminar la nota (${errorBorrado.message}).`;
    }
    return `Nota olvidada correctamente: "${sanitizarDato(String(encontrada.contenido), 120)}".`;
  }

  const { data: notas, error: errorLista } = await supabase
    .from("notas_memoria_asesor")
    .select("id, contenido")
    .eq("user_id", userId);
  if (errorLista) {
    return `Error: no se pudieron consultar las notas (${errorLista.message}).`;
  }

  const norm = textoBuscado.toLocaleLowerCase("es-MX");
  const exactas = (notas ?? []).filter((n) => String(n.contenido).trim().toLocaleLowerCase("es-MX") === norm);
  const candidatas =
    exactas.length > 0
      ? exactas
      : (notas ?? []).filter((n) => String(n.contenido).toLocaleLowerCase("es-MX").includes(norm));

  if (candidatas.length === 0) {
    return `Error: no encontré ninguna nota de memoria que coincida con "${sanitizarDato(textoBuscado, 80)}".`;
  }
  if (candidatas.length > 1) {
    return `Error: hay varias notas parecidas (${candidatas.map((c) => `[id:${c.id}] ${sanitizarDato(String(c.contenido), 60)}`).join(" | ")}). Indica el id exacto.`;
  }

  const unica = candidatas[0];
  const { error: errorBorrado } = await supabase
    .from("notas_memoria_asesor")
    .delete()
    .eq("id", unica.id)
    .eq("user_id", userId);
  if (errorBorrado) {
    return `Error: no se pudo eliminar la nota (${errorBorrado.message}).`;
  }
  return `Nota olvidada correctamente: "${sanitizarDato(String(unica.contenido), 120)}".`;
}

export async function ejecutarRegistrarMovimiento(argumentosCrudos: string, claveSolicitud?: string): Promise<{ texto: string; modificado: boolean }> {
  let parsed: {
    tipo?: unknown;
    monto?: unknown;
    categoria?: unknown;
    metodo_pago?: unknown;
    descripcion?: unknown;
    fecha?: unknown;
    cliente?: unknown;
    prestamo_id?: unknown;
    cuenta?: unknown;
    tarjeta_credito?: unknown;
    meses_sin_intereses?: unknown;
    naturaleza?: unknown;
    etiquetas?: unknown;
  };
  try {
    parsed = JSON.parse(argumentosCrudos) as typeof parsed;
  } catch {
    return { texto: "Error: argumentos inválidos, no se registró nada.", modificado: false };
  }

  const tipo = parsed.tipo === "ingreso" || parsed.tipo === "egreso" ? parsed.tipo : null;
  const monto = typeof parsed.monto === "number" ? parsed.monto : Number(parsed.monto);
  const nombreCat = typeof parsed.categoria === "string" ? parsed.categoria.trim() : "";
  const metodo: MetodoPagoTransaccion | null =
    parsed.metodo_pago === "efectivo" || parsed.metodo_pago === "tarjeta" || parsed.metodo_pago === "credito"
      ? parsed.metodo_pago
      : null;
  const descripcion = typeof parsed.descripcion === "string" ? parsed.descripcion.trim() : "";
  const fecha = typeof parsed.fecha === "string" ? parsed.fecha.trim() : "";
  const nombreCliente = typeof parsed.cliente === "string" ? parsed.cliente.trim() : "";
  const nombreTarjeta = typeof parsed.tarjeta_credito === "string" ? parsed.tarjeta_credito.trim() : "";
  const msi = parsed.meses_sin_intereses != null ? Math.trunc(Number(parsed.meses_sin_intereses)) : null;

  if (!tipo) return { texto: "Error: el tipo debe ser ingreso o egreso.", modificado: false };
  if (!Number.isFinite(monto) || monto <= 0) return { texto: "Error: el monto debe ser mayor a 0.", modificado: false };
  if (monto > 1_000_000) return { texto: "Error: el monto es demasiado grande. Confírmalo con el usuario.", modificado: false };
  if (!metodo) return { texto: "Error: el método de pago debe ser efectivo, tarjeta o credito.", modificado: false };
  if (!nombreCat) return { texto: "Error: indica una categoría.", modificado: false };
  if (fecha && !esFechaISO(fecha)) return { texto: "Error: la fecha debe ser YYYY-MM-DD.", modificado: false };
  if (msi !== null && (!Number.isInteger(msi) || msi < 2 || msi > 60)) {
    return { texto: "Error: los meses sin intereses deben estar entre 2 y 60.", modificado: false };
  }

  const categorias = await obtenerCategorias();
  const { categoria, parciales, candidatas } = resolverCategoriaPorNombre(categorias, nombreCat, tipo);
  if (!categoria) {
    const lista = candidatas.map((c) => c.nombre).join(", ") || "(no hay categorías de este tipo)";
    if (parciales.length > 1) {
      return {
        texto: `Error: hay varias categorías parecidas (${parciales.map((c) => c.nombre).join(", ")}). Pregunta cuál usar.`,
        modificado: false,
      };
    }
    return {
      texto: `Error: no encontré la categoría "${nombreCat}" de tipo ${tipo}. Disponibles: ${lista}.`,
      modificado: false,
    };
  }

  let clienteId: string | null = null;
  let metodoFinal: MetodoPagoTransaccion = metodo;
  let nombreCuentaUsada: string | null = null;
  let nombreTarjetaUsada: string | null = null;

  try {
    if (tipo === "ingreso" && nombreCliente) {
      const creado = await crearCliente(nombreCliente);
      clienteId = creado.id;
    }
    const usaCredito = Boolean(nombreTarjeta) || metodo === "credito" || msi !== null;
    const tarjeta = usaCredito ? resolverTarjetaCredito(await obtenerTarjetasCredito(), nombreTarjeta) : null;
    const cuenta = !usaCredito && typeof parsed.cuenta === "string" && parsed.cuenta.trim()
      ? resolverCuenta(await obtenerCuentas(), parsed.cuenta)
      : null;
    if (tarjeta) {
      metodoFinal = "credito";
      nombreTarjetaUsada = tarjeta.name;
    } else if (cuenta) {
      metodoFinal = cuenta.metodo_pago;
      nombreCuentaUsada = cuenta.nombre;
    }
    if (parsed.naturaleza && !(NATURALEZAS as readonly unknown[]).includes(parsed.naturaleza)) throw new Error("El tipo de movimiento no es válido.");
    await crearTransaccion({
      categoria_id: categoria.id,
      monto,
      descripcion: descripcion || null,
      metodo_pago: metodoFinal,
      fecha: fecha || undefined,
      cliente_id: clienteId,
      clave_solicitud: claveSolicitud,
      ...(typeof parsed.prestamo_id === "string" ? { movimiento_relacionado_id: parsed.prestamo_id } : {}),
      ...(cuenta ? { cuenta_id: cuenta.id } : {}),
      ...(tarjeta ? { credit_card_id: tarjeta.id } : {}),
      ...(msi ? { installments_total: msi } : {}),
      ...(parsed.naturaleza ? { naturaleza: parsed.naturaleza as NaturalezaMovimiento } : {}),
      ...(Array.isArray(parsed.etiquetas) ? { etiquetas: parsed.etiquetas.filter((x): x is string => typeof x === "string") } : {}),
    });
  } catch (err) {
    return { texto: `Error al guardar: ${err instanceof Error ? err.message : "falló el registro"}`, modificado: false };
  }

  return {
    texto: `Movimiento registrado: ${tipo} de ${formatearMonto(monto)}${msi ? ` a ${msi} MSI` : ""} en ${categoria.nombre}${
      nombreTarjetaUsada ? ` · tarjeta de crédito ${nombreTarjetaUsada}` : nombreCuentaUsada ? ` · cuenta ${nombreCuentaUsada}` : ""
    } (${metodoFinal})${descripcion ? ` — ${descripcion}` : ""}${nombreCliente ? ` · cliente ${nombreCliente}` : ""}.`,
    modificado: true,
  };
}

export async function ejecutarEditarMovimiento(
  supabase: SupabaseServerClient,
  userId: string,
  argumentosCrudos: string,
): Promise<{ texto: string; modificado: boolean }> {
  let parsed: {
    id?: unknown;
    monto?: unknown;
    categoria?: unknown;
    metodo_pago?: unknown;
    descripcion?: unknown;
    fecha?: unknown;
    cuenta?: unknown;
    naturaleza?: unknown;
    etiquetas?: unknown;
    requiere_revision?: unknown;
    motivo_revision?: unknown;
  };
  try {
    parsed = JSON.parse(argumentosCrudos) as typeof parsed;
  } catch {
    return { texto: "Error: argumentos inválidos para editar_movimiento.", modificado: false };
  }

  const id = limpiarId(parsed.id);
  if (!id) return { texto: "Error: falta el id del movimiento a editar.", modificado: false };

  const { data: actual, error: errorLectura } = await supabase
    .from("transacciones")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .is("eliminado_en", null)
    .maybeSingle();

  if (errorLectura || !actual) {
    return { texto: `Error: no encontré un movimiento con id "${id}".`, modificado: false };
  }

  let nuevaCategoriaId = actual.categoria_id as string;
  let nombreCategoriaFinal = "";
  const categorias = await obtenerCategorias();
  const catActual = categorias.find((c) => c.id === nuevaCategoriaId);
  nombreCategoriaFinal = catActual?.nombre ?? "Categoría";

  if (typeof parsed.categoria === "string" && parsed.categoria.trim()) {
    const { categoria, parciales } = resolverCategoriaPorNombre(categorias, parsed.categoria.trim(), null);
    if (!categoria) {
      if (parciales.length > 1) {
        return {
          texto: `Error: hay varias categorías parecidas (${parciales.map((c) => c.nombre).join(", ")}). Pregunta cuál usar.`,
          modificado: false,
        };
      }
      return { texto: `Error: no encontré la categoría "${parsed.categoria.trim()}".`, modificado: false };
    }
    nuevaCategoriaId = categoria.id;
    nombreCategoriaFinal = categoria.nombre;
  }

  const nuevoMonto =
    parsed.monto !== undefined && parsed.monto !== null
      ? typeof parsed.monto === "number"
        ? parsed.monto
        : Number(parsed.monto)
      : aNumero(actual.monto as number | string);

  if (!Number.isFinite(nuevoMonto) || nuevoMonto <= 0) {
    return { texto: "Error: el nuevo monto debe ser mayor a 0.", modificado: false };
  }

  const nuevoMetodo: MetodoPago =
    parsed.metodo_pago === "efectivo" || parsed.metodo_pago === "tarjeta"
      ? parsed.metodo_pago
      : (actual.metodo_pago as MetodoPago) ?? "tarjeta";

  const nuevaDescripcion =
    typeof parsed.descripcion === "string" ? parsed.descripcion.trim() || null : (actual.descripcion as string | null);

  const nuevaFecha = typeof parsed.fecha === "string" && parsed.fecha.trim() ? parsed.fecha.trim() : (actual.fecha as string);
  if (!esFechaISO(nuevaFecha)) {
    return { texto: "Error: la fecha debe tener formato YYYY-MM-DD.", modificado: false };
  }

  try {
    if (parsed.naturaleza && !(NATURALEZAS as readonly unknown[]).includes(parsed.naturaleza)) throw new Error("El tipo de movimiento no es válido.");
    const cuentas = await obtenerCuentas();
    const cuenta = typeof parsed.cuenta === "string" ? resolverCuenta(cuentas, parsed.cuenta) : nuevoMetodo !== actual.metodo_pago ? cuentas.find(c => c.codigo === (nuevoMetodo === "efectivo" ? "efectivo" : "principal")) : null;
    if (nuevoMonto !== Number(actual.monto) && actual.naturaleza === "rendimiento" && actual.interes_bruto != null) throw new Error("Este rendimiento tiene bruto y retención. Edita el desglose desde Cuentas para conservar ambos importes.");
    await actualizarTransaccion(id, {
      categoria_id: nuevaCategoriaId,
      monto: nuevoMonto,
      descripcion: nuevaDescripcion,
      metodo_pago: nuevoMetodo,
      fecha: nuevaFecha,
      cliente_id: (actual.cliente_id as string | null) ?? null,
      ...(cuenta ? { cuenta_id: cuenta.id } : {}),
      ...(parsed.naturaleza ? { naturaleza: parsed.naturaleza as NaturalezaMovimiento } : {}),
      ...(Array.isArray(parsed.etiquetas) ? { etiquetas: parsed.etiquetas.filter((x): x is string => typeof x === "string") } : {}),
      ...(typeof parsed.requiere_revision === "boolean" ? { requiere_revision: parsed.requiere_revision, motivo_revision: typeof parsed.motivo_revision === "string" ? parsed.motivo_revision : null } : {}),
    });
  } catch (err) {
    return {
      texto: `Error al actualizar el movimiento: ${err instanceof Error ? err.message : "falló la edición"}`,
      modificado: false,
    };
  }

  return {
    texto: `Movimiento actualizado (id:${id}): ${formatearMonto(nuevoMonto)} en ${nombreCategoriaFinal} (${nuevoMetodo}) con fecha ${nuevaFecha}${nuevaDescripcion ? ` — "${nuevaDescripcion}"` : ""}.`,
    modificado: true,
  };
}

export async function ejecutarEliminarMovimiento(
  supabase: SupabaseServerClient,
  userId: string,
  argumentosCrudos: string,
): Promise<{ texto: string; modificado: boolean }> {
  let parsed: { id?: unknown };
  try {
    parsed = JSON.parse(argumentosCrudos) as typeof parsed;
  } catch {
    return { texto: "Error: argumentos inválidos para eliminar_movimiento.", modificado: false };
  }

  const id = limpiarId(parsed.id);
  if (!id) return { texto: "Error: falta el id del movimiento a eliminar.", modificado: false };

  const { data: actual } = await supabase
    .from("transacciones")
    .select("id, monto, descripcion, fecha, metodo_pago")
    .eq("id", id)
    .eq("user_id", userId)
    .is("eliminado_en", null)
    .maybeSingle();

  if (!actual) {
    return { texto: `Error: no encontré ningún movimiento con id "${id}".`, modificado: false };
  }

  try {
    await eliminarTransaccion(id);
  } catch (err) {
    return {
      texto: `Error al eliminar el movimiento: ${err instanceof Error ? err.message : "falló el borrado"}`,
      modificado: false,
    };
  }

  return {
    texto: `Movimiento eliminado correctamente: ${formatearMonto(aNumero(actual.monto as number | string))} del ${actual.fecha as string}${actual.descripcion ? ` ("${actual.descripcion as string}")` : ""}.`,
    modificado: true,
  };
}

