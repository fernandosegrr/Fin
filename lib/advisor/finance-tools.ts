import { esFechaISO, hoyISOEnMexico, rangoDelMes, esMesCalendario } from "@/lib/dates";
import { formatearMonto } from "@/lib/format";
import { crearTransferencia } from "@/lib/dashboard/transfers";
import { alternarRendimientoAutomatico, obtenerCuentas, registrarRendimiento } from "@/lib/dashboard/accounts";
import { obtenerMovimientosTarjetas, obtenerTarjetasCredito, pagarTarjetaCredito } from "@/lib/dashboard/credit-cards";
import { obtenerInformeFinanciero, buscarHistorialFinanciero, type ItemLibro } from "@/lib/dashboard/ledger";
import { crearCategoria, obtenerCategorias } from "@/lib/dashboard/categories";
import { guardarPresupuesto } from "@/lib/dashboard/budgets";
import { guardarMetaAhorro, obtenerMetaAhorro } from "@/lib/dashboard/goals";
import { crearGastoRecurrente, obtenerGastosRecurrentes } from "@/lib/dashboard/recurring";
import { sincronizarRendimientosAutomaticos } from "@/lib/dashboard/returns-sync";
import { crearTransaccion } from "@/lib/dashboard/transactions";
import { normalizarConcepto } from "@/lib/finance/classification";
import { resumirTarjetaCredito, type TarjetaCredito } from "@/lib/finance/credit-cards";
import { NATURALEZAS, type CuentaFinanciera, type NaturalezaMovimiento } from "@/lib/finance/types";
import type { SupabaseServerClient } from "./types";
import type { TransaccionConCategoria } from "@/lib/types";
import { centavos, naturalezaDe } from "@/lib/finance/ledger";

type Objeto = Record<string, unknown>;
function objeto(s: string): Objeto {
  const v: unknown = JSON.parse(s || "{}");
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Argumentos inválidos.");
  return v as Objeto;
}
function texto(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}
export function resolverCuenta(cuentas: CuentaFinanciera[], nombre: string) {
  const norm = normalizarConcepto(nombre);
  const exactas = cuentas.filter(
    (c) => !c.archivada && (normalizarConcepto(c.nombre) === norm || c.codigo === norm || c.id === nombre),
  );
  const candidatas = exactas.length
    ? exactas
    : cuentas.filter((c) => !c.archivada && normalizarConcepto(c.nombre).includes(norm));
  if (!norm || candidatas.length !== 1) {
    throw new Error(
      `Indica una cuenta sin ambigüedad. Disponibles: ${cuentas
        .filter((c) => !c.archivada)
        .map((c) => c.nombre)
        .join(", ")}.`,
    );
  }
  return candidatas[0];
}

export function resolverTarjetaCredito(tarjetas: TarjetaCredito[], nombre: string): TarjetaCredito {
  const activas = tarjetas.filter((t) => !t.archived);
  if (!activas.length) {
    throw new Error("No tienes tarjetas de crédito registradas todavía. Créala primero en Cuentas → Tarjetas de crédito.");
  }
  const norm = normalizarConcepto(nombre);
  if (!norm && activas.length === 1) return activas[0];
  const exactas = activas.filter(
    (t) => normalizarConcepto(t.name) === norm || t.id === nombre || (t.last_four && t.last_four === nombre.trim()),
  );
  const candidatas = exactas.length
    ? exactas
    : activas.filter(
        (t) =>
          normalizarConcepto(t.name).includes(norm) ||
          (t.bank && normalizarConcepto(t.bank).includes(norm)),
      );
  if (!norm || candidatas.length !== 1) {
    throw new Error(`Indica una tarjeta de crédito sin ambigüedad. Disponibles: ${activas.map((t) => t.name).join(", ")}.`);
  }
  return candidatas[0];
}

export const TOOLS_FINANCIERAS_MUTANTES = [
  "registrar_traspaso",
  "pagar_tarjeta_credito",
  "registrar_rendimiento",
  "crear_categoria",
  "guardar_presupuesto",
  "guardar_meta",
  "reclasificar_movimientos",
  "marcar_recurrente_pagado",
  "crear_gasto_recurrente",
  "configurar_rendimiento_automatico",
];

const MAX_FILAS_CONSULTA_ASESOR = 10_000;

export async function consultarMovimientosFinancieros(crudo: string): Promise<string> {
  try {
    const a = objeto(crudo);
    const tipo = a.tipo === "ingreso" || a.tipo === "egreso" ? a.tipo : "todos";
    const metodoPago =
      a.metodo_pago === "tarjeta" || a.metodo_pago === "efectivo" || a.metodo_pago === "credito"
        ? a.metodo_pago
        : "todos";
    const limite = Math.max(1, Math.min(50, Math.trunc(Number(a.limite) || 25)));
    const offset = Math.max(0, Math.trunc(Number(a.offset) || 0));

    let ids: Set<string> | null = null;
    if (texto(a.categoria)) {
      const n = normalizarConcepto(texto(a.categoria));
      const cats = (await obtenerCategorias()).filter(
        (c) => normalizarConcepto(c.nombre).includes(n) || normalizarConcepto(c.familia || "") === n,
      );
      if (!cats.length) return "No se encontró esa categoría ni familia.";
      ids = new Set(cats.map((c) => c.id));
    }

    const [cuentas, tarjetas] = await Promise.all([obtenerCuentas(), obtenerTarjetasCredito()]);
    const mapaCuentas = new Map(cuentas.map((c) => [c.id, c.nombre]));
    const mapaTarjetas = new Map(tarjetas.map((t) => [t.id, t.name]));
    const tarjetaFiltro = texto(a.tarjeta_credito) ? resolverTarjetaCredito(tarjetas, texto(a.tarjeta_credito)) : null;
    const cuenta = !tarjetaFiltro && texto(a.cuenta) ? resolverCuenta(cuentas, texto(a.cuenta)) : null;
    const naturaleza = texto(a.naturaleza);
    if (naturaleza && !(NATURALEZAS as readonly string[]).includes(naturaleza)) throw new Error("Naturaleza inválida.");

    const filtros = {
      busqueda: texto(a.busqueda),
      tipo,
      metodoPago,
      cuentaId: tarjetaFiltro?.id ?? cuenta?.id,
      naturaleza: (naturaleza as NaturalezaMovimiento) || undefined,
      desde: texto(a.fecha_inicio),
      hasta: texto(a.fecha_fin),
    } as const;

    const todas: ItemLibro[] = [];
    let topeAlcanzado = false;
    for (let posicion = 0; posicion < MAX_FILAS_CONSULTA_ASESOR; posicion += 1000) {
      const pagina = await buscarHistorialFinanciero({ ...filtros, offset: posicion, limite: 1000 });
      todas.push(...pagina.filas);
      if (todas.length >= pagina.total || !pagina.filas.length) break;
      if (posicion + 1000 >= MAX_FILAS_CONSULTA_ASESOR && todas.length < pagina.total) {
        topeAlcanzado = true;
      }
    }

    let filtradas = ids ? todas.filter((i) => i.clase === "transaccion" && ids!.has(i.data.categoria_id)) : todas;
    if (a.orden === "mayor_monto") {
      filtradas = [...filtradas].sort((x, y) => centavos(y.data.monto) - centavos(x.data.monto));
    }

    const sumas: Record<string, number> = {};
    for (const f of filtradas) {
      const n = f.clase === "transferencia" ? "traspaso" : naturalezaDe(f.data);
      sumas[n] = (sumas[n] || 0) + centavos(f.data.monto);
    }

    return JSON.stringify({
      cobertura: topeAlcanzado
        ? `Totales calculados sobre los primeros ${MAX_FILAS_CONSULTA_ASESOR} resultados del filtro`
        : "Totales calculados sobre TODOS los resultados, no solo la página mostrada",
      total: filtradas.length,
      offset,
      mostrados: Math.min(limite, Math.max(0, filtradas.length - offset)),
      totalesPorNaturaleza: Object.fromEntries(Object.entries(sumas).map(([k, v]) => [k, v / 100])),
      movimientos: filtradas.slice(offset, offset + limite).map((i) => ({
        clase: i.clase,
        id: i.data.id,
        fecha: i.fecha,
        monto: i.data.monto,
        descripcion: i.data.descripcion,
        ...(i.clase === "transaccion"
          ? {
              naturaleza: naturalezaDe(i.data),
              categoria: i.data.categoria?.nombre,
              cliente: i.data.cliente?.nombre,
              cuenta: i.data.cuenta_id ? mapaCuentas.get(i.data.cuenta_id) ?? null : null,
              cuenta_destino: i.data.cuenta_destino_id ? mapaCuentas.get(i.data.cuenta_destino_id) ?? null : null,
              tarjeta_credito: i.data.credit_card_id ? mapaTarjetas.get(i.data.credit_card_id) ?? null : null,
              msi: i.data.installments_total ? `${i.data.installment_number}/${i.data.installments_total}` : null,
              etiquetas: i.data.etiquetas,
              requiere_revision: i.data.requiere_revision,
              motivo_revision: i.data.motivo_revision,
            }
          : {
              origen: i.data.cuenta_origen_id ? mapaCuentas.get(i.data.cuenta_origen_id) ?? i.data.origen : i.data.origen,
              destino: i.data.cuenta_destino_id ? mapaCuentas.get(i.data.cuenta_destino_id) ?? i.data.destino : i.data.destino,
            }),
      })),
    });
  } catch (e) {
    return `Error al consultar: ${e instanceof Error ? e.message : "No se pudo consultar"}`;
  }
}

export async function ejecutarHerramientaFinanciera(
  nombre: string,
  crudo: string,
  db: SupabaseServerClient,
  userId: string,
  solicitud: string,
  anio: number,
  mes: number,
): Promise<{ texto: string; modificado: boolean }> {
  try {
    const a = objeto(crudo);
    if (nombre === "consultar_resumen_financiero") {
      const rango = rangoDelMes(anio, mes);
      const finMes = new Date(`${rango.finExclusivo}T12:00:00Z`);
      finMes.setUTCDate(finMes.getUTCDate() - 1);
      const informe = await obtenerInformeFinanciero(
        texto(a.desde) || rango.inicio,
        texto(a.hasta) || (finMes.toISOString().slice(0, 10) < hoyISOEnMexico() ? finMes.toISOString().slice(0, 10) : hoyISOEnMexico()),
      );
      return { texto: JSON.stringify(informe), modificado: false };
    }

    if (nombre === "registrar_traspaso") {
      const cuentas = await obtenerCuentas();
      const origen = resolverCuenta(cuentas, texto(a.origen));
      const destino = resolverCuenta(cuentas, texto(a.destino));
      await crearTransferencia({
        monto: Number(a.monto),
        origen: origen.metodo_pago,
        destino: destino.metodo_pago,
        cuenta_origen_id: origen.id,
        cuenta_destino_id: destino.id,
        fecha: texto(a.fecha) || undefined,
        descripcion: texto(a.descripcion) || null,
        clave_solicitud: solicitud,
      });
      return {
        texto: `Traspaso registrado: ${formatearMonto(Number(a.monto))} de ${origen.nombre} a ${destino.nombre}. No es consumo ni un nuevo ingreso.`,
        modificado: true,
      };
    }

    if (nombre === "pagar_tarjeta_credito") {
      const [tarjetas, cuentas, movsTarjetas] = await Promise.all([
        obtenerTarjetasCredito(),
        obtenerCuentas(),
        obtenerMovimientosTarjetas(),
      ]);
      const tarjeta = resolverTarjetaCredito(tarjetas, texto(a.tarjeta));
      const cuenta = texto(a.cuenta_origen)
        ? resolverCuenta(cuentas, texto(a.cuenta_origen))
        : cuentas.find((c) => !c.archivada && c.codigo === "principal") ?? cuentas.find((c) => !c.archivada);
      if (!cuenta) throw new Error("No encontré una cuenta activa de origen para pagar la tarjeta.");
      const resumen = resumirTarjetaCredito(tarjeta, movsTarjetas, hoyISOEnMexico());
      const tipoPago = texto(a.tipo_pago);
      const montoPago =
        tipoPago === "corte"
          ? resumen.saldoAlCorte
          : tipoPago === "total"
            ? resumen.saldoActual
            : Number(a.monto);
      if (!Number.isFinite(montoPago) || montoPago <= 0) {
        throw new Error(
          tipoPago === "corte"
            ? `La tarjeta ${tarjeta.name} no tiene saldo pendiente al corte ($0).`
            : "Indica un monto válido mayor a 0 para pagar la tarjeta.",
        );
      }
      await pagarTarjetaCredito({
        credit_card_id: tarjeta.id,
        cuenta_id: cuenta.id,
        monto: montoPago,
        fecha: texto(a.fecha) || hoyISOEnMexico(),
        descripcion: texto(a.descripcion) || `Pago a ${tarjeta.name}`,
        clave_solicitud: solicitud,
      });
      return {
        texto: `Pago a tarjeta registrado: ${formatearMonto(montoPago)} desde ${cuenta.nombre} hacia ${tarjeta.name}. Se descontó de tu cuenta líquida y liberó línea en tu tarjeta sin duplicar gastos.`,
        modificado: true,
      };
    }

    if (nombre === "registrar_rendimiento") {
      const cuenta = resolverCuenta(await obtenerCuentas(), texto(a.cuenta));
      await registrarRendimiento({
        cuenta_id: cuenta.id,
        fecha: texto(a.fecha) || hoyISOEnMexico(),
        bruto: a.bruto == null ? undefined : Number(a.bruto),
        retencion: a.retencion == null ? undefined : Number(a.retencion),
        neto: a.neto == null ? undefined : Number(a.neto),
        descripcion: texto(a.descripcion),
        clave_solicitud: solicitud,
      });
      return {
        texto: `Interés real registrado en ${cuenta.nombre}. Se conservan bruto, retención y neto cuando se proporcionan; no se acreditó una proyección.`,
        modificado: true,
      };
    }

    if (nombre === "configurar_rendimiento_automatico") {
      const accion = texto(a.accion);
      if (accion === "sincronizar") {
        const sync = await sincronizarRendimientosAutomaticos({ db, userId });
        if (sync.acreditados === 0) {
          return {
            texto: "Todos tus rendimientos automáticos hasta ayer ya están al día; no había días pendientes por acreditar.",
            modificado: false,
          };
        }
        return {
          texto: `Rendimientos automáticos sincronizados: se acreditaron ${sync.acreditados} ${sync.acreditados === 1 ? "día" : "días"} por un total neto de ${formatearMonto(sync.montoNeto)}.`,
          modificado: true,
        };
      }
      if (accion === "activar" || accion === "desactivar") {
        const cuenta = resolverCuenta(await obtenerCuentas(), texto(a.cuenta));
        const activar = accion === "activar";
        await alternarRendimientoAutomatico(cuenta.id, activar);
        if (activar) {
          const sync = await sincronizarRendimientosAutomaticos({ db, userId });
          const detalleSync =
            sync.acreditados > 0
              ? ` Además, se acreditaron ${sync.acreditados} ${sync.acreditados === 1 ? "día pendiente" : "días pendientes"} (${formatearMonto(sync.montoNeto)} netos).`
              : "";
          return {
            texto: `Rendimiento automático activado en ${cuenta.nombre}.${detalleSync}`,
            modificado: true,
          };
        }
        return {
          texto: `Rendimiento automático pausado en ${cuenta.nombre}. Los rendimientos ya acreditados se conservan.`,
          modificado: true,
        };
      }
      throw new Error("Indica una acción válida: activar, desactivar o sincronizar.");
    }

    if (nombre === "crear_categoria") {
      const tipo = a.tipo === "ingreso" ? "ingreso" : a.tipo === "egreso" ? "egreso" : null;
      if (!tipo) throw new Error("Indica ingreso o egreso.");
      const cat = await crearCategoria({
        nombre: texto(a.nombre),
        tipo,
        grupo: tipo === "ingreso" ? null : a.grupo === "fijo" ? "fijo" : "variable",
        familia: texto(a.familia),
        aliases: Array.isArray(a.aliases) ? a.aliases.filter((x): x is string => typeof x === "string") : [],
      });
      return { texto: `Categoría creada: ${cat.nombre}, id:${cat.id}.`, modificado: true };
    }

    if (nombre === "guardar_presupuesto") {
      const categorias = await obtenerCategorias();
      const cat = categorias.find((c) => !c.archivada && normalizarConcepto(c.nombre) === normalizarConcepto(texto(a.categoria)));
      if (!cat || cat.tipo !== "egreso" || (cat.naturaleza && cat.naturaleza !== "egreso")) {
        throw new Error("Elige una categoría de consumo existente.");
      }
      const ay = Number(a.anio ?? anio);
      const mm = Number(a.mes ?? mes);
      if (!esMesCalendario(ay, mm)) throw new Error("El mes no es válido.");
      await guardarPresupuesto(cat.id, Number(a.limite), rangoDelMes(ay, mm).inicio);
      return {
        texto: `Presupuesto guardado: ${cat.nombre}, ${formatearMonto(Number(a.limite))}, ${ay}-${String(mm).padStart(2, "0")}.`,
        modificado: true,
      };
    }

    if (nombre === "guardar_meta") {
      let cuentaVinculada: CuentaFinanciera | null = null;
      let cuentaId: string | null | undefined;
      if (a.cuenta !== undefined && a.cuenta !== null) {
        const cuentaTxt = texto(a.cuenta);
        if (!cuentaTxt || normalizarConcepto(cuentaTxt) === "todas") {
          cuentaId = null;
        } else {
          cuentaVinculada = resolverCuenta(await obtenerCuentas(), cuentaTxt);
          cuentaId = cuentaVinculada.id;
        }
      } else {
        cuentaId = (await obtenerMetaAhorro())?.cuenta_id ?? null;
      }

      const r = await guardarMetaAhorro({
        nombre: texto(a.nombre),
        monto_objetivo: Number(a.objetivo),
        fecha_limite: texto(a.fecha_limite) || null,
        cuenta_id: cuentaId,
      });
      if (!r.ok) throw new Error(r.error);
      return {
        texto: `Meta guardada: ${r.meta.nombre}, objetivo ${formatearMonto(r.meta.monto_objetivo)}. ${
          cuentaVinculada
            ? `Vinculada a la cuenta ${cuentaVinculada.nombre}.`
            : "El progreso usa el ahorro separado del disponible."
        }`,
        modificado: true,
      };
    }

    if (nombre === "marcar_recurrente_pagado") {
      const recurrentes = await obtenerGastosRecurrentes();
      if (!recurrentes.length) throw new Error("No tienes suscripciones ni pagos fijos registrados.");
      const idBuscado = texto(a.id).replace(/^id:/i, "");
      const nombreBuscado = texto(a.gasto);
      let recurrente = idBuscado ? recurrentes.find((g) => g.id === idBuscado) : undefined;

      if (!recurrente && nombreBuscado) {
        const norm = normalizarConcepto(nombreBuscado);
        const exactos = recurrentes.filter((g) => normalizarConcepto(g.nombre) === norm);
        const parciales = exactos.length
          ? exactos
          : recurrentes.filter((g) => normalizarConcepto(g.nombre).includes(norm));
        if (parciales.length !== 1) {
          throw new Error(
            `Indica qué pago recurrente marcar sin ambigüedad. Disponibles: ${recurrentes.map((g) => g.nombre).join(", ")}.`,
          );
        }
        recurrente = parciales[0];
      }
      if (!recurrente) {
        throw new Error(
          `No encontré ese pago recurrente. Disponibles: ${recurrentes.map((g) => g.nombre).join(", ")}.`,
        );
      }

      const fechaPago = texto(a.fecha) || hoyISOEnMexico();
      if (!esFechaISO(fechaPago)) throw new Error("La fecha debe ser YYYY-MM-DD.");
      const montoPago = a.monto != null ? Number(a.monto) : Number(recurrente.monto);
      if (!Number.isFinite(montoPago) || montoPago <= 0) throw new Error("El monto debe ser mayor a 0.");

      const mesCubiertoRaw = texto(a.mes_cubierto);
      let periodoCubierto: string | null = null;
      if (mesCubiertoRaw) {
        if (!/^\d{4}-\d{2}$/.test(mesCubiertoRaw)) throw new Error("mes_cubierto debe tener formato YYYY-MM.");
        periodoCubierto = `${mesCubiertoRaw}-01`;
      }

      const tarjetaTxt = texto(a.tarjeta_credito);
      const usaTdc = Boolean(tarjetaTxt) || (!texto(a.cuenta) && recurrente.metodo_pago === "credito");
      const tarjeta = usaTdc
        ? resolverTarjetaCredito(await obtenerTarjetasCredito(), tarjetaTxt || recurrente.credit_card_id || "")
        : null;
      const cuenta = !tarjeta && texto(a.cuenta) ? resolverCuenta(await obtenerCuentas(), texto(a.cuenta)) : null;

      let categoriaId = recurrente.categoria_id;
      if (!categoriaId) {
        const catFallback = (await obtenerCategorias()).find((c) => !c.archivada && c.tipo === "egreso");
        if (!catFallback) throw new Error("El pago recurrente no tiene categoría asignada.");
        categoriaId = catFallback.id;
      }

      await crearTransaccion({
        categoria_id: categoriaId,
        monto: montoPago,
        descripcion: periodoCubierto ? `${recurrente.nombre} (adelantado ${mesCubiertoRaw})` : recurrente.nombre,
        metodo_pago: tarjeta ? "credito" : (cuenta?.metodo_pago ?? recurrente.metodo_pago),
        fecha: fechaPago,
        gasto_recurrente_id: recurrente.id,
        ...(cuenta ? { cuenta_id: cuenta.id } : {}),
        ...(tarjeta ? { credit_card_id: tarjeta.id } : {}),
        ...(periodoCubierto ? { periodo_cubierto: periodoCubierto } : {}),
        clave_solicitud: solicitud,
      });

      return {
        texto: `Pago recurrente registrado: ${recurrente.nombre} por ${formatearMonto(montoPago)} (${fechaPago})${
          tarjeta ? ` con tarjeta de crédito ${tarjeta.name}` : cuenta ? ` en ${cuenta.nombre}` : ""
        }${periodoCubierto ? ` cubriendo ${mesCubiertoRaw}` : ""}.`,
        modificado: true,
      };
    }

    if (nombre === "crear_gasto_recurrente") {
      const metodo =
        a.metodo_pago === "efectivo" || a.metodo_pago === "tarjeta" || a.metodo_pago === "credito"
          ? a.metodo_pago
          : null;
      if (!metodo) throw new Error("El método de pago debe ser efectivo, tarjeta o credito.");
      const diaCobro = Math.trunc(Number(a.dia_cobro));
      const categorias = await obtenerCategorias();
      const normCat = normalizarConcepto(texto(a.categoria));
      const cat = categorias.find(
        (c) =>
          !c.archivada &&
          c.tipo === "egreso" &&
          (!c.naturaleza || c.naturaleza === "egreso") &&
          normalizarConcepto(c.nombre) === normCat,
      );
      if (!cat) {
        throw new Error(
          `Elige una categoría de consumo existente para el gasto recurrente. Disponibles: ${categorias
            .filter((c) => !c.archivada && c.tipo === "egreso" && (!c.naturaleza || c.naturaleza === "egreso"))
            .map((c) => c.nombre)
            .join(", ")}.`,
        );
      }
      const tarjeta =
        metodo === "credito" || texto(a.tarjeta_credito)
          ? resolverTarjetaCredito(await obtenerTarjetasCredito(), texto(a.tarjeta_credito))
          : null;

      await crearGastoRecurrente({
        nombre: texto(a.nombre),
        monto: Number(a.monto),
        dia_cobro: diaCobro,
        categoria_id: cat.id,
        metodo_pago: tarjeta ? "credito" : metodo,
        credit_card_id: tarjeta?.id ?? null,
      });

      return {
        texto: `Pago recurrente creado: ${texto(a.nombre)} por ${formatearMonto(Number(a.monto))} (día ${diaCobro}, ${cat.nombre}, ${tarjeta ? `TDC ${tarjeta.name}` : metodo}).`,
        modificado: true,
      };
    }

    if (nombre === "reclasificar_movimientos") {
      if (!Array.isArray(a.movimientos) || !a.movimientos.length || a.movimientos.length > 50) {
        throw new Error("Indica entre 1 y 50 movimientos identificados.");
      }
      const cambios = a.movimientos as Objeto[];
      const ids = cambios.map((c) => texto(c.id));
      if (new Set(ids).size !== ids.length) throw new Error("No repitas el mismo movimiento en el lote.");

      const { data, error } = await db
        .from("transacciones")
        .select("*")
        .eq("user_id", userId)
        .is("eliminado_en", null)
        .in("id", ids);
      if (error) throw new Error(error.message);

      const actuales = (data ?? []) as TransaccionConCategoria[];
      if (actuales.length !== ids.length) {
        throw new Error("No se encontraron todos los movimientos de tu cuenta; no se modificó ninguno.");
      }

      const categorias = (await obtenerCategorias()).filter((c) => !c.archivada);
      const filas = cambios.map((c) => {
        const antes = actuales.find((t) => t.id === texto(c.id))!;
        const candidatas = categorias.filter(
          (cat) => normalizarConcepto(cat.nombre) === normalizarConcepto(texto(c.categoria)),
        );
        if (candidatas.length !== 1) throw new Error(`Categoría ambigua o inexistente: ${texto(c.categoria)}.`);
        const cat = candidatas[0];
        const n = texto(c.naturaleza) || cat.naturaleza || antes.naturaleza || cat.tipo;
        if (!(NATURALEZAS as readonly string[]).includes(n) || n === "traspaso") {
          throw new Error("Usa registrar_traspaso para mover ahorro; este lote cambia conceptos y etiquetas.");
        }
        return {
          antes,
          despues: {
            id: antes.id,
            user_id: userId,
            categoria_id: cat.id,
            naturaleza: n as NaturalezaMovimiento,
            cuenta_destino_id: null,
            requiere_revision: false,
            motivo_revision: null,
            ...(n !== "rendimiento" ? { interes_bruto: null, impuesto_retenido: null } : {}),
            ...(Array.isArray(c.etiquetas)
              ? { etiquetas: c.etiquetas.filter((s): s is string => typeof s === "string").slice(0, 12) }
              : {}),
          },
        };
      });

      const r = await db.rpc("aplicar_plan_financiero", {
        p_plan: { transacciones: filas },
        p_lote: solicitud,
        p_nombre: "Reclasificación del asistente",
      });
      if (r.error) throw new Error(r.error.message);
      return {
        texto: `${filas.length} movimientos reclasificados. Se conservaron importes, fechas, cuentas y etiquetas no modificadas. Lote reversible: ${solicitud}.`,
        modificado: true,
      };
    }

    return { texto: "Herramienta financiera desconocida.", modificado: false };
  } catch (e) {
    return { texto: `Error: ${e instanceof Error ? e.message : "No se pudo completar la acción"}`, modificado: false };
  }
}

function herramienta(name: string, description: string, properties: Objeto, required: string[] = []) {
  return {
    type: "function" as const,
    function: {
      name,
      description,
      parameters: { type: "object", properties, required, additionalProperties: false },
    },
  };
}
const cadena = { type: "string" };
const numero = { type: "number" };
const fecha = { type: "string", description: "YYYY-MM-DD" };

export const HERRAMIENTAS_FINANCIERAS = [
  herramienta(
    "consultar_resumen_financiero",
    "Calcula ingresos ganados, apoyos, consumo, reembolsos, deuda, ahorro, saldos por cuenta y proyecciones. Usa todo el historial, sin límite de muestra. Las fechas delimitan el periodo de actividad; los saldos incluyen el arrastre anterior. Para todo el historial usa desde=2000-01-01.",
    { desde: fecha, hasta: fecha },
  ),
  herramienta(
    "registrar_traspaso",
    "Registra un movimiento real entre cuentas propias, incluido aportar o retirar ahorro. Usar cuando el usuario pide registrar el traslado; no mueve dinero en el banco.",
    { origen: cadena, destino: cadena, monto: numero, fecha, descripcion: cadena },
    ["origen", "destino", "monto"],
  ),
  herramienta(
    "pagar_tarjeta_credito",
    "Registra un pago a una tarjeta de crédito desde una cuenta de débito/efectivo (sin contarlo como gasto nuevo). Permite pagar el saldo al corte ('corte'), el saldo total ('total') o un monto personalizado.",
    {
      tarjeta: { type: "string", description: "Nombre o últimos 4 dígitos de la tarjeta de crédito (opcional si solo tiene una)." },
      cuenta_origen: { type: "string", description: "Nombre de la cuenta de débito/efectivo origen (por defecto principal)." },
      tipo_pago: { type: "string", enum: ["corte", "total", "personalizado"] },
      monto: { type: "number", description: "Monto en MXN (obligatorio si tipo_pago es personalizado o se omite tipo_pago)." },
      fecha,
      descripcion: cadena,
    },
  ),
  herramienta(
    "registrar_rendimiento",
    "Registra interés realmente acreditado de forma manual, nunca una estimación. Indica bruto y retención juntos, o solamente neto si no conoce el desglose.",
    { cuenta: cadena, fecha, bruto: numero, retencion: numero, neto: numero, descripcion: cadena },
    ["cuenta"],
  ),
  herramienta(
    "configurar_rendimiento_automatico",
    "Activa o pausa el cálculo diario automático de rendimientos en una cuenta remunerada, o sincroniza de inmediato los días vencidos pendientes hasta ayer.",
    {
      accion: { type: "string", enum: ["activar", "desactivar", "sincronizar"] },
      cuenta: { type: "string", description: "Nombre de la cuenta remunerada (obligatorio para activar o desactivar)." },
    },
    ["accion"],
  ),
  herramienta(
    "crear_categoria",
    "Crea una categoría específica cuando lo pide el usuario. Los alias son conceptos que sugerirán esa categoría en capturas futuras.",
    {
      nombre: cadena,
      tipo: { type: "string", enum: ["ingreso", "egreso"] },
      familia: cadena,
      grupo: { type: "string", enum: ["fijo", "variable"] },
      aliases: { type: "array", items: cadena },
    },
    ["nombre", "tipo"],
  ),
  herramienta(
    "guardar_presupuesto",
    "Guarda el límite mensual de una categoría de consumo existente. Un límite de cero quita el presupuesto. No trata ahorro ni capital como gasto.",
    { categoria: cadena, limite: numero, anio: numero, mes: numero },
    ["categoria", "limite"],
  ),
  herramienta(
    "guardar_meta",
    "Define o actualiza la meta de ahorro del usuario con un objetivo positivo. Opcionalmente vincula el progreso al saldo de una cuenta específica (o usa 'todas' para medir sobre todo el ahorro).",
    { nombre: cadena, objetivo: numero, fecha_limite: fecha, cuenta: cadena },
    ["nombre", "objetivo"],
  ),
  herramienta(
    "marcar_recurrente_pagado",
    "Registra el pago de una suscripción o gasto recurrente existente (con débito, efectivo o tarjeta de crédito) y opcionalmente adelanta un mes futuro con mes_cubierto (YYYY-MM).",
    {
      gasto: cadena,
      id: cadena,
      monto: numero,
      fecha,
      cuenta: cadena,
      tarjeta_credito: { type: "string", description: "Nombre de la tarjeta de crédito si se pagó con TDC." },
      mes_cubierto: { type: "string", description: "Mes que cubre en formato YYYY-MM para adelantar un pago futuro (ej. 2026-05)." },
    },
  ),
  herramienta(
    "crear_gasto_recurrente",
    "Crea una nueva suscripción o pago fijo mensual (ej. Diri, renta, streaming, gimnasio), con débito, efectivo o tarjeta de crédito.",
    {
      nombre: cadena,
      monto: numero,
      dia_cobro: { type: "number", description: "Día del mes en que se cobra (1 a 31)." },
      categoria: cadena,
      metodo_pago: { type: "string", enum: ["tarjeta", "efectivo", "credito"] },
      tarjeta_credito: { type: "string", description: "Nombre de la tarjeta de crédito si metodo_pago es credito." },
    },
    ["nombre", "monto", "dia_cobro", "categoria", "metodo_pago"],
  ),
  herramienta(
    "reclasificar_movimientos",
    "Reclasifica atómicamente hasta 50 movimientos identificados por ID. Conserva montos y fechas, permite corregir naturaleza y etiquetas, y deja un lote reversible. No usar para crear traspasos.",
    {
      movimientos: {
        type: "array",
        minItems: 1,
        maxItems: 50,
        items: {
          type: "object",
          properties: {
            id: cadena,
            categoria: cadena,
            naturaleza: { type: "string", enum: [...NATURALEZAS].filter((n) => n !== "traspaso") },
            etiquetas: { type: "array", items: cadena },
          },
          required: ["id", "categoria"],
          additionalProperties: false,
        },
      },
    },
    ["movimientos"],
  ),
];
