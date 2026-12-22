/**
 * Supabase local para pruebas de extremo a extremo.
 *
 * Implementa SOLO lo que usa la app (Auth con contraseña y el subconjunto de
 * PostgREST que consume supabase-js) sobre PGlite, con las migraciones y las
 * políticas RLS reales del repositorio. Así los flujos de crear, editar y
 * borrar se prueban contra Postgres de verdad sin escribir en producción.
 *
 * No se importa desde la aplicación: vive fuera de `app`, `components` y `lib`.
 */
import { generateKeyPairSync, sign, verify } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";

/** Clave asimétrica como la de producción: la app valida la sesión con la pública, sin consultar a Auth. */
const LLAVES_JWT = generateKeyPairSync("ec", { namedCurve: "P-256" });
const KID = "pruebas-locales";
export const CLAVE_PUBLICA = "sb_publishable_pruebas";
export const CLAVE_SECRETA = "sb_secret_pruebas";
const MAX_FILAS = 1000;

export interface UsuarioPrueba {
  id: string;
  email: string;
  password: string;
}

interface Falla {
  /** Fragmento que debe aparecer en "METODO /ruta". */
  coincide: string;
  veces: number;
  estado: number;
  mensaje: string;
}

export interface SupabaseLocal {
  url: string;
  db: PGlite;
  /** Hace fallar las próximas `veces` peticiones cuya ruta contenga `coincide`. */
  fallar: (falla: Partial<Falla> & { coincide: string }) => void;
  /** Retraso artificial en milisegundos para simular una conexión lenta. */
  latencia: (ms: number) => void;
  sinFallas: () => void;
  /** Devuelve las peticiones ("METODO /ruta") recibidas desde la última llamada y vacía la lista. */
  peticiones: () => string[];
  cerrar: () => Promise<void>;
}

// ---------------------------------------------------------------- JWT

const base64url = (valor: string | Buffer) => Buffer.from(valor).toString("base64url");

function firmar(usuario: UsuarioPrueba): { token: string; expira: number } {
  const ahora = Math.floor(Date.now() / 1000);
  const expira = ahora + 3600;
  const cabecera = base64url(JSON.stringify({ alg: "ES256", typ: "JWT", kid: KID }));
  const cuerpo = base64url(JSON.stringify({ sub: usuario.id, email: usuario.email, role: "authenticated", aud: "authenticated", iat: ahora, exp: expira, session_id: usuario.id }));
  const firma = base64url(sign("sha256", Buffer.from(`${cabecera}.${cuerpo}`), { key: LLAVES_JWT.privateKey, dsaEncoding: "ieee-p1363" }));
  return { token: `${cabecera}.${cuerpo}.${firma}`, expira };
}

function leerToken(token: string): string | null {
  const [cabecera, cuerpo, firma] = token.split(".");
  if (!cabecera || !cuerpo || !firma) return null;
  if (!verify("sha256", Buffer.from(`${cabecera}.${cuerpo}`), { key: LLAVES_JWT.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(firma, "base64url"))) return null;
  const datos = JSON.parse(Buffer.from(cuerpo, "base64url").toString()) as { sub: string; exp: number };
  return datos.exp * 1000 > Date.now() ? datos.sub : null;
}

// ---------------------------------------------------------------- PostgREST

/** Relaciones que la app incrusta en sus `select`. */
const LLAVES: Record<string, string> = { categorias: "categoria_id", clientes: "cliente_id" };
const RESERVADOS = new Set(["select", "order", "limit", "offset", "on_conflict", "columns", "or", "and"]);

function identificador(nombre: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(nombre)) throw new Error(`Identificador no admitido: ${nombre}`);
  return `"${nombre}"`;
}

/** Separa por comas ignorando las que están entre paréntesis o comillas. */
function separar(texto: string): string[] {
  const partes: string[] = [];
  let nivel = 0, comillas = false, actual = "";
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (c === "\\" && comillas) { actual += c + (texto[i + 1] ?? ""); i += 1; continue; }
    if (c === '"') comillas = !comillas;
    if (!comillas && c === "(") nivel += 1;
    if (!comillas && c === ")") nivel -= 1;
    if (c === "," && nivel === 0 && !comillas) { partes.push(actual); actual = ""; } else actual += c;
  }
  if (actual.trim()) partes.push(actual);
  return partes.map(p => p.trim());
}

interface Incrustado { alias: string; tabla: string; interno: boolean; columnas: string }

function columnas(select: string): { propias: string; incrustados: Incrustado[] } {
  const incrustados: Incrustado[] = [];
  const propias = separar(select).flatMap(parte => {
    const m = parte.match(/^(?:(\w+):)?(\w+)(!inner)?\(([\s\S]*)\)$/);
    if (m) {
      incrustados.push({ alias: m[1] ?? m[2], tabla: m[2], interno: Boolean(m[3]), columnas: m[4] });
      return [];
    }
    return [parte === "*" ? "t.*" : `t.${identificador(parte)}`];
  });
  return { propias: propias.join(", "), incrustados };
}

function proyeccion(select: string): string {
  const { propias, incrustados } = columnas(select);
  const extra = incrustados.map(i => {
    const lista = i.columnas.trim() === "*" ? "*" : separar(i.columnas).map(identificador).join(", ");
    return `(select row_to_json(x) from (select ${lista} from ${identificador(i.tabla)} r where r.id = t.${LLAVES[i.tabla]}) x) as ${identificador(i.alias)}`;
  });
  return [propias, ...extra].filter(Boolean).join(", ");
}

function condicion(columna: string, expresion: string): string {
  if (expresion.startsWith("not.")) return `not (${condicion(columna, expresion.slice(4))})`;
  const punto = expresion.indexOf(".");
  const operador = expresion.slice(0, punto);
  let valor = expresion.slice(punto + 1);
  if (valor.startsWith('"') && valor.endsWith('"')) valor = valor.slice(1, -1).replace(/\\(.)/g, "$1");
  const comparadores: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
  if (comparadores[operador]) return `${columna} ${comparadores[operador]} ${literal(valor)}`;
  if (operador === "is") {
    if (!["null", "true", "false"].includes(valor)) throw new Error(`is.${valor} no admitido`);
    return `${columna} is ${valor}`;
  }
  if (operador === "ilike" || operador === "like") return `${columna} ${operador} ${literal(valor.replace(/\*/g, "%"))}`;
  if (operador === "in") {
    const lista = separar(valor.replace(/^\(|\)$/g, "")).map(v => literal(v.replace(/^"|"$/g, "").replace(/\\(.)/g, "$1")));
    return lista.length ? `${columna} in (${lista.join(", ")})` : "false";
  }
  if (operador === "cs") return `${columna} @> ${literal(valor)}`;
  throw new Error(`Operador no admitido: ${operador}`);
}

/** Literal sin tipo: Postgres lo convierte al de la columna, igual que PostgREST. */
function literal(valor: string): string {
  return `'${valor.replace(/'/g, "''")}'`;
}

function arbol(grupo: string, union: "or" | "and"): string {
  const partes = separar(grupo.replace(/^\(|\)$/g, "")).map(parte => {
    const anidado = parte.match(/^(or|and)(\([\s\S]*\))$/);
    if (anidado) return arbol(anidado[2], anidado[1] as "or" | "and");
    const punto = parte.indexOf(".");
    return condicion(`t.${identificador(parte.slice(0, punto))}`, parte.slice(punto + 1));
  });
  return `(${partes.join(` ${union} `)})`;
}

function filtros(params: URLSearchParams, select: string): string {
  const { incrustados } = columnas(select);
  const partes: string[] = [];
  const internos = new Map(incrustados.filter(i => i.interno).map(i => [i.alias, { ...i, condiciones: [] as string[] }]));
  for (const [clave, valor] of params) {
    if (clave === "or" || clave === "and") { partes.push(arbol(valor, clave)); continue; }
    if (RESERVADOS.has(clave)) continue;
    if (clave.includes(".")) {
      const [alias, columna] = clave.split(".");
      internos.get(alias)?.condiciones.push(condicion(`r.${identificador(columna)}`, valor));
      continue;
    }
    partes.push(condicion(`t.${identificador(clave)}`, valor));
  }
  for (const i of internos.values()) {
    partes.push(`exists (select 1 from ${identificador(i.tabla)} r where r.id = t.${LLAVES[i.tabla]}${i.condiciones.map(c => ` and ${c}`).join("")})`);
  }
  return partes.length ? ` where ${partes.join(" and ")}` : "";
}

function orden(params: URLSearchParams): string {
  const valor = params.get("order");
  if (!valor) return "";
  return ` order by ${valor.split(",").map(parte => {
    const [columna, ...resto] = parte.split(".");
    return `t.${identificador(columna)}${resto.includes("desc") ? " desc" : ""}${resto.includes("nullslast") ? " nulls last" : resto.includes("nullsfirst") ? " nulls first" : ""}`;
  }).join(", ")}`;
}

interface Respuesta { estado: number; cuerpo: string | null; cabeceras?: Record<string, string> }

async function filasJSON(tx: Transaction, sql: string, valores: unknown[]): Promise<string> {
  const r = await tx.query<{ j: string }>(`${sql}`, valores);
  return r.rows[0].j;
}

async function rest(tx: Transaction, req: IncomingMessage, url: URL, cuerpo: string): Promise<Respuesta> {
  const recurso = url.pathname.replace("/rest/v1/", "");
  const params = url.searchParams;
  const preferencias = String(req.headers.prefer ?? "");
  const unObjeto = String(req.headers.accept ?? "").includes("vnd.pgrst.object");

  const entregar = (json: string, estado = 200, cabeceras: Record<string, string> = {}): Respuesta => {
    if (!unObjeto) return { estado, cuerpo: json, cabeceras };
    const filas = JSON.parse(json) as unknown[];
    if (filas.length !== 1) {
      return { estado: 406, cuerpo: JSON.stringify({ code: "PGRST116", details: `The result contains ${filas.length} rows`, hint: null, message: "Cannot coerce the result to a single JSON object" }) };
    }
    // Conserva la escala de los numeric: no vuelve a serializar los números.
    return { estado, cuerpo: json.trim().slice(1, -1), cabeceras };
  };

  if (recurso.startsWith("rpc/")) {
    const funcion = recurso.slice(4);
    const meta = await tx.query<{ nombres: string[] | null; tipos: string[]; conjunto: boolean; retorno: string }>(
      `select proargnames nombres, array(select format_type(x, null) from unnest(proargtypes) x) tipos, proretset conjunto, format_type(prorettype, null) retorno
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and proname = $1`, [funcion]);
    if (!meta.rows.length) return { estado: 404, cuerpo: JSON.stringify({ code: "PGRST202", message: `Could not find the function public.${funcion}`, details: null, hint: null }) };
    const { nombres, tipos, conjunto, retorno } = meta.rows[0];
    const args = JSON.parse(cuerpo || "{}") as Record<string, unknown>;
    const p = "$1";
    const lista = Object.keys(args).map(nombre => {
      const tipo = tipos[(nombres ?? []).indexOf(nombre)];
      if (!tipo) throw new Error(`La función ${funcion} no tiene el argumento ${nombre}`);
      return `${identificador(nombre)} := (${p}::json ${tipo.startsWith("json") ? "->" : "->>"} '${nombre}')::${tipo}`;
    }).join(", ");
    const usa = Object.keys(args).length ? [JSON.stringify(args)] : [];
    if (retorno === "void") { await tx.query(`select ${identificador(funcion)}(${lista})`, usa); return { estado: 204, cuerpo: null }; }
    if (conjunto) return entregar(await filasJSON(tx, `select coalesce(json_agg(q), '[]')::text j from ${identificador(funcion)}(${lista}) q`, usa));
    return { estado: 200, cuerpo: await filasJSON(tx, `select coalesce(to_json(${identificador(funcion)}(${lista})), 'null')::text j`, usa) };
  }

  const tabla = identificador(recurso);
  const select = params.get("select") ?? "*";
  const donde = filtros(params, select);

  if (req.method === "GET" || req.method === "HEAD") {
    const limite = Math.min(MAX_FILAS, Number(params.get("limit") ?? MAX_FILAS));
    const desde = Number(params.get("offset") ?? 0);
    const json = await filasJSON(tx, `select coalesce(json_agg(q), '[]')::text j from (select ${proyeccion(select)} from ${tabla} t${donde}${orden(params)} limit ${limite} offset ${desde}) q`, []);
    let total = "*";
    if (preferencias.includes("count=exact")) total = String((await tx.query<{ n: number }>(`select count(*)::int n from ${tabla} t${donde}`)).rows[0].n);
    const n = (JSON.parse(json) as unknown[]).length;
    return entregar(json, 200, { "content-range": `${n ? `${desde}-${desde + n - 1}` : "*"}/${total}` });
  }

  let mutacion: string;
  const valores: unknown[] = [];
  if (req.method === "POST") {
    const dato = JSON.parse(cuerpo) as Record<string, unknown> | Record<string, unknown>[];
    const filas = Array.isArray(dato) ? dato : [dato];
    const claves = [...new Set(filas.flatMap(f => Object.keys(f)))];
    const cols = claves.map(identificador).join(", ");
    valores.push(JSON.stringify(filas));
    const conflicto = params.get("on_conflict");
    const alChocar = conflicto && preferencias.includes("resolution=")
      ? ` on conflict (${conflicto.split(",").map(identificador).join(", ")}) do ${preferencias.includes("merge-duplicates") ? `update set ${claves.map(c => `${identificador(c)} = excluded.${identificador(c)}`).join(", ")}` : "nothing"}`
      : "";
    mutacion = `insert into ${tabla} (${cols}) select ${cols} from json_populate_recordset(null::${tabla}, $1::json)${alChocar} returning *`;
  } else if (req.method === "PATCH") {
    const dato = JSON.parse(cuerpo) as Record<string, unknown>;
    valores.push(JSON.stringify(dato));
    const claves = Object.keys(dato).map(identificador);
    mutacion = `update ${tabla} t set ${claves.map(c => `${c} = n.${c}`).join(", ")} from json_populate_record(null::${tabla}, $1::json) n${donde} returning t.*`;
  } else if (req.method === "DELETE") {
    mutacion = `delete from ${tabla} t${donde} returning t.*`;
  } else {
    return { estado: 405, cuerpo: JSON.stringify({ message: "Método no admitido" }) };
  }

  if (!preferencias.includes("return=representation")) {
    // Como PostgREST: sin RETURNING, para que RLS solo evalúe la escritura.
    await tx.query(mutacion.replace(/ returning (t\.)?\*$/, ""), valores);
    return { estado: req.method === "POST" ? 201 : 204, cuerpo: null };
  }
  const json = await filasJSON(tx, `with t as (${mutacion}) select coalesce(json_agg(q), '[]')::text j from (select ${proyeccion(select)} from t) q`, valores);
  return entregar(json, req.method === "POST" ? 201 : 200);
}

// ---------------------------------------------------------------- Servidor

export async function crearBase(usuarios: UsuarioPrueba[], raiz = process.cwd()): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`create role authenticated; create role anon; create schema auth;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    create function auth.role() returns text language sql stable as $$select current_user::text$$;
    grant usage on schema auth, public to authenticated;
    grant execute on function auth.uid() to authenticated;
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant usage, select on sequences to authenticated;`);
  const carpeta = path.join(raiz, "prisma", "migrations");
  for (const nombre of readdirSync(carpeta).filter(n => /^\d/.test(n)).sort()) {
    const sql = readFileSync(path.join(carpeta, nombre, "migration.sql"), "utf8").replace(/create extension if not exists pgcrypto\s*;/gi, "");
    await db.exec(sql);
  }
  for (const u of usuarios) await db.query("insert into auth.users(id, email) values ($1, $2)", [u.id, u.email]);
  return db;
}

export async function iniciarSupabaseLocal({ usuarios, puerto = 54399, raiz = process.cwd() }: { usuarios: UsuarioPrueba[]; puerto?: number; raiz?: string }): Promise<SupabaseLocal> {
  const db = await crearBase(usuarios, raiz);
  let fallas: Falla[] = [];
  let retraso = 0;
  let recibidas: string[] = [];

  const perfil = (u: UsuarioPrueba) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
  const sesion = (u: UsuarioPrueba) => {
    const { token, expira } = firmar(u);
    return { access_token: token, token_type: "bearer", expires_in: 3600, expires_at: expira, refresh_token: `r-${u.id}`, user: perfil(u) };
  };

  async function atender(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", "http://local");
    const trozos: Buffer[] = [];
    for await (const trozo of req) trozos.push(trozo as Buffer);
    const cuerpo = Buffer.concat(trozos).toString("utf8");
    const enviar = (estado: number, dato: string | null, cabeceras: Record<string, string> = {}) => {
      res.writeHead(estado, {
        "content-type": "application/json",
        "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*",
        ...cabeceras,
      });
      res.end(dato ?? undefined);
    };
    if (req.method === "OPTIONS") return enviar(204, null);
    recibidas.push(`${req.method} ${url.pathname}`);
    if (retraso) await new Promise(r => setTimeout(r, retraso));
    const falla = fallas.find(f => `${req.method} ${url.pathname}`.includes(f.coincide) && f.veces > 0);
    if (falla) {
      falla.veces -= 1;
      return enviar(falla.estado, JSON.stringify({ code: "TEST", message: falla.mensaje, details: null, hint: null }));
    }

    const token = String(req.headers.authorization ?? "").replace(/^Bearer /i, "");
    if (url.pathname === "/auth/v1/token") {
      const datos = JSON.parse(cuerpo || "{}") as { email?: string; password?: string; refresh_token?: string };
      const u = url.searchParams.get("grant_type") === "refresh_token"
        ? usuarios.find(x => `r-${x.id}` === datos.refresh_token)
        : usuarios.find(x => x.email === datos.email && x.password === datos.password);
      return u ? enviar(200, JSON.stringify(sesion(u))) : enviar(400, JSON.stringify({ error_code: "invalid_credentials", code: 400, msg: "Invalid login credentials" }));
    }
    if (url.pathname === "/auth/v1/user") {
      const u = usuarios.find(x => x.id === leerToken(token));
      return u ? enviar(200, JSON.stringify(perfil(u))) : enviar(401, JSON.stringify({ code: 401, error_code: "bad_jwt", msg: "invalid JWT" }));
    }
    if (url.pathname === "/auth/v1/logout") return enviar(204, null);
    if (url.pathname === "/auth/v1/.well-known/jwks.json") return enviar(200, JSON.stringify({ keys: [{ ...LLAVES_JWT.publicKey.export({ format: "jwk" }), kid: KID, alg: "ES256", use: "sig", key_ops: ["verify"] }] }));
    if (!url.pathname.startsWith("/rest/v1/")) return enviar(404, JSON.stringify({ message: "No implementado en el doble local" }));

    const servicio = req.headers.apikey === CLAVE_SECRETA;
    const usuario = leerToken(token);
    try {
      const r = await db.transaction(async tx => {
        if (!servicio) {
          await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [usuario ?? ""]);
          await tx.exec(`set local role ${usuario ? "authenticated" : "anon"}`);
        }
        return rest(tx, req, url, cuerpo);
      });
      enviar(r.estado, req.method === "HEAD" ? null : r.cuerpo, r.cabeceras);
    } catch (e) {
      const error = e as { code?: string; message: string; detail?: string; hint?: string };
      if (!error.code) console.error(`[supabase-local] ${req.method} ${req.url}:`, error.message);
      enviar(error.code === "23505" ? 409 : 400, JSON.stringify({ code: error.code ?? "LOCAL", message: error.message, details: error.detail ?? null, hint: error.hint ?? null }));
    }
  }

  const servidor = createServer((req, res) => { void atender(req, res); });
  await new Promise<void>((resolve, reject) => { servidor.once("error", reject); servidor.listen(puerto, "127.0.0.1", resolve); });

  return {
    url: `http://127.0.0.1:${puerto}`,
    db,
    fallar: f => { fallas.push({ veces: 1, estado: 500, mensaje: "Fallo simulado del servidor", ...f }); },
    latencia: ms => { retraso = ms; },
    sinFallas: () => { fallas = []; retraso = 0; },
    peticiones: () => { const lista = recibidas; recibidas = []; return lista; },
    cerrar: async () => {
      servidor.closeAllConnections();
      await new Promise(r => servidor.close(r));
      await db.close();
    },
  };
}
