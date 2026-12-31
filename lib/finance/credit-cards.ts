import { mesAnterior, mesSiguiente } from "@/lib/dates";
import { aNumero } from "@/lib/format";
import { centavos, naturalezaDe } from "./ledger";
import type { FilaFinanciera } from "./types";

export type NivelUtilizacion = "verde" | "amarillo" | "rojo";

export interface TarjetaCredito {
  id: string;
  user_id: string;
  name: string;
  bank?: string | null;
  credit_limit: number;
  closing_day: number;
  due_day: number;
  current_balance: number;
  color: string;
  last_four: string | null;
  archived: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface CicloFacturacion {
  /** Fecha de corte ISO ('YYYY-MM-DD') que identifica el ciclo. */
  id: string;
  inicio: string;
  fin: string;
  fechaLimite: string;
  esActual: boolean;
  totalCargos: number;
  totalPagos: number;
  movimientos: FilaFinanciera[];
}

export interface TarjetaCreditoResumen extends TarjetaCredito {
  /** Saldo total adeudado en la tarjeta (incluye compras del ciclo actual y MSI diferidos). */
  saldoActual: number;
  /** Saldo al corte pendiente ("pago para no generar intereses" del último ciclo cerrado). */
  saldoAlCorte: number;
  /** Compras netas del ciclo abierto actual (posteriores al último corte). */
  saldoCicloActual: number;
  /** Total de mensualidades MSI futuras posteriores al próximo corte. */
  msiFuturo: number;
  /** Crédito disponible restante (credit_limit - saldoActual). */
  limiteDisponible: number;
  /** Porcentaje de utilización sobre el límite (0–100+). */
  utilizacionPct: number;
  /** Semáforo de utilización: verde (<30%), amarillo (30%–70%), rojo (>70%). */
  nivelUtilizacion: NivelUtilizacion;
  ultimoCorte: string;
  proximoCorte: string;
  diasParaCorte: number;
  fechaLimitePago: string;
  diasParaPago: number;
  cortePagado: boolean;
  pagoVencido: boolean;
  /** Verdadero cuando hay saldo al corte pendiente y faltan <= 5 días (o está vencido). */
  alertaPagoProximo: boolean;
  cicloActual: CicloFacturacion;
  ciclosAnteriores: CicloFacturacion[];
  proximosMsi: FilaFinanciera[];
}

export interface ResumenTarjetasCredito {
  tarjetas: TarjetaCreditoResumen[];
  tarjetasArchivadas: TarjetaCredito[];
  deudaTotal: number;
  saldoAlCorteTotal: number;
  limiteTotal: number;
  disponibleTotal: number;
  alertasPago: TarjetaCreditoResumen[];
}

export interface CuotaMSI {
  installment_number: number;
  installments_total: number;
  monto: number;
  fecha: string;
}

const MS_DIA = 86_400_000;

export function diasEnMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/** Construye una fecha ISO YYYY-MM-DD ajustando el día al último día real del mes (ej. 31 en febrero -> 28/29). */
export function fechaEnMes(anio: number, mes: number, dia: number): string {
  const d = Math.max(1, Math.min(Math.trunc(dia), diasEnMes(anio, mes)));
  return `${anio}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function sumarDiasISO(fechaISO: string, dias: number): string {
  const d = new Date(`${fechaISO}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function sumarMesesISO(fechaISO: string, meses: number): string {
  const [anioStr, mesStr, diaStr] = fechaISO.split("-");
  const anioBase = Number(anioStr);
  const mesBase = Number(mesStr);
  const diaBase = Number(diaStr);
  const totalMeses = (anioBase * 12 + (mesBase - 1)) + meses;
  const anio = Math.floor(totalMeses / 12);
  const mes = ((totalMeses % 12) + 12) % 12 + 1;
  return fechaEnMes(anio, mes, diaBase);
}

export function diferenciaDiasISO(desdeISO: string, hastaISO: string): number {
  return Math.round((Date.parse(`${hastaISO}T12:00:00Z`) - Date.parse(`${desdeISO}T12:00:00Z`)) / MS_DIA);
}

/** Calcula la fecha límite de pago correspondiente a un cierre ocurrido en `corteISO`. */
export function fechaLimiteParaCorte(corteISO: string, closingDay: number, dueDay: number): string {
  const [anio, mes] = corteISO.split("-").map(Number);
  if (dueDay > closingDay) {
    return fechaEnMes(anio, mes, dueDay);
  }
  const sig = mesSiguiente(anio, mes);
  return fechaEnMes(sig.anio, sig.mes, dueDay);
}

/** Calcula el último corte cerrado, el próximo corte y las fechas límite asociadas respecto a `hoyISO`. */
export function calcularFechasCiclo(closingDay: number, dueDay: number, hoyISO: string) {
  const [anio, mes] = hoyISO.split("-").map(Number);
  const corteMes = fechaEnMes(anio, mes, closingDay);
  let ultimoCorte: string;
  let proximoCorte: string;
  if (hoyISO > corteMes) {
    ultimoCorte = corteMes;
    const sig = mesSiguiente(anio, mes);
    proximoCorte = fechaEnMes(sig.anio, sig.mes, closingDay);
  } else {
    proximoCorte = corteMes;
    const ant = mesAnterior(anio, mes);
    ultimoCorte = fechaEnMes(ant.anio, ant.mes, closingDay);
  }
  const [uAnio, uMes] = ultimoCorte.split("-").map(Number);
  const antUltimo = mesAnterior(uAnio, uMes);
  const corteAnteriorAlUltimo = fechaEnMes(antUltimo.anio, antUltimo.mes, closingDay);

  return {
    corteAnteriorAlUltimo,
    ultimoCorte,
    proximoCorte,
    fechaLimiteUltimoCorte: fechaLimiteParaCorte(ultimoCorte, closingDay, dueDay),
    fechaLimiteProximoCorte: fechaLimiteParaCorte(proximoCorte, closingDay, dueDay),
    diasParaCorte: diferenciaDiasISO(hoyISO, proximoCorte),
  };
}

/** Determina la fecha de corte del ciclo al que pertenece una fecha dada (`fecha <= corte`). */
export function corteDeFecha(fechaISO: string, closingDay: number): string {
  const [anio, mes] = fechaISO.split("-").map(Number);
  const corteMes = fechaEnMes(anio, mes, closingDay);
  if (fechaISO <= corteMes) return corteMes;
  const sig = mesSiguiente(anio, mes);
  return fechaEnMes(sig.anio, sig.mes, closingDay);
}

export function nivelUtilizacionDe(porcentaje: number): NivelUtilizacion {
  if (porcentaje > 70) return "rojo";
  if (porcentaje >= 30) return "amarillo";
  return "verde";
}

/**
 * Divide una compra en N mensualidades sin intereses en centavos exactos.
 * Los centavos residuales se asignan a la primera mensualidad para que la suma
 * de todas las cuotas coincida exactamente con el monto original.
 */
export function dividirEnMensualidades(montoTotal: number, meses: number, fechaInicioISO: string): CuotaMSI[] {
  const totalMeses = Math.trunc(meses);
  if (!Number.isInteger(totalMeses) || totalMeses < 2 || totalMeses > 60) {
    throw new Error("Los meses sin intereses deben estar entre 2 y 60.");
  }
  const totalCent = centavos(montoTotal);
  if (totalCent <= 0) throw new Error("El monto debe ser mayor a cero.");
  const base = Math.floor(totalCent / totalMeses);
  const residuo = totalCent - base * totalMeses;
  if (base <= 0) throw new Error("El monto es demasiado pequeño para dividirse en tantas mensualidades.");

  const cuotas: CuotaMSI[] = [];
  for (let i = 0; i < totalMeses; i++) {
    const cent = i === 0 ? base + residuo : base;
    cuotas.push({
      installment_number: i + 1,
      installments_total: totalMeses,
      monto: cent / 100,
      fecha: sumarMesesISO(fechaInicioISO, i),
    });
  }
  return cuotas;
}

export function resumirTarjetaCredito(
  card: TarjetaCredito,
  todasLasFilas: FilaFinanciera[],
  hoyISO: string,
): TarjetaCreditoResumen {
  const filas = todasLasFilas
    .filter(t => !t.eliminado_en && t.credit_card_id === card.id)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en) || a.id.localeCompare(b.id));

  const fechas = calcularFechasCiclo(card.closing_day, card.due_day, hoyISO);

  let saldoTotalCent = 0;
  let saldoAlCierreCent = 0;
  let pagosPostCorteCent = 0;
  let cicloActualCent = 0;
  let msiFuturoCent = 0;

  const porCiclo = new Map<string, { cargos: number; pagos: number; movimientos: FilaFinanciera[] }>();
  const asegurarCiclo = (corteId: string) => {
    let bucket = porCiclo.get(corteId);
    if (!bucket) {
      bucket = { cargos: 0, pagos: 0, movimientos: [] };
      porCiclo.set(corteId, bucket);
    }
    return bucket;
  };
  asegurarCiclo(fechas.proximoCorte);
  asegurarCiclo(fechas.ultimoCorte);

  const proximosMsi: FilaFinanciera[] = [];

  for (const t of filas) {
    const n = naturalezaDe(t);
    const montoCent = centavos(t.monto);
    const esPago = n === "credit_card_payment";
    const esReembolso = n === "reembolso";
    const delta = esPago || esReembolso ? -montoCent : montoCent;

    saldoTotalCent += delta;

    if (t.fecha <= fechas.ultimoCorte) {
      saldoAlCierreCent += delta;
    } else if (esPago) {
      pagosPostCorteCent += montoCent;
    } else if (t.fecha <= fechas.proximoCorte) {
      cicloActualCent += delta;
    } else {
      msiFuturoCent += delta;
      proximosMsi.push(t);
    }

    if (t.fecha <= fechas.proximoCorte) {
      const corteId = corteDeFecha(t.fecha, card.closing_day);
      const bucket = asegurarCiclo(corteId);
      bucket.movimientos.push(t);
      if (esPago) bucket.pagos += montoCent;
      else if (esReembolso) bucket.cargos -= montoCent;
      else bucket.cargos += montoCent;
    }
  }

  const saldoAlCorteCent = Math.min(
    Math.max(0, saldoTotalCent),
    Math.max(0, Math.max(0, saldoAlCierreCent) - pagosPostCorteCent),
  );
  const limiteCent = centavos(aNumero(card.credit_limit));
  const saldoActual = saldoTotalCent / 100;
  const saldoAlCorte = saldoAlCorteCent / 100;
  const saldoCicloActual = Math.max(0, cicloActualCent) / 100;
  const msiFuturo = Math.max(0, msiFuturoCent) / 100;
  const limiteDisponible = (limiteCent - saldoTotalCent) / 100;
  const utilizacionPct = limiteCent > 0 ? Math.round((Math.max(0, saldoTotalCent) / limiteCent) * 1000) / 10 : 0;
  const nivelUtilizacion = nivelUtilizacionDe(utilizacionPct);

  let fechaLimitePago: string;
  let diasParaPago: number;
  let cortePagado = false;
  let pagoVencido = false;
  let alertaPagoProximo = false;

  if (saldoAlCorteCent > 0) {
    fechaLimitePago = fechas.fechaLimiteUltimoCorte;
    diasParaPago = diferenciaDiasISO(hoyISO, fechaLimitePago);
    pagoVencido = diasParaPago < 0;
    alertaPagoProximo = diasParaPago <= 5;
  } else if (hoyISO <= fechas.fechaLimiteUltimoCorte) {
    fechaLimitePago = fechas.fechaLimiteUltimoCorte;
    diasParaPago = diferenciaDiasISO(hoyISO, fechaLimitePago);
    cortePagado = saldoAlCierreCent > 0;
  } else {
    fechaLimitePago = fechas.fechaLimiteProximoCorte;
    diasParaPago = diferenciaDiasISO(hoyISO, fechaLimitePago);
  }

  const construirCiclo = (corteId: string): CicloFacturacion => {
    const [anio, mes] = corteId.split("-").map(Number);
    const ant = mesAnterior(anio, mes);
    const cortePrevio = fechaEnMes(ant.anio, ant.mes, card.closing_day);
    const bucket = porCiclo.get(corteId) ?? { cargos: 0, pagos: 0, movimientos: [] };
    return {
      id: corteId,
      inicio: sumarDiasISO(cortePrevio, 1),
      fin: corteId,
      fechaLimite: fechaLimiteParaCorte(corteId, card.closing_day, card.due_day),
      esActual: corteId === fechas.proximoCorte,
      totalCargos: bucket.cargos / 100,
      totalPagos: bucket.pagos / 100,
      movimientos: bucket.movimientos,
    };
  };

  const cicloActual = construirCiclo(fechas.proximoCorte);
  const ciclosAnteriores = [...porCiclo.keys()]
    .filter(id => id < fechas.proximoCorte)
    .sort((a, b) => b.localeCompare(a))
    .map(construirCiclo);

  proximosMsi.sort((a, b) => a.fecha.localeCompare(b.fecha));

  return {
    ...card,
    credit_limit: limiteCent / 100,
    current_balance: saldoActual,
    saldoActual,
    saldoAlCorte,
    saldoCicloActual,
    msiFuturo,
    limiteDisponible,
    utilizacionPct,
    nivelUtilizacion,
    ultimoCorte: fechas.ultimoCorte,
    proximoCorte: fechas.proximoCorte,
    diasParaCorte: fechas.diasParaCorte,
    fechaLimitePago,
    diasParaPago,
    cortePagado,
    pagoVencido,
    alertaPagoProximo,
    cicloActual,
    ciclosAnteriores,
    proximosMsi,
  };
}

export function resumirTarjetasCredito(
  tarjetas: TarjetaCredito[],
  todasLasFilas: FilaFinanciera[],
  hoyISO: string,
): ResumenTarjetasCredito {
  const activas = tarjetas.filter(t => !t.archived);
  const archivadas = tarjetas.filter(t => t.archived);
  const resumenes = activas.map(t => resumirTarjetaCredito(t, todasLasFilas, hoyISO));
  const deudaCent = resumenes.reduce((s, t) => s + Math.max(0, centavos(t.saldoActual)), 0);
  const corteCent = resumenes.reduce((s, t) => s + centavos(t.saldoAlCorte), 0);
  const limiteCent = resumenes.reduce((s, t) => s + centavos(t.credit_limit), 0);
  const disponibleCent = resumenes.reduce((s, t) => s + Math.max(0, centavos(t.limiteDisponible)), 0);
  const alertasPago = resumenes
    .filter(t => t.alertaPagoProximo)
    .sort((a, b) => a.diasParaPago - b.diasParaPago);

  return {
    tarjetas: resumenes,
    tarjetasArchivadas: archivadas,
    deudaTotal: deudaCent / 100,
    saldoAlCorteTotal: corteCent / 100,
    limiteTotal: limiteCent / 100,
    disponibleTotal: disponibleCent / 100,
    alertasPago,
  };
}

export function normalizarTarjetaCredito(raw: TarjetaCredito): TarjetaCredito {
  return {
    ...raw,
    bank: raw.bank || null,
    credit_limit: aNumero(raw.credit_limit),
    current_balance: aNumero(raw.current_balance),
    closing_day: Math.trunc(Number(raw.closing_day)),
    due_day: Math.trunc(Number(raw.due_day)),
    color: raw.color || "#1F4B38",
    last_four: raw.last_four || null,
    archived: Boolean(raw.archived),
  };
}

export interface PasoGuiaTarjeta {
  id: string;
  estado: "urgente" | "pendiente" | "completado" | "futuro";
  etiqueta: string;
  fecha: string;
  monto?: number;
  titulo: string;
  detalle: string;
  puedePagar?: boolean;
}

export interface GuiaUsoTarjeta {
  pasos: PasoGuiaTarjeta[];
  mejorDiaCompra: string;
  fechaPagoMejorDia: string;
  diasFinanciamientoGratis: number;
  limiteSaludable30: number;
  usoSaludable: boolean;
}

/**
 * Construye una guía paso a paso personalizada con fechas y montos reales
 * para ayudar a usar la tarjeta de crédito sin pagar intereses.
 */
export function construirGuiaTarjeta(card: TarjetaCreditoResumen, hoyISO: string): GuiaUsoTarjeta {
  const fechas = calcularFechasCiclo(card.closing_day, card.due_day, hoyISO);
  const [pAnio, pMes] = fechas.proximoCorte.split("-").map(Number);
  const sigAlProximo = mesSiguiente(pAnio, pMes);
  const corteSubsiguiente = fechaEnMes(sigAlProximo.anio, sigAlProximo.mes, card.closing_day);
  const mejorDiaCompra = sumarDiasISO(fechas.proximoCorte, 1);
  const fechaPagoMejorDia = fechaLimiteParaCorte(corteSubsiguiente, card.closing_day, card.due_day);
  const diasFinanciamientoGratis = Math.max(1, diferenciaDiasISO(mejorDiaCompra, fechaPagoMejorDia));
  const limiteSaludable30 = Math.round(card.credit_limit * 0.3 * 100) / 100;

  const pasos: PasoGuiaTarjeta[] = [];

  // Paso 1: Pago del último corte cerrado
  if (card.saldoAlCorte > 0) {
    pasos.push({
      id: "pago-corte",
      estado: card.pagoVencido || card.diasParaPago <= 5 ? "urgente" : "pendiente",
      etiqueta: card.pagoVencido ? "Acción inmediata" : "Paso 1 · Pago actual",
      fecha: fechas.fechaLimiteUltimoCorte,
      monto: card.saldoAlCorte,
      titulo: card.pagoVencido ? "Paga tu corte vencido cuanto antes" : "Paga tu corte para no generar intereses",
      detalle:
        "Este es el monto exacto del ciclo anterior. Pagando esta cantidad antes de la fecha límite, el banco te cobra $0 de intereses.",
      puedePagar: true,
    });
  } else if (card.cortePagado) {
    pasos.push({
      id: "corte-cubierto",
      estado: "completado",
      etiqueta: "Paso 1 · Al día",
      fecha: fechas.ultimoCorte,
      monto: 0,
      titulo: "Tu último corte ya está pagado",
      detalle: "¡Excelente! No debes nada del corte anterior y no generarás intereses en esta fecha límite.",
    });
  } else {
    pasos.push({
      id: "sin-adeudo-anterior",
      estado: "completado",
      etiqueta: "Paso 1 · Sin adeudo previo",
      fecha: fechas.ultimoCorte,
      monto: 0,
      titulo: "No tienes saldo pendiente del corte anterior",
      detalle: "Tu ciclo pasado cerró en $0. Lo que compres ahora se cobrará hasta el siguiente corte.",
    });
  }

  // Paso 2: Próximo cierre de estado de cuenta
  pasos.push({
    id: "proximo-corte",
    estado: "futuro",
    etiqueta: "Paso 2 · Próximo corte",
    fecha: fechas.proximoCorte,
    monto: card.saldoCicloActual,
    titulo: "Se cierra tu estado de cuenta de este ciclo",
    detalle:
      card.saldoCicloActual > 0
        ? "Llevas este monto acumulado en el ciclo abierto. Todo lo que compres hasta este día se sumará a tu próximo pago."
        : "Todo lo que compres desde hoy hasta esta fecha se agrupará en tu próximo estado de cuenta.",
  });

  // Paso 3: Siguiente fecha límite de pago (la del ciclo actualmente abierto)
  const estimadoProximoPago = Math.round(card.saldoCicloActual * 100) / 100;
  pasos.push({
    id: "siguiente-pago",
    estado: "futuro",
    etiqueta: "Paso 3 · Siguiente pago",
    fecha: fechas.fechaLimiteProximoCorte,
    monto: estimadoProximoPago,
    titulo:
      estimadoProximoPago > 0
        ? "Después paga lo de este ciclo sin intereses"
        : "Fecha límite para pagar lo que compres en este ciclo",
    detalle:
      "Tendrás varios días de gracia después del corte para liquidar este ciclo. Si tienes compras a MSI, solo entra la mensualidad correspondiente.",
  });

  return {
    pasos,
    mejorDiaCompra,
    fechaPagoMejorDia,
    diasFinanciamientoGratis,
    limiteSaludable30,
    usoSaludable: card.utilizacionPct < 30,
  };
}
