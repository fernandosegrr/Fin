import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { sincronizarRendimientosAutomaticos } from "@/lib/dashboard/returns-sync";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

function compararConstante(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ba[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

async function ejecutarCron(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();

  if (!secret || !supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { ok: false, error: "Faltan variables de entorno del cron (CRON_SECRET o SUPABASE_SECRET_KEY)." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const auth = request.headers.get("authorization") ?? "";
  if (!compararConstante(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const admin = createSupabaseAdmin(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin
    .from("cuentas_financieras")
    .select("user_id")
    .not("grupo_rendimiento", "is", null)
    .not("rendimiento_desde", "is", null)
    .eq("archivada", false);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500, headers: NO_STORE_HEADERS });
  }

  const usuarios = [...new Set((data ?? []).map(r => String(r.user_id)))];
  let totalAcreditados = 0;
  let montoNetoTotal = 0;

  let fallidos = 0;

  for (const userId of usuarios) {
    // El fallo de una persona no debe dejar sin acreditar a las que siguen.
    try {
      const res = await sincronizarRendimientosAutomaticos({ db: admin, userId });
      totalAcreditados += res.acreditados;
      montoNetoTotal = Math.round((montoNetoTotal + res.montoNeto) * 100) / 100;
    } catch (error) {
      fallidos += 1;
      console.error("Error acreditando rendimientos de un usuario:", error);
    }
  }

  return NextResponse.json(
    {
      ok: fallidos === 0,
      usuariosProcesados: usuarios.length - fallidos,
      usuariosFallidos: fallidos,
      totalAcreditados,
      montoNetoTotal,
    },
    { status: fallidos === 0 ? 200 : 500, headers: NO_STORE_HEADERS },
  );
}

export async function GET(request: Request) {
  return ejecutarCron(request);
}

export async function POST(request: Request) {
  return ejecutarCron(request);
}
