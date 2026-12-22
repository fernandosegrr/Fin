/**
 * Levanta el Supabase local con datos de prueba y la app contra él.
 *
 *   npx tsx e2e/entorno.ts dev      servidor de desarrollo (http://localhost:3100)
 *   npx tsx e2e/entorno.ts build    compila en producción contra el doble local
 *   npx tsx e2e/entorno.ts start    sirve esa compilación
 *
 * Usa su propia carpeta de salida (`.next-e2e`) para no mezclar nunca la
 * dirección local con el `.next` que se despliega.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { hoyEnMexico } from "../lib/dates";
import { sembrar, USUARIO, USUARIO_CONSULTA, USUARIO_PLAN, USUARIO_VACIO } from "./datos";
import { CLAVE_PUBLICA, CLAVE_SECRETA, iniciarSupabaseLocal } from "./supabase-local";

export const PUERTO_APP = 3100;
export const PUERTO_SUPABASE = 54399;

export const variables = (): NodeJS.ProcessEnv => ({
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${PUERTO_SUPABASE}`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: CLAVE_PUBLICA,
  SUPABASE_SECRET_KEY: CLAVE_SECRETA,
  OPENAI_API_KEY: "",
  NEXT_DIST_DIR: ".next-e2e",
  NEXT_TELEMETRY_DISABLED: "1",
});

export function next(modo: "dev" | "build" | "start", salida: "inherit" | "pipe" = "inherit") {
  const args = [path.join("node_modules", "next", "dist", "bin", "next"), modo, ...(modo === "build" ? ["--no-lint"] : ["-p", String(PUERTO_APP)])];
  return spawn(process.execPath, args, { stdio: salida === "inherit" ? "inherit" : ["ignore", "pipe", "pipe"], env: variables() });
}

export async function supabaseConDatos() {
  const local = await iniciarSupabaseLocal({ usuarios: [USUARIO, USUARIO_CONSULTA, USUARIO_PLAN, USUARIO_VACIO], puerto: PUERTO_SUPABASE });
  for (const usuario of [USUARIO, USUARIO_CONSULTA, USUARIO_PLAN]) await sembrar(local.db, hoyEnMexico(), usuario);
  return local;
}

async function principal() {
  const modo = process.argv[2] as "dev" | "build" | "start";
  if (!["dev", "build", "start"].includes(modo)) throw new Error("Usa: dev, build o start.");
  const local = modo === "build" ? null : await supabaseConDatos();
  const proceso = next(modo);
  const terminar = async (codigo: number) => { await local?.cerrar(); process.exit(codigo); };
  proceso.once("exit", codigo => void terminar(codigo ?? 0));
  process.once("SIGINT", () => { proceso.kill(); });
  process.once("SIGTERM", () => { proceso.kill(); });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  principal().catch(e => { console.error(e); process.exit(1); });
}
