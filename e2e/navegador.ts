/** Utilidades de navegador para las pruebas E2E (playwright-core con el Chrome o Edge instalados). */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";
import { USUARIO } from "./datos";
import { next, PUERTO_APP } from "./entorno";
import type { UsuarioPrueba } from "./supabase-local";

export const URL_APP = `http://localhost:${PUERTO_APP}`;

export async function abrirNavegador(): Promise<Browser> {
  const canales = process.env.E2E_CANAL ? [process.env.E2E_CANAL] : ["chrome", "msedge"];
  let ultimo: unknown;
  for (const channel of canales) {
    try { return await chromium.launch({ channel, headless: true }); } catch (e) { ultimo = e; }
  }
  throw ultimo;
}

export async function iniciarApp(modo: "start" | "dev" = "start"): Promise<ChildProcess> {
  const proceso = next(modo, "pipe");
  let salida = "";
  proceso.stdout?.on("data", d => { salida += d; });
  proceso.stderr?.on("data", d => { salida += d; });
  for (let i = 0; i < 120; i += 1) {
    if (proceso.exitCode !== null) throw new Error(`La app no arrancó:\n${salida}`);
    try { if ((await fetch(`${URL_APP}/login`)).ok) return proceso; } catch { /* todavía no escucha */ }
    await new Promise(r => setTimeout(r, 500));
  }
  proceso.kill();
  throw new Error(`La app no respondió a tiempo:\n${salida}`);
}

export async function entrar(navegador: Browser, opciones: BrowserContextOptions = {}, usuario: UsuarioPrueba = USUARIO): Promise<Page> {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-MX", timezoneId: "America/Mexico_City", serviceWorkers: "block", ...opciones });
  const page = await contexto.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`${URL_APP}/login`);
  await page.getByLabel(/correo/i).fill(usuario.email);
  await page.getByLabel(/contraseña/i).first().fill(usuario.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL("**/dashboard");
  await page.locator("#contenido").waitFor();
  return page;
}
