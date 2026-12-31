import { centavos, naturalezaDe, signoMovimiento } from "./ledger";
import type { CuentaConSaldo, CuentaFinanciera, FilaFinanciera, TraspasoFinanciero } from "./types";

const PRECISION = BigInt(1_000_000_000);
const CIEN = BigInt(100);
const BPS = BigInt(10_000);
const BASE_INTERES = BigInt(360);
const BASE_IMPUESTO = BigInt(365);

export const ETIQUETA_RENDIMIENTO_AUTO = "Automático";

export interface ProyeccionCuenta {
  cuentaId: string;
  nombre: string;
  saldo: number;
  tasaPonderada: number;
  bruto: number;
  retencion: number;
  neto: number;
  saldoProyectado: number;
}

export interface RendimientoDiarioPendiente {
  cuentaId: string;
  cuentaNombre: string;
  fecha: string;
  diaDevengado: string;
  bruto: number;
  retencion: number;
  neto: number;
  tasaPonderada: number;
}

/** Proyección, nunca una acreditación. Conserva fracciones de centavo y capitaliza el neto. */
export function proyectarRendimientos(cuentas: CuentaConSaldo[], dias: number, fechaInicio: string): ProyeccionCuenta[] {
  if (!Number.isInteger(dias) || dias < 1 || dias > 366) throw new Error("El periodo de proyección no es válido.");
  const simulador = crearSimulador(cuentas);
  for (let dia = 0; dia < dias; dia++) simulador.avanzar(sumarDias(fechaInicio, dia));
  return simulador.resultados();
}

export function sumarDias(fecha: string, dias: number) {
  const d = new Date(`${fecha}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10);
}

interface SaldosDiarios {
  saldoInicialCentavos: Map<string, number>;
  deltasPorFecha: Map<string, Map<string, number>>;
  saldoFinalCentavos: Map<string, number>;
}

/** Calcula en una sola pasada O(N) el saldo inicial y los cambios diarios por cuenta hasta `hasta` (inclusive). */
function construirSaldosDiarios(
  cuentas: CuentaFinanciera[],
  filas: FilaFinanciera[],
  traspasos: TraspasoFinanciero[],
  inicio: string,
  hasta: string,
): SaldosDiarios {
  const porId = new Map(cuentas.map(c => [c.id, c]));
  const defecto = (metodo?: string) => cuentas.find(c => c.codigo === (metodo === "efectivo" ? "efectivo" : "principal"))?.id;
  const saldoInicialCentavos = new Map<string, number>();
  const deltasPorFecha = new Map<string, Map<string, number>>();
  const saldoFinalCentavos = new Map<string, number>();

  function acumular(id: string | null | undefined, importe: number, fecha: string) {
    if (!id || !porId.has(id)) throw new Error("Hay un movimiento sin cuenta válida. No se puede mostrar un saldo fiable.");
    saldoFinalCentavos.set(id, (saldoFinalCentavos.get(id) ?? 0) + importe);
    if (fecha < inicio) {
      saldoInicialCentavos.set(id, (saldoInicialCentavos.get(id) ?? 0) + importe);
    } else {
      let delDia = deltasPorFecha.get(fecha);
      if (!delDia) {
        delDia = new Map<string, number>();
        deltasPorFecha.set(fecha, delDia);
      }
      delDia.set(id, (delDia.get(id) ?? 0) + importe);
    }
  }

  function trasladar(origen: string | null | undefined, destino: string | null | undefined, monto: number, fecha: string) {
    if (origen === destino) throw new Error("Un traspaso debe tener dos cuentas distintas.");
    acumular(origen, -monto, fecha);
    acumular(destino, monto, fecha);
  }

  for (const t of filas) {
    if (t.eliminado_en || t.fecha > hasta) continue;
    const n = naturalezaDe(t);
    const monto = centavos(t.monto);
    if (t.credit_card_id && n !== "credit_card_payment") continue;
    const cuenta = t.cuenta_id ?? defecto(t.metodo_pago);
    if (n === "traspaso") {
      trasladar(cuenta, t.cuenta_destino_id, monto, t.fecha);
      continue;
    }
    if (n === "credit_card_payment") {
      acumular(cuenta, -monto, t.fecha);
      continue;
    }
    acumular(cuenta, monto * signoMovimiento(t), t.fecha);
  }

  for (const t of traspasos) {
    if (t.eliminado_en || t.fecha > hasta) continue;
    trasladar(t.cuenta_origen_id ?? defecto(t.origen), t.cuenta_destino_id ?? defecto(t.destino), centavos(t.monto), t.fecha);
  }

  return { saldoInicialCentavos, deltasPorFecha, saldoFinalCentavos };
}

function cuentasConSaldoInicial(cuentas: CuentaFinanciera[], saldosCentavos: Map<string, number>): CuentaConSaldo[] {
  return cuentas.map(c => {
    const saldo = (saldosCentavos.get(c.id) ?? 0) / 100;
    return { ...c, saldo, saldoInicial: saldo, variacion: 0, rendimientosMes: 0, retencionesMes: 0 };
  });
}

function crearSimulador(cuentas: CuentaConSaldo[], desdePorCuenta = new Map<string, string>()) {
  const fondos = cuentas.filter(c => c.grupo_rendimiento && c.rendimiento_desde && !c.archivada);
  const estados = fondos.map(c => ({
    cuenta: c, saldo: BigInt(centavos(c.saldo)), inicial: BigInt(centavos(c.saldo)),
    residuoInteres: BigInt(0), residuoImpuesto: BigInt(0), bruto: BigInt(0), impuesto: BigInt(0), tasa: 0,
  }));
  const grupos = new Map<string, typeof estados>();
  for (const e of estados) {
    const clave = `${e.cuenta.user_id}:${e.cuenta.grupo_rendimiento}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), e]);
  }
  function avanzar(iso: string, opciones?: { capitalizar?: (cuentaId: string) => boolean; registrarPago?: (e: (typeof estados)[number], pago: bigint, retenido: bigint) => void }) {
    for (const grupo of grupos.values()) {
      const activos = grupo.filter(e => e.cuenta.rendimiento_desde! <= iso && e.saldo > BigInt(0));
      const total = activos.reduce((s, e) => s + e.saldo, BigInt(0));
      if (total <= BigInt(0)) continue;
      const config = activos[0].cuenta;
      // Los apartados de un producto comparten límites y una tasa ponderada.
      if (activos.some(e => ["tasa_anual", "tasa_excedente", "tasa_superior", "limite_preferente", "limite_segundo_tramo"].some(k => Number(e.cuenta[k as keyof CuentaConSaldo]) !== Number(config[k as keyof CuentaConSaldo])))) {
        throw new Error("Los apartados del mismo producto deben compartir tasas y límites.");
      }
      const primero = BigInt(centavos(config.limite_preferente));
      const segundo = BigInt(centavos(config.limite_segundo_tramo));
      const tramo1 = total < primero ? total : primero;
      const sobre1 = total > primero ? total - primero : BigInt(0);
      const capacidad2 = segundo - primero;
      const tramo2 = sobre1 < capacidad2 ? sobre1 : capacidad2;
      const tramo3 = total > segundo ? total - segundo : BigInt(0);
      const ponderado = tramo1 * BigInt(Math.round(config.tasa_anual * 100))
        + tramo2 * BigInt(Math.round(config.tasa_excedente * 100))
        + tramo3 * BigInt(Math.round(config.tasa_superior * 100));
      for (const e of activos) {
        if ((desdePorCuenta.get(e.cuenta.id) || e.cuenta.rendimiento_desde!) > iso) continue;
        const devengado = e.saldo * ponderado * PRECISION / (total * BPS * BASE_INTERES);
        const impuesto = e.saldo * BigInt(Math.round(e.cuenta.retencion_anual * 100)) * PRECISION / (BPS * BASE_IMPUESTO);
        e.residuoInteres += devengado;
        e.residuoImpuesto += impuesto;
        const pago = e.residuoInteres / PRECISION;
        const retenido = e.residuoImpuesto / PRECISION;
        e.residuoInteres %= PRECISION; e.residuoImpuesto %= PRECISION;
        e.tasa = Number(ponderado * CIEN / total) / 10_000;
        const capitalizar = opciones?.capitalizar ? opciones.capitalizar(e.cuenta.id) : true;
        if (capitalizar) {
          e.bruto += pago;
          e.impuesto += retenido;
          e.saldo += pago - retenido;
          opciones?.registrarPago?.(e, pago, retenido);
        }
      }
    }
  }
  function resultados() {
    return estados.map(e => ({
      cuentaId: e.cuenta.id, nombre: e.cuenta.nombre, saldo: Number(e.inicial) / 100,
      tasaPonderada: e.tasa, bruto: Number(e.bruto) / 100, retencion: Number(e.impuesto) / 100,
      neto: Number(e.bruto - e.impuesto) / 100, saldoProyectado: Number(e.saldo) / 100,
    }));
  }
  function actualizarSaldosCentavos(saldosLibro: Map<string, number>) {
    for (const e of estados) e.saldo = BigInt(saldosLibro.get(e.cuenta.id) ?? 0) + e.bruto - e.impuesto;
  }
  return { avanzar, resultados, actualizarSaldosCentavos };
}

export interface EstimacionAcumulada {
  hasta: string;
  desdePorCuenta: Record<string, string>;
  cuentas: ProyeccionCuenta[];
}

/** Interés aún no confirmado, al inicio de `hasta`. No crea asientos.
 * Un abono real o una conciliación ancla el cálculo de nuevo en cada cuenta.
 * Los movimientos diarios y el límite conjunto se consideran antes de devengar.
 */
export function estimarRendimientosPendientes(cuentas: CuentaFinanciera[], filas: FilaFinanciera[], traspasos: TraspasoFinanciero[], hasta: string): EstimacionAcumulada {
  const vigentes = filas.filter(t => !t.eliminado_en && t.fecha <= hasta);
  const desde = new Map(cuentas.filter(c => c.grupo_rendimiento && c.rendimiento_desde && !c.archivada).map(c => [c.id, c.rendimiento_desde!]));
  for (const t of vigentes) {
    const n = naturalezaDe(t);
    if (!["rendimiento", "ajuste_entrada", "ajuste_salida"].includes(n)) continue;
    const id = t.cuenta_id || cuentas.find(c => c.codigo === (t.metodo_pago === "efectivo" ? "efectivo" : "principal"))?.id;
    if (id && desde.has(id) && t.fecha > desde.get(id)!) desde.set(id, t.fecha);
  }
  const inicio = [...desde.values()].sort()[0] || hasta;
  if ((Date.parse(hasta) - Date.parse(inicio)) / 86400000 > 3660) throw new Error("Concilia el saldo de la cuenta para actualizar una estimación de más de diez años.");

  const { saldoInicialCentavos, deltasPorFecha, saldoFinalCentavos } = construirSaldosDiarios(cuentas, vigentes, traspasos, inicio, hasta);
  const simulador = crearSimulador(cuentasConSaldoInicial(cuentas, saldoFinalCentavos), desde);
  const saldoCorriente = new Map(saldoInicialCentavos);

  for (let dia = inicio; dia < hasta; dia = sumarDias(dia, 1)) {
    const deltas = deltasPorFecha.get(dia);
    if (deltas) {
      for (const [id, delta] of deltas) saldoCorriente.set(id, (saldoCorriente.get(id) ?? 0) + delta);
    }
    simulador.actualizarSaldosCentavos(saldoCorriente);
    simulador.avanzar(dia);
  }
  simulador.actualizarSaldosCentavos(saldoFinalCentavos);
  return { hasta, desdePorCuenta: Object.fromEntries(desde), cuentas: simulador.resultados() };
}

/**
 * Calcula los rendimientos diarios pendientes de acreditar automáticamente hasta `hasta` (exclusivo;
 * el rendimiento devengado el día `d` se acredita con fecha `d + 1`, cuando el día ya cerró).
 * Conserva residuos fraccionarios entre días ya acreditados automáticamente y se reancla ante
 * rendimientos manuales o conciliaciones de saldo.
 */
export function calcularRendimientosAutomaticosPendientes(
  cuentas: CuentaFinanciera[],
  filas: FilaFinanciera[],
  traspasos: TraspasoFinanciero[],
  hasta: string,
): RendimientoDiarioPendiente[] {
  const vigentes = filas.filter(t => !t.eliminado_en && t.fecha <= hasta);
  const elegibles = cuentas.filter(
    c => c.grupo_rendimiento && c.rendimiento_desde && !c.archivada && c.rendimiento_automatico !== false,
  );
  if (!elegibles.length) return [];

  const anclaManual = new Map<string, string>(elegibles.map(c => [c.id, c.rendimiento_desde!]));
  const ultimaAcreditada = new Map<string, string>(elegibles.map(c => [c.id, c.rendimiento_desde!]));

  for (const t of vigentes) {
    const n = naturalezaDe(t);
    const id = t.cuenta_id || cuentas.find(c => c.codigo === (t.metodo_pago === "efectivo" ? "efectivo" : "principal"))?.id;
    if (!id || !anclaManual.has(id)) continue;

    const esAuto = n === "rendimiento" && (t.etiquetas ?? []).includes(ETIQUETA_RENDIMIENTO_AUTO);
    if (esAuto) {
      if (t.fecha > ultimaAcreditada.get(id)!) ultimaAcreditada.set(id, t.fecha);
    } else if (["rendimiento", "ajuste_entrada", "ajuste_salida"].includes(n)) {
      if (t.fecha > anclaManual.get(id)!) anclaManual.set(id, t.fecha);
      if (t.fecha > ultimaAcreditada.get(id)!) ultimaAcreditada.set(id, t.fecha);
    }
  }

  const inicio = [...anclaManual.values()].sort()[0] || hasta;
  if ((Date.parse(hasta) - Date.parse(inicio)) / 86400000 > 3660) {
    throw new Error("Concilia el saldo de la cuenta para actualizar una estimación de más de diez años.");
  }

  const { saldoInicialCentavos, deltasPorFecha, saldoFinalCentavos } = construirSaldosDiarios(
    cuentas,
    vigentes,
    traspasos,
    inicio,
    hasta,
  );
  const simulador = crearSimulador(cuentasConSaldoInicial(cuentas, saldoFinalCentavos), anclaManual);
  const saldoCorriente = new Map(saldoInicialCentavos);
  const pendientes: RendimientoDiarioPendiente[] = [];

  for (let dia = inicio; dia < hasta; dia = sumarDias(dia, 1)) {
    const deltas = deltasPorFecha.get(dia);
    if (deltas) {
      for (const [id, delta] of deltas) saldoCorriente.set(id, (saldoCorriente.get(id) ?? 0) + delta);
    }
    simulador.actualizarSaldosCentavos(saldoCorriente);
    const fechaAcreditacion = sumarDias(dia, 1);

    simulador.avanzar(dia, {
      capitalizar: (cuentaId) => {
        const ultima = ultimaAcreditada.get(cuentaId);
        if (!ultima) return false;
        return fechaAcreditacion > ultima && fechaAcreditacion <= sumarDias(ultima, 366);
      },
      registrarPago: (estado, pago, retenido) => {
        const netoCent = pago - retenido;
        if (pago <= BigInt(0) || netoCent <= BigInt(0)) return;
        pendientes.push({
          cuentaId: estado.cuenta.id,
          cuentaNombre: estado.cuenta.nombre,
          fecha: fechaAcreditacion,
          diaDevengado: dia,
          bruto: Number(pago) / 100,
          retencion: Number(retenido) / 100,
          neto: Number(netoCent) / 100,
          tasaPonderada: estado.tasa,
        });
      },
    });
  }

  return pendientes;
}
