import { fechaDeCobro } from "@/lib/finance/upcoming";

export function diaCobroEnMes(anio: number, mes: number, diaCobro: number): number {
  return Number(fechaDeCobro(anio, mes, diaCobro).slice(8));
}

export function fechaCobroEnMesVisto(
  anio: number,
  mes: number,
  diaCobro: number,
  esMesEnCurso: boolean,
  fechaHoy: string,
): string {
  return esMesEnCurso ? fechaHoy : fechaDeCobro(anio, mes, diaCobro);
}
