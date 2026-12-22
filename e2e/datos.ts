/** Datos deterministas para el entorno local de pruebas. Nunca se cargan en producción. */
import type { PGlite } from "@electric-sql/pglite";
import type { UsuarioPrueba } from "./supabase-local";

export const USUARIO: UsuarioPrueba = { id: "11111111-1111-4111-8111-111111111111", email: "demo@local.test", password: "solo-local-1234" };
export const USUARIO_VACIO: UsuarioPrueba = { id: "22222222-2222-4222-8222-222222222222", email: "vacio@local.test", password: "solo-local-1234" };

/** Mismos datos que `USUARIO`, para consultar en paralelo sin ver los cambios de las otras pruebas. */
export const USUARIO_CONSULTA: UsuarioPrueba = { id: "33333333-3333-4333-8333-333333333333", email: "consulta@local.test", password: "solo-local-1234" };

/** Mismos datos, para cambiar cuentas, metas y límites sin afectar a los totales de las otras pruebas. */
export const USUARIO_PLAN: UsuarioPrueba = { id: "44444444-4444-4444-8444-444444444444", email: "plan@local.test", password: "solo-local-1234" };

const CAT_BASE = {
  comida: "c0000000-0000-4000-8000-000000000001",
  transporte: "c0000000-0000-4000-8000-000000000002",
  renta: "c0000000-0000-4000-8000-000000000003",
  servicios: "c0000000-0000-4000-8000-000000000004",
  pareja: "c0000000-0000-4000-8000-000000000005",
  nomina: "c0000000-0000-4000-8000-000000000006",
  proyectos: "c0000000-0000-4000-8000-000000000007",
  archivada: "c0000000-0000-4000-8000-000000000008",
} as const;

const dos = (n: number) => String(n).padStart(2, "0");
export const iso = (anio: number, mes: number, dia: number) => `${anio}-${dos(mes)}-${dos(dia)}`;
export const ultimoDia = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 0)).getUTCDate();

export function desplazarMes(anio: number, mes: number, delta: number) {
  const f = new Date(Date.UTC(anio, mes - 1 + delta, 1));
  return { anio: f.getUTCFullYear(), mes: f.getUTCMonth() + 1 };
}

/** Historial de seis meses: nómina quincenal, renta, servicios, comida, transporte y ahorro mensual. */
export async function sembrar(db: PGlite, hoy: { anio: number; mes: number; dia: number }, usuario: UsuarioPrueba): Promise<void> {
  const u = usuario.id;
  // Los identificadores son únicos en toda la tabla: cada usuario recibe los suyos.
  const CAT = Object.fromEntries(Object.entries(CAT_BASE).map(([k, id]) => [k, u.slice(0, 8) + id.slice(8)])) as Record<keyof typeof CAT_BASE, string>;
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [u]);
  await db.exec("set role authenticated");
  await db.query("select asegurar_cuentas_financieras()");
  const cats: [string, string, string, string | null, string][] = [
    [CAT.comida, "Comida", "egreso", "variable", "egreso"],
    [CAT.transporte, "Transporte", "egreso", "variable", "egreso"],
    [CAT.renta, "Renta", "egreso", "fijo", "egreso"],
    [CAT.servicios, "Servicios y suscripciones", "egreso", "fijo", "egreso"],
    [CAT.pareja, "Salidas en pareja", "egreso", "variable", "egreso"],
    [CAT.nomina, "Nómina", "ingreso", null, "ingreso"],
    [CAT.proyectos, "Proyectos", "ingreso", null, "ingreso"],
    [CAT.archivada, "Categoría archivada", "egreso", "variable", "egreso"],
  ];
  for (const [id, nombre, tipo, grupo, naturaleza] of cats) {
    await db.query("insert into categorias(id, user_id, nombre, tipo, grupo, naturaleza) values ($1,$2,$3,$4,$5,$6)", [id, u, nombre, tipo, grupo, naturaleza]);
  }
  const cuentas = Object.fromEntries((await db.query<{ codigo: string; id: string }>("select codigo, id from cuentas_financieras")).rows.map(c => [c.codigo, c.id]));

  const mover = async (fecha: string, categoria: string, naturaleza: string, monto: number, descripcion: string, cuenta = "principal", etiquetas: string[] = []) =>
    db.query("insert into transacciones(user_id, categoria_id, naturaleza, monto, descripcion, fecha, cuenta_id, metodo_pago, etiquetas) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [u, categoria, naturaleza, monto, descripcion, fecha, cuentas[cuenta], cuenta === "efectivo" ? "efectivo" : "tarjeta", etiquetas]);

  for (let atras = 5; atras >= 0; atras -= 1) {
    const { anio, mes } = desplazarMes(hoy.anio, hoy.mes, -atras);
    const tope = atras === 0 ? hoy.dia : ultimoDia(anio, mes);
    const siCabe = async (dia: number, fn: (fecha: string) => Promise<unknown>) => { if (dia <= tope) await fn(iso(anio, mes, dia)); };
    await siCabe(1, f => mover(f, CAT.renta, "egreso", 6500, "Renta"));
    await siCabe(1, f => mover(f, CAT.nomina, "ingreso", 9000, "Quincena"));
    await siCabe(15, f => mover(f, CAT.nomina, "ingreso", 9000, "Quincena"));
    await siCabe(10, f => mover(f, CAT.servicios, "egreso", 599.9, "Internet"));
    if (atras % 2 === 0) await siCabe(8, f => mover(f, CAT.proyectos, "ingreso", 3200.5, "Diseño web"));
    for (let dia = 2; dia <= tope; dia += 3) await mover(iso(anio, mes, dia), CAT.comida, "egreso", 145.35 + ((dia * 7 + atras * 13) % 90), "Despensa");
    for (let dia = 4; dia <= tope; dia += 6) await mover(iso(anio, mes, dia), CAT.transporte, "egreso", 62.5 + (dia % 5) * 10, "Gasolina", dia % 4 === 0 ? "efectivo" : "principal");
    for (let dia = 6; dia <= tope; dia += 11) await mover(iso(anio, mes, dia), CAT.pareja, "egreso", 480 + dia * 3, "Cena", "principal", ["Pareja"]);
    await siCabe(5, f => db.query("insert into transferencias(user_id, monto, origen, destino, cuenta_origen_id, cuenta_destino_id, fecha, descripcion) values ($1,1500,'tarjeta','tarjeta',$2,$3,$4,'Ahorro mensual')", [u, cuentas.principal, cuentas.ahorro, f]));
    await siCabe(3, f => db.query("insert into transferencias(user_id, monto, origen, destino, cuenta_origen_id, cuenta_destino_id, fecha, descripcion) values ($1,800,'tarjeta','efectivo',$2,$3,$4,'Retiro de cajero')", [u, cuentas.principal, cuentas.efectivo, f]));
  }

  const fin = ultimoDia(hoy.anio, hoy.mes);
  const recurrentes: [string, number, number, string][] = [
    ["Renta", 6500, 1, CAT.renta],
    ["Gimnasio", 450, Math.min(fin, hoy.dia + 2), CAT.servicios],
    ["Plataforma de video", 219, Math.min(fin, hoy.dia + 6), CAT.servicios],
  ];
  for (const [nombre, monto, dia, categoria] of recurrentes) {
    await db.query("insert into gastos_recurrentes(user_id, nombre, monto, dia_cobro, categoria_id, metodo_pago) values ($1,$2,$3,$4,$5,'tarjeta')", [u, nombre, monto, dia, categoria]);
  }
  for (const [categoria, limite] of [[CAT.comida, 2000], [CAT.transporte, 300], [CAT.pareja, 1500]] as const) {
    await db.query("insert into presupuestos(user_id, categoria_id, mes, monto_limite) values ($1,$2,$3,$4)", [u, categoria, iso(hoy.anio, hoy.mes, 1), limite]);
  }
  await db.query("insert into metas_ahorro(user_id, nombre, monto_objetivo) values ($1,'Fondo de emergencia',20000)", [u]);
  await db.query("update categorias set archivada = true where id = $1", [CAT.archivada]);
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', '', false)");
}
