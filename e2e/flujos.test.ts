/**
 * Flujos completos en un navegador real contra la compilación de producción.
 *
 *   npm run test:e2e
 *
 * Los totales esperados se calculan con SQL directo sobre la base, sin pasar
 * por el código de la app: así una fórmula equivocada no puede aprobarse sola.
 */
import assert from "node:assert/strict";
import { execFile, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import type { Browser, Locator, Page } from "playwright-core";
import { hoyEnMexico, hoyISOEnMexico } from "../lib/dates";
import { desplazarMes, iso, ultimoDia, USUARIO, USUARIO_CONSULTA, USUARIO_PLAN, USUARIO_VACIO } from "./datos";
import { supabaseConDatos, variables } from "./entorno";
import { abrirNavegador, entrar, iniciarApp, URL_APP } from "./navegador";
import type { SupabaseLocal, UsuarioPrueba } from "./supabase-local";

let local: SupabaseLocal;
let app: ChildProcess;
let navegador: Browser;
const hoy = hoyEnMexico();
const capturas = process.env.E2E_CAPTURAS;

before(async () => {
  if (capturas) mkdirSync(capturas, { recursive: true });
  local = await supabaseConDatos();
  [app, navegador] = await Promise.all([iniciarApp("start"), abrirNavegador()]);
});
after(async () => {
  await navegador?.close();
  app?.kill();
  await local?.cerrar();
});

const aNumero = (texto: string) => Number(texto.replace("−", "-").replace(/[^\d.-]/g, ""));
const centavos = (n: number) => Math.round(n * 100) / 100;
const foto = async (p: Page, nombre: string) => { if (capturas) await p.screenshot({ path: `${capturas}/${nombre}.png`, fullPage: true }); };

/** Reintenta hasta que la pantalla llegue al valor: los datos se recargan después de guardar. */
async function hasta<T>(leer: () => Promise<T>, esperado: T, que: string): Promise<void> {
  let ultimo: T | undefined;
  for (let i = 0; i < 80; i += 1) {
    ultimo = await leer();
    if (JSON.stringify(ultimo) === JSON.stringify(esperado)) return;
    await new Promise(r => setTimeout(r, 100));
  }
  assert.deepEqual(ultimo, esperado, que);
}

async function totalesSQL(usuario: UsuarioPrueba, anio = hoy.anio, mes = hoy.mes) {
  const { rows } = await local.db.query<{ ingresos: string; gastos: string }>(
    `select coalesce(sum(monto) filter (where naturaleza in ('ingreso','apoyo','rendimiento')), 0) as ingresos,
            coalesce(sum(case naturaleza when 'egreso' then monto when 'reembolso' then -monto else 0 end), 0) as gastos
       from transacciones where user_id = $1 and eliminado_en is null and fecha between $2 and $3`,
    [usuario.id, iso(anio, mes, 1), iso(anio, mes, ultimoDia(anio, mes))],
  );
  return { ingresos: Number(rows[0].ingresos), gastos: Number(rows[0].gastos) };
}
const cuantos = async (descripcion: string) => (await local.db.query<{ n: number }>("select count(*)::int as n from transacciones where descripcion = $1 and eliminado_en is null", [descripcion])).rows[0].n;

const totalesPantalla = async (p: Page) => {
  const [ingresos, gastos] = await p.locator(".money-month-totals dd").allInnerTexts();
  return { ingresos: aNumero(ingresos), gastos: aNumero(gastos) };
};
const disponible = async (p: Page) => aNumero(await p.locator(".money-amount").innerText());
const dialogo = (p: Page) => p.locator('[role="dialog"]');
const aviso = (p: Page) => p.locator(".toast-text");
/** Una fila de la lista del mes; los atajos de "Registra en 1 toque" también llevan nombre e importe. */
const fila = (p: Page, texto: string): Locator => p.locator("#movimientos button", { hasText: texto });

async function abrirFormulario(p: Page) {
  await p.keyboard.press("n");
  await dialogo(p).waitFor();
}
async function llenar(p: Page, d: { monto: string; categoria?: string; concepto?: string; fecha?: string }) {
  if (d.concepto !== undefined) await p.getByLabel(/En qué fue/).fill(d.concepto);
  await p.getByLabel(/Monto MXN/).fill(d.monto);
  if (d.categoria) await p.locator("#movimiento-categoria-v2").selectOption({ label: await opcion(p, d.categoria) });
  if (d.fecha) await dialogo(p).locator('input[type="date"]').fill(d.fecha);
}
async function opcion(p: Page, nombre: string) {
  const etiquetas = await p.locator("#movimiento-categoria-v2 option").allInnerTexts();
  const etiqueta = etiquetas.find(t => t.trim().startsWith(nombre));
  assert.ok(etiqueta, `No aparece la categoría ${nombre}: ${etiquetas.join(" | ")}`);
  return etiqueta;
}
function vigilarErrores(p: Page) {
  const errores: string[] = [];
  // El doble local no implementa Realtime; en producción ese canal sí existe.
  p.on("console", m => { if (m.type() === "error" && !/WebSocket|realtime/i.test(m.text())) errores.push(m.text()); });
  p.on("pageerror", e => errores.push(`pageerror: ${e.message}`));
  return errores;
}

describe("flujos en paralelo", { concurrency: true }, () => {
  test("registrar, modificar y eliminar movimientos", async t => {
    const p = await entrar(navegador);
    const errores = vigilarErrores(p);
    const inicial = await totalesSQL(USUARIO);
    const saldoInicial = await disponible(p);

    await t.test("los totales de inicio coinciden con la base", async () => {
      assert.deepEqual(await totalesPantalla(p), inicial);
    });

    await t.test("las validaciones explican el problema y no guardan nada", async () => {
      await abrirFormulario(p);
      await llenar(p, { monto: "0", categoria: "Comida", concepto: "Prueba inválida" });
      for (const [monto, mensaje] of [["0", /mayor a 0/], ["abc", /solo con números/], ["-5", /mayor a 0/], ["12.345", /solo con números/], ["99999999999999999", /máximo/]] as const) {
        await p.getByLabel(/Monto MXN/).fill(monto);
        await p.getByRole("button", { name: "Guardar gasto" }).click();
        await dialogo(p).getByRole("alert").filter({ hasText: mensaje }).waitFor();
      }
      assert.equal(await cuantos("Prueba inválida"), 0);
      await p.keyboard.press("Escape");
      await dialogo(p).waitFor({ state: "detached" });
    });

    await t.test("un gasto con separador de miles se guarda una sola vez y mueve los totales exactos", async () => {
      await abrirFormulario(p);
      await llenar(p, { monto: "1,234.56", categoria: "Comida", concepto: "Compra E2E" });
      await p.getByRole("button", { name: "Guardar gasto" }).dblclick();
      await aviso(p).filter({ hasText: "Gasto de $1,234.56 registrado." }).waitFor();
      await hasta(() => totalesPantalla(p), { ingresos: inicial.ingresos, gastos: centavos(inicial.gastos + 1234.56) }, "gasto en totales");
      assert.equal(await disponible(p), centavos(saldoInicial - 1234.56));
      assert.equal(await cuantos("Compra E2E"), 1);
    });

    await t.test("un ingreso suma y todo persiste tras recargar", async () => {
      await abrirFormulario(p);
      await p.getByRole("button", { name: "Ingreso", exact: true }).click();
      await llenar(p, { monto: "0.10", categoria: "Proyectos", concepto: "Ingreso E2E" });
      await p.getByRole("button", { name: "Guardar ingreso" }).click();
      const esperado = { ingresos: centavos(inicial.ingresos + 0.1), gastos: centavos(inicial.gastos + 1234.56) };
      await hasta(() => totalesPantalla(p), esperado, "ingreso en totales");
      await p.reload();
      await p.locator(".money-month-totals").waitFor();
      assert.deepEqual(await totalesPantalla(p), esperado);
      assert.deepEqual(await totalesSQL(USUARIO), esperado);
    });

    await t.test("cancelar una edición no cambia nada; guardarla recalcula", async () => {
      await fila(p, "Compra E2E").click();
      await p.getByLabel(/Monto MXN/).fill("999");
      await p.keyboard.press("Escape");
      await dialogo(p).waitFor({ state: "detached" });
      assert.equal((await totalesSQL(USUARIO)).gastos, centavos(inicial.gastos + 1234.56));
      await fila(p, "Compra E2E").click();
      await p.getByLabel(/Monto MXN/).fill("1000.01");
      await p.getByRole("button", { name: "Guardar cambios" }).click();
      await hasta(async () => (await totalesPantalla(p)).gastos, centavos(inicial.gastos + 1000.01), "edición en totales");
      assert.equal(await cuantos("Compra E2E"), 1);
    });

    await t.test("eliminar pide confirmación, se puede deshacer y los totales vuelven", async () => {
      await fila(p, "Compra E2E").click();
      await p.getByRole("button", { name: "Quitar movimiento" }).click();
      await p.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();
      assert.equal(await cuantos("Compra E2E"), 1);
      await p.getByRole("button", { name: "Quitar movimiento" }).click();
      await p.getByRole("button", { name: "Sí, quitar" }).click();
      await hasta(async () => (await totalesPantalla(p)).gastos, inicial.gastos, "sin el gasto");
      await p.getByRole("button", { name: "Deshacer" }).click();
      await hasta(async () => (await totalesPantalla(p)).gastos, centavos(inicial.gastos + 1000.01), "gasto restaurado");
      await fila(p, "Compra E2E").click();
      await p.getByRole("button", { name: "Quitar movimiento" }).click();
      await p.getByRole("button", { name: "Sí, quitar" }).click();
      await hasta(async () => (await totalesPantalla(p)).gastos, inicial.gastos, "gasto eliminado");
      assert.equal(await cuantos("Compra E2E"), 0);
    });

    await t.test("un gasto de otro mes no altera los totales del actual y se puede consultar en el suyo", async () => {
      const previo = desplazarMes(hoy.anio, hoy.mes, -1);
      const antes = await totalesSQL(USUARIO, previo.anio, previo.mes);
      const actual = await totalesSQL(USUARIO);
      await abrirFormulario(p);
      await llenar(p, { monto: "77.77", categoria: "Comida", concepto: "Gasto atrasado", fecha: iso(previo.anio, previo.mes, 15) });
      await p.getByRole("button", { name: "Guardar gasto" }).click();
      await aviso(p).filter({ hasText: /registrado en / }).waitFor();
      assert.deepEqual(await totalesPantalla(p), actual);
      await p.getByRole("button", { name: "Mes anterior" }).click();
      await hasta(() => totalesPantalla(p), { ingresos: antes.ingresos, gastos: centavos(antes.gastos + 77.77) }, "mes anterior");
      await p.getByRole("button", { name: "Volver al mes actual" }).click();
      await hasta(() => totalesPantalla(p), actual, "regreso al mes actual");
    });

    await t.test("registrar un pago fijo lo quita de los próximos y deshacer lo devuelve", async () => {
      const antes = await totalesSQL(USUARIO);
      const { rows } = await local.db.query<{ monto: string }>("select monto from gastos_recurrentes where user_id = $1 and nombre = 'Gimnasio'", [USUARIO.id]);
      const monto = Number(rows[0].monto);
      await p.locator(".home-card").getByRole("button", { name: /pagos fijos|Ver \d+ más/ }).click();
      await p.getByRole("button", { name: "Registrar Gimnasio como pagado con tarjeta" }).click();
      await aviso(p).filter({ hasText: /Gimnasio.*registrado/ }).waitFor();
      await hasta(async () => (await totalesSQL(USUARIO)).gastos, centavos(antes.gastos + monto), "pago registrado");
      await p.getByRole("button", { name: "Deshacer" }).click();
      await aviso(p).filter({ hasText: "volvió a quedar pendiente" }).waitFor();
      await p.getByRole("button", { name: "Registrar Gimnasio como pagado con tarjeta" }).waitFor();
      assert.deepEqual(await totalesSQL(USUARIO), antes);
    });

    assert.deepEqual(errores, [], "errores en consola");
    await p.context().close();
  });

  test("consultar: búsqueda, filtros, periodos y análisis", async t => {
    const p = await entrar(navegador, {}, USUARIO_CONSULTA);
    const errores = vigilarErrores(p);
    const actual = await totalesSQL(USUARIO_CONSULTA);
    await foto(p, "inicio");

    await t.test("buscar sin acentos, filtrar y limpiar", async () => {
      const buscador = p.getByLabel("Buscar movimientos del mes");
      await buscador.fill("nomina");
      await fila(p, "Quincena").first().waitFor();
      assert.equal(await fila(p, "Despensa").count(), 0);
      await buscador.fill("zzz");
      await p.getByText("Ningún movimiento del mes coincide").waitFor();
      await p.getByRole("button", { name: "Quitar filtros" }).last().click();
      await fila(p, "Despensa").first().waitFor();
      await p.getByRole("button", { name: "Ingresos", exact: true }).click();
      await hasta(() => fila(p, "Despensa").count(), 0, "filtro de ingresos");
    });

    await t.test("el filtro se conserva al cambiar de mes y los totales de cada mes coinciden con la base", async () => {
      for (const atras of [1, 2]) {
        const { anio, mes } = desplazarMes(hoy.anio, hoy.mes, -atras);
        await p.getByRole("button", { name: "Mes anterior" }).click();
        await hasta(() => totalesPantalla(p), await totalesSQL(USUARIO_CONSULTA, anio, mes), `totales de ${mes}/${anio}`);
      }
      assert.equal(await p.getByRole("button", { name: "Ingresos", exact: true }).getAttribute("aria-pressed"), "true");
      await p.getByRole("button", { name: "Quitar filtros" }).first().click();
      await p.getByRole("button", { name: "Volver al mes actual" }).click();
      await hasta(() => totalesPantalla(p), actual, "mes actual");
    });

    await t.test("un mes futuro vacío muestra ceros y no errores", async () => {
      await p.getByRole("button", { name: "Mes siguiente" }).click();
      await hasta(() => totalesPantalla(p), { ingresos: 0, gastos: 0 }, "mes vacío");
      await p.getByText("Todavía no hay movimientos registrados en este mes.").waitFor();
      assert.doesNotMatch(await p.locator("#contenido").innerText(), /NaN|Infinity|undefined|null/);
      await p.getByRole("button", { name: "Volver al mes actual" }).click();
      await hasta(() => totalesPantalla(p), actual, "mes actual");
    });

    await t.test("las categorías del inicio suman las compras y llevan a su detalle", async () => {
      const { rows } = await local.db.query<{ nombre: string; total: string }>(
        `select c.nombre, sum(t.monto) as total from transacciones t join categorias c on c.id = t.categoria_id
          where t.user_id = $1 and t.naturaleza = 'egreso' and t.eliminado_en is null and t.fecha >= $2 group by 1 order by 2 desc limit 4`,
        [USUARIO_CONSULTA.id, iso(hoy.anio, hoy.mes, 1)]);
      const pantalla = await p.locator(".home-list--bars li").evaluateAll(lis => lis.map(li => [li.querySelector(".home-list-title")!.textContent, li.querySelector("strong")!.textContent]));
      assert.deepEqual(pantalla.map(([n, m]) => [n, aNumero(m!)]), rows.map(r => [r.nombre, Number(r.total)]));
      await p.locator(".home-list--bars button").first().click();
      await dialogo(p).waitFor();
      await p.keyboard.press("Escape");
      await dialogo(p).waitFor({ state: "detached" });
    });

    await t.test("el análisis usa las mismas cifras que el inicio", async () => {
      await p.getByRole("button", { name: /Plan y análisis/ }).click();
      const grafica = p.getByRole("img", { name: /Ingresos y gastos por mes/ });
      await grafica.waitFor();
      const ultimo = (await grafica.getAttribute("aria-label"))!.split("; ").at(-1)!;
      const [, ingresos, gastos] = /ingresos (\$[\d,.]+\d) y gastos (\$[\d,.]+\d)/.exec(ultimo)!;
      assert.deepEqual({ ingresos: aNumero(ingresos), gastos: aNumero(gastos) }, actual);
      await hasta(() => grafica.locator(".recharts-bar-rectangle path").count().then(n => n > 0), true, "barras dibujadas");
      await p.waitForTimeout(500);
      await foto(p, "plan");
      await p.getByRole("tab", { name: "Presupuestos" }).click();
      await foto(p, "presupuestos");
      await p.getByRole("tab", { name: /Pagos/ }).click();
      await foto(p, "pagos");
      await p.getByRole("button", { name: "Cuentas", exact: true }).click();
      await p.getByText("Ahorro").first().waitFor();
      await foto(p, "cuentas");
    });

    assert.deepEqual(errores, [], "errores en consola");
    await p.context().close();
  });

  test("presupuestos, metas, cuentas e historial", async t => {
    const u = USUARIO_PLAN.id;
    const mesActual = iso(hoy.anio, hoy.mes, 1);
    const previo = desplazarMes(hoy.anio, hoy.mes, -1);
    // Deja la cuenta como amanece el día 1: con límites del mes pasado y ninguno de este.
    await local.db.query("update presupuestos set mes = $2 where user_id = $1", [u, iso(previo.anio, previo.mes, 1)]);
    await local.db.query("delete from meses_presupuestados where user_id = $1", [u]);
    const p = await entrar(navegador, {}, USUARIO_PLAN);
    const errores = vigilarErrores(p);
    const guardar = () => dialogo(p).locator('button[type="submit"]').click();
    const limite = async (nombre: string) => (await local.db.query<{ n: string }>("select p.monto_limite as n from presupuestos p join categorias c on c.id = p.categoria_id where p.user_id = $1 and p.mes = $2 and c.nombre = $3", [u, mesActual, nombre])).rows.map(r => Number(r.n));

    await t.test("el mes nuevo hereda los límites desde la primera carga", async () => {
      await p.getByRole("button", { name: /Plan y análisis/ }).click();
      await p.getByRole("tab", { name: "Presupuestos" }).click();
      await p.getByText("En 3 categorías con límite").waitFor();
      assert.deepEqual(await limite("Comida"), [2000]);
    });

    await t.test("un límite inválido se explica y uno válido se guarda exacto", async () => {
      await p.getByRole("button", { name: "Ajustar Límites" }).click();
      const campo = p.getByLabel("Límite mensual de Comida");
      await campo.fill("dos mil");
      await p.getByRole("button", { name: "Guardar Cambios" }).click();
      await dialogo(p).getByRole("alert").waitFor();
      assert.deepEqual(await limite("Comida"), [2000]);
      await campo.fill("2,500.50");
      await p.getByRole("button", { name: "Guardar Cambios" }).click();
      await hasta(() => limite("Comida"), [2500.5], "límite guardado");
      await dialogo(p).waitFor({ state: "detached" });
    });

    await t.test("una meta se guarda con su importe y su fecha", async () => {
      await p.getByRole("button", { name: "Cuentas", exact: true }).click();
      await p.getByRole("button", { name: "Editar meta" }).click();
      await p.locator("#meta-monto").fill("30,000.75");
      await p.locator("#meta-fecha").fill(iso(hoy.anio + 1, 6, 30));
      await guardar();
      await p.getByText("$30,000.75").first().waitFor();
      const { rows } = await local.db.query<{ m: string; f: string }>("select monto_objetivo as m, to_char(fecha_limite, 'YYYY-MM-DD') as f from metas_ahorro where user_id = $1", [u]);
      assert.deepEqual(rows.map(r => [Number(r.m), r.f]), [[30000.75, iso(hoy.anio + 1, 6, 30)]]);
    });

    const tarjeta = (codigo: string) => local.db.query<{ nombre: string }>("select nombre from cuentas_financieras where user_id = $1 and codigo = $2", [u, codigo])
      .then(r => p.locator("article.finance-card", { hasText: r.rows[0].nombre }));

    await t.test("las tasas de una cuenta conservan sus decimales", async () => {
      await (await tarjeta("ahorro")).getByRole("button", { name: "Editar" }).click();
      const remunerada = dialogo(p).getByLabel("Genera rendimientos", { exact: true });
      if (!await remunerada.isChecked()) await remunerada.check();
      await dialogo(p).getByLabel("Tasa anual %").fill("siete");
      await dialogo(p).getByLabel("Retención anual %").fill("0.9");
      await dialogo(p).getByLabel("Genera rendimientos desde").fill(hoyISOEnMexico());
      await guardar();
      await dialogo(p).getByRole("alert").filter({ hasText: /tasas/ }).waitFor();
      await dialogo(p).getByLabel("Tasa anual %").fill("7.525");
      await guardar();
      await dialogo(p).waitFor({ state: "detached" });
      const { rows } = await local.db.query<{ t: string; r: string }>("select tasa_anual as t, retencion_anual as r from cuentas_financieras where user_id = $1 and codigo = 'ahorro'", [u]);
      assert.deepEqual(rows.map(r => [Number(r.t), Number(r.r)]), [[7.525, 0.9]]);
    });

    await t.test("conciliar deja la cuenta en el saldo indicado sin tocar ingresos ni gastos", async () => {
      const antes = await totalesSQL(USUARIO_PLAN);
      const efectivo = await tarjeta("efectivo");
      await efectivo.getByRole("button", { name: "Conciliar saldo" }).click();
      await dialogo(p).getByLabel("Saldo que realmente tienes").fill("1,234.05");
      await dialogo(p).getByLabel("Motivo de la diferencia").fill("Conteo de cartera");
      await guardar();
      await hasta(() => efectivo.locator(".money-value").first().innerText(), "$1,234.05", "saldo conciliado");
      assert.deepEqual(await totalesSQL(USUARIO_PLAN), antes);
    });

    await t.test("el historial filtra por fechas y cuenta lo mismo que la base", async () => {
      const [desde, fin] = [iso(previo.anio, previo.mes, 3), iso(previo.anio, previo.mes, 17)];
      const { rows } = await local.db.query<{ n: number }>(`select (select count(*) from transacciones where user_id = $1 and eliminado_en is null and fecha between $2 and $3)::int
        + (select count(*) from transferencias where user_id = $1 and eliminado_en is null and fecha between $2 and $3)::int as n`, [u, desde, fin]);
      assert.ok(rows[0].n > 5);
      await p.getByRole("button", { name: "Inicio", exact: true }).click();
      await p.getByRole("button", { name: "Todo el historial", exact: true }).click();
      await dialogo(p).getByRole("button", { name: /Filtros/ }).click();
      await p.getByLabel("Fecha inicial").fill(desde);
      await p.getByLabel("Fecha final").fill(fin);
      await dialogo(p).getByText(`de ${rows[0].n} movimientos`).waitFor();
      await p.getByLabel("Fecha inicial").fill(iso(previo.anio, previo.mes, 25));
      await dialogo(p).getByText("La fecha inicial debe ser anterior a la final.").waitFor();
    });

    assert.deepEqual(errores, [], "errores en consola");
    await p.context().close();
  });

  test("móvil y modo oscuro: sin desbordes y con botones alcanzables", async () => {
    await Promise.all([[360, "light"], [390, "dark"], [768, "light"]].map(async ([ancho, tema]) => {
      const p = await entrar(navegador, { viewport: { width: Number(ancho), height: 844 }, isMobile: Number(ancho) < 700, hasTouch: true }, USUARIO_CONSULTA);
      if (tema === "dark") await p.evaluate(() => document.documentElement.classList.add("dark"));
      for (const seccion of ["Inicio", "Cuentas", "Plan"]) {
        await p.getByRole("navigation", { name: "Navegación móvil" }).getByRole("button", { name: seccion }).click();
        await p.waitForTimeout(500);
        const [contenido, ventana] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        assert.ok(contenido <= ventana, `${seccion} a ${ancho}px se desborda: ${contenido} > ${ventana}`);
        await foto(p, `movil-${ancho}-${tema}-${seccion.toLowerCase()}`);
      }
      await p.getByRole("navigation", { name: "Navegación móvil" }).getByRole("button", { name: "Inicio" }).click();
      const chicos = await p.locator(".home-card button, .toast-action").evaluateAll(bs => bs.filter(b => b.getBoundingClientRect().height < 40).map(b => b.textContent));
      assert.deepEqual(chicos, [], "botones menores a 40 px");
      await p.getByRole("button", { name: "Nuevo movimiento" }).last().click();
      await dialogo(p).waitFor();
      const caja = (await dialogo(p).boundingBox())!;
      assert.ok(caja.x >= 0 && caja.x + caja.width <= Number(ancho) + 1, "el formulario cabe a lo ancho");
      await foto(p, `movil-${ancho}-${tema}-formulario`);
      await p.context().close();
    }));
  });

  test("una cuenta nueva ve estados vacíos útiles y registra su primer gasto sin recargar", async () => {
    const p = await entrar(navegador, {}, USUARIO_VACIO);
    const errores = vigilarErrores(p);
    const texto = await p.locator("#contenido").innerText();
    assert.match(texto, /Registra tu primer movimiento/);
    assert.match(texto, /Todavía no hay gastos en este mes/);
    assert.match(texto, /Programa renta, servicios o suscripciones/);
    assert.doesNotMatch(texto, /NaN|Infinity|undefined/);
    await foto(p, "vacio");

    // Primera sesión, sin recargar: ya debe poder elegir cuenta y registrar su primer gasto.
    await abrirFormulario(p);
    await dialogo(p).getByRole("button", { name: "Dinero principal" }).waitFor();
    await p.getByLabel(/En qué fue/).fill("Gasolina");
    await p.getByLabel(/Monto MXN/).fill("350");
    await p.getByRole("button", { name: "Usar categorías básicas" }).click();
    await dialogo(p).getByText("Sugerida").waitFor();
    assert.match(await p.locator("#movimiento-categoria-v2 option:checked").innerText(), /Transporte/);
    await p.getByRole("button", { name: "Guardar gasto" }).click();
    await hasta(() => totalesPantalla(p), { ingresos: 0, gastos: 350 }, "primer gasto");
    assert.deepEqual(await totalesSQL(USUARIO_VACIO), { ingresos: 0, gastos: 350 });
    await p.getByText("Vas en contra").waitFor();
    assert.deepEqual(errores, []);
    await p.context().close();
  });
});

// Las fallas afectan a todo el servidor: van después de los flujos en paralelo.
test("la app pide y descarga solo lo necesario", async t => {
  const p = await entrar(navegador);
  const actual = await totalesSQL(USUARIO);
  const previo = desplazarMes(hoy.anio, hoy.mes, -1);
  const delPrevio = await totalesSQL(USUARIO, previo.anio, previo.mes);

  const html = await (await p.request.get(`${URL_APP}/dashboard`)).text();
  const rutas = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+\.js[^"]*)"[^>]*>/g)].filter(m => !/nomodule/i.test(m[0])).map(m => m[1]))];

  await t.test("la primera carga no incluye gráficas, tiempo real ni diálogos", async () => {
    const codigos = await Promise.all(rutas.map(async r => (await p.request.get(new URL(r, URL_APP).href)).body()));
    const kB = Math.round(codigos.reduce((s, c) => s + gzipSync(c).length, 0) / 1024);
    t.diagnostic(`JavaScript inicial: ${kB} kB comprimidos`);
    const todo = codigos.map(c => c.toString("utf8")).join("");
    for (const ajeno of ["phx_join", "recharts", "Tramos y límites avanzados"]) assert.ok(!todo.includes(ajeno), `«${ajeno}» no debería ir en la carga inicial`);
    assert.ok(kB < 180, `La carga inicial creció a ${kB} kB`);
  });

  await t.test("si falla la descarga de una pantalla se puede reintentar sin perder el resto", async () => {
    const otra = await p.context().newPage();
    // Solo se puede bajar la carga inicial: ni la precarga ni el toque consiguen el resto.
    let bloquear = true;
    await otra.route("**/_next/static/chunks/**", ruta => (bloquear && !rutas.includes(new URL(ruta.request().url()).pathname) ? ruta.abort() : ruta.continue()));
    await otra.goto(`${URL_APP}/dashboard`);
    await otra.getByRole("button", { name: /Plan y análisis/ }).click();
    const alertas = otra.locator(".carga-fallida");
    await alertas.first().waitFor();
    assert.ok(await otra.getByRole("tab", { name: "Presupuestos" }).isVisible());
    bloquear = false;
    for (let n = await alertas.count(); n > 0; n = await alertas.count()) await alertas.first().getByRole("button", { name: "Reintentar" }).click();
    await otra.getByRole("img", { name: /Ingresos y gastos por mes/ }).waitFor();
    await otra.close();
  });

  await t.test("guardar no regenera la página ni consulta dos veces lo mismo", async () => {
    await abrirFormulario(p);
    await llenar(p, { monto: "10", categoria: "Comida", concepto: "Conteo de consultas" });
    local.peticiones();
    await p.getByRole("button", { name: "Guardar gasto" }).click();
    await hasta(async () => (await totalesPantalla(p)).gastos, centavos(actual.gastos + 10), "gasto en totales");
    await p.waitForTimeout(600);
    const consultas = local.peticiones().filter(r => !r.includes("/realtime/"));
    // Cuenta, categoría y alta; después, las ocho lecturas de la recarga.
    assert.equal(consultas.length, 11, consultas.join("\n"));
    assert.equal(new Set(consultas.slice(3)).size, 8, "la recarga no repite lecturas");
  });

  await t.test("volver a un mes visto es inmediato y un cambio lo actualiza", async () => {
    const conGasto = { ingresos: actual.ingresos, gastos: centavos(actual.gastos + 10) };
    local.latencia(700);
    await p.getByRole("button", { name: "Mes anterior" }).click();
    // Mientras llega, los importes del otro mes se atenúan y no se pueden tocar.
    await p.locator("#contenido.is-stale").waitFor();
    assert.deepEqual(await totalesPantalla(p), conGasto);
    await hasta(() => totalesPantalla(p), delPrevio, "mes anterior");
    assert.equal(await p.locator("#contenido.is-stale").count(), 0);
    const inicio = Date.now();
    await p.getByRole("button", { name: "Mes siguiente" }).click();
    await hasta(() => totalesPantalla(p), conGasto, "mes ya visto");
    assert.ok(Date.now() - inicio < 600, "se mostró antes de que respondiera el servidor");
    await p.locator('#contenido[aria-busy="false"]').waitFor();
    local.sinFallas();

    // Un gasto fechado en el mes anterior debe verse al volver a él, no la copia guardada.
    await abrirFormulario(p);
    await llenar(p, { monto: "33.33", categoria: "Comida", concepto: "Gasto del mes anterior", fecha: iso(previo.anio, previo.mes, 20) });
    await p.getByRole("button", { name: "Guardar gasto" }).click();
    await dialogo(p).waitFor({ state: "detached" });
    await p.getByRole("button", { name: "Mes anterior" }).click();
    await hasta(() => totalesPantalla(p), { ingresos: delPrevio.ingresos, gastos: centavos(delPrevio.gastos + 33.33) }, "mes anterior actualizado");
  });
  await p.context().close();
});

test("un fallo o una conexión lenta no duplican ni pierden lo escrito", async t => {
  const p = await entrar(navegador);
  const antes = await totalesSQL(USUARIO);

  await t.test("el error se explica, el formulario conserva los datos y reintentar funciona", async () => {
    await abrirFormulario(p);
    await llenar(p, { monto: "50", categoria: "Comida", concepto: "Con falla" });
    local.fallar({ coincide: "POST /rest/v1/transacciones" });
    await p.getByRole("button", { name: "Guardar gasto" }).click();
    const alerta = dialogo(p).getByRole("alert");
    await alerta.waitFor();
    assert.doesNotMatch(await alerta.innerText(), /Server Components|digest|simulado|undefined/);
    assert.equal(await p.getByLabel(/Monto MXN/).inputValue(), "50");
    assert.equal(await cuantos("Con falla"), 0);
    await p.getByRole("button", { name: "Guardar gasto" }).click();
    await hasta(async () => (await totalesPantalla(p)).gastos, centavos(antes.gastos + 50), "reintento");
    assert.equal(await cuantos("Con falla"), 1);
  });

  await t.test("con red lenta el botón se bloquea y se guarda una vez", async () => {
    await abrirFormulario(p);
    await llenar(p, { monto: "25", categoria: "Comida", concepto: "Con lentitud" });
    local.latencia(400);
    const boton = dialogo(p).locator('button[type="submit"]');
    await boton.click();
    assert.equal(await boton.isDisabled(), true);
    await dialogo(p).waitFor({ state: "detached" });
    local.sinFallas();
    await hasta(async () => (await totalesPantalla(p)).gastos, centavos(antes.gastos + 75), "guardado lento");
    assert.equal(await cuantos("Con lentitud"), 1);
  });

  await t.test("sin conexión se avisa en español", async () => {
    await abrirFormulario(p);
    await llenar(p, { monto: "10", categoria: "Comida", concepto: "Sin red", fecha: hoyISOEnMexico() });
    await p.context().setOffline(true);
    await p.getByRole("button", { name: "Guardar gasto" }).click();
    await dialogo(p).getByRole("alert").filter({ hasText: /conexión/i }).waitFor();
    await p.context().setOffline(false);
    assert.equal(await cuantos("Sin red"), 0);
  });
  await p.context().close();
});

test("los datos que dejan los flujos concilian centavo a centavo en todos los meses", async () => {
  for (const usuario of [USUARIO, USUARIO_CONSULTA, USUARIO_PLAN, USUARIO_VACIO]) {
    const { stdout } = await promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/conciliar.ts", usuario.id], { env: variables() });
    assert.match(stdout, /Conciliación: \{ comprobaciones: [1-9]\d*, diferencias: 0 \}/, stdout);
  }
});
