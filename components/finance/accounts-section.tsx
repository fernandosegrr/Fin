"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRightLeft, Check, ChevronDown, Loader2, Plus, RefreshCw, RotateCcw, Sparkles, Trash2, TrendingUp, X } from "lucide-react";
import {
  ajustarSaldoCuenta,
  actualizarTransferencia,
  alternarRendimientoAutomatico,
  crearTransferencia,
  eliminarCuenta,
  eliminarTransferencia,
  guardarCuenta,
  registrarRendimiento,
  restaurarCuenta,
  restaurarTransferencia,
  sincronizarRendimientos,
} from "@/app/dashboard/actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { errorDeMonto, formatearMonto, parsearMonto, parsearTasa } from "@/lib/format";
import { formatearFechaCorta, hoyISOEnMexico } from "@/lib/dates";
import { proyectarRendimientos } from "@/lib/finance/returns";
import type { CuentaConSaldo, ResumenFinanciero } from "@/lib/finance/types";
import type { Transferencia } from "@/lib/types";
import { useEscapeKey } from "@/lib/use-escape-key";
import { detectarBanco, gradienteTarjeta, PALETA_COLORES_TARJETA } from "@/lib/finance/bank-brands";
import { BankBrandPicker, BankLogo } from "./bank-logo";
import { ChangeHistory } from "./change-history";

type Modo = "traspaso" | "rendimiento" | "ajuste" | "cuenta";
const campo = "mt-1 w-full min-w-0 max-w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5 text-sm focus:border-[#286F50] focus:outline-none";
type Avisar = (mensaje?: { texto: string; tipo?: "success" | "error" | "info" }) => void;

export function AccountsSection({
  finanzas: f,
  transferencias,
  onCambio,
  children,
}: {
  finanzas: ResumenFinanciero;
  transferencias: Transferencia[];
  onCambio: Avisar;
  children?: ReactNode;
}) {
  const [modo, setModo] = useState<Modo | null>(null);
  const [editando, setEditando] = useState<Transferencia | CuentaConSaldo | null>(null);
  const [traspasoABorrar, setTraspasoABorrar] = useState<Transferencia | null>(null);
  const [cuentaACerrar, setCuentaACerrar] = useState<CuentaConSaldo | null>(null);
  const [conciliarAlCerrar, setConciliarAlCerrar] = useState(true);
  const [cerrandoCuenta, setCerrandoCuenta] = useState(false);
  const [restaurandoCuentaId, setRestaurandoCuentaId] = useState<string | null>(null);
  const [borrando, setBorrando] = useState(false);
  const [eliminada, setEliminada] = useState<string | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [alternandoId, setAlternandoId] = useState<string | null>(null);

  const cuentas = f.cuentas
    .filter(c => !c.archivada)
    .sort((a, b) => ({ principal: 0, ahorro: 1, efectivo: 2, reserva: 3 }[a.tipo] - { principal: 0, ahorro: 1, efectivo: 2, reserva: 3 }[b.tipo]));
  const cuentasArchivadas = f.cuentas.filter(c => c.archivada);

  const hoy = hoyISOEnMexico();
  const bases = useMemo(
    () => f.cuentas.map(c => ({ ...c, saldo: f.estimacionRendimientos?.cuentas.find(e => e.cuentaId === c.id)?.saldoProyectado ?? c.saldo })),
    [f.cuentas, f.estimacionRendimientos],
  );
  const manana = useMemo(() => proyectarRendimientos(bases, 1, hoy), [bases, hoy]);
  const mes = useMemo(() => proyectarRendimientos(bases, 30, hoy), [bases, hoy]);
  const nombres = new Map(f.cuentas.map(c => [c.id, c.nombre]));

  const cuentasRemuneradas = cuentas.filter(c => Boolean(c.grupo_rendimiento && c.rendimiento_desde));
  const totalGanadoMes = Math.round(cuentasRemuneradas.reduce((s, c) => s + c.rendimientosMes, 0) * 100) / 100;
  const estimado30Dias = Math.round(mes.reduce((s, p) => s + p.neto, 0) * 100) / 100;
  const algunaAutoActiva = cuentasRemuneradas.some(c => c.rendimiento_automatico !== false);
  const saldoTotalRemunerado = cuentasRemuneradas.reduce((s, c) => s + Math.max(0, c.saldo), 0);
  const tasaEfectivaPromedio = saldoTotalRemunerado > 0
    ? manana.reduce((s, p) => s + p.tasaPonderada * Math.max(0, p.saldo), 0) / Math.max(1, manana.reduce((s, p) => s + Math.max(0, p.saldo), 0))
    : (manana[0]?.tasaPonderada ?? 0);

  function abrir(m: Modo, item: typeof editando = null) {
    setEditando(item);
    setModo(m);
  }

  async function confirmarBorrarTraspaso() {
    if (!traspasoABorrar) return;
    setBorrando(true);
    try {
      await eliminarTransferencia(traspasoABorrar.id);
      setEliminada(traspasoABorrar.id);
      setTraspasoABorrar(null);
      onCambio({ texto: "Traspaso quitado. Puedes deshacerlo aquí.", tipo: "info" });
    } catch (e) {
      onCambio({ texto: e instanceof Error ? e.message : "No se pudo quitar.", tipo: "error" });
    } finally {
      setBorrando(false);
    }
  }

  async function confirmarCerrarCuenta() {
    if (!cuentaACerrar || cerrandoCuenta) return;
    setCerrandoCuenta(true);
    try {
      const tieneSaldo = Math.abs(cuentaACerrar.saldo) >= 0.01;
      const res = await eliminarCuenta(cuentaACerrar.id, {
        conciliarACero: tieneSaldo && conciliarAlCerrar,
      });
      const nombreCerrada = cuentaACerrar.nombre;
      setCuentaACerrar(null);
      onCambio({
        texto:
          res.modo === "eliminada"
            ? `Cuenta "${nombreCerrada}" eliminada permanentemente.`
            : `Cuenta "${nombreCerrada}" cerrada y archivada${tieneSaldo && conciliarAlCerrar ? " (saldo conciliado a $0)" : ""}.`,
        tipo: "info",
      });
    } catch (e) {
      onCambio({
        texto: e instanceof Error ? e.message : "No se pudo cerrar la cuenta.",
        tipo: "error",
      });
    } finally {
      setCerrandoCuenta(false);
    }
  }

  async function manejarRestaurarCuenta(c: CuentaConSaldo) {
    if (restaurandoCuentaId) return;
    setRestaurandoCuentaId(c.id);
    try {
      await restaurarCuenta(c.id);
      onCambio({ texto: `Cuenta "${c.nombre}" reactivada.`, tipo: "success" });
    } catch (e) {
      onCambio({ texto: e instanceof Error ? e.message : "No se pudo reactivar la cuenta.", tipo: "error" });
    } finally {
      setRestaurandoCuentaId(null);
    }
  }

  async function manejarSyncRendimientos() {
    if (sincronizando) return;
    setSincronizando(true);
    try {
      const res = await sincronizarRendimientos();
      if (res.acreditados > 0) {
        onCambio({
          texto: `Se acreditaron ${res.acreditados} rendimiento(s) automático(s): +${formatearMonto(res.montoNeto)}`,
          tipo: "success",
        });
      } else {
        onCambio({
          texto: "Tus rendimientos automáticos están al día.",
          tipo: "info",
        });
      }
    } catch (e) {
      onCambio({ texto: e instanceof Error ? e.message : "No se pudieron sincronizar los rendimientos.", tipo: "error" });
    } finally {
      setSincronizando(false);
    }
  }

  async function manejarAlternarAuto(c: CuentaConSaldo) {
    if (alternandoId) return;
    const siguiente = c.rendimiento_automatico === false;
    setAlternandoId(c.id);
    try {
      await alternarRendimientoAutomatico(c.id, siguiente);
      onCambio({
        texto: siguiente
          ? `Rendimientos automáticos activados en ${c.nombre}.`
          : `Rendimientos automáticos pausados en ${c.nombre}.`,
        tipo: "success",
      });
    } catch (e) {
      onCambio({ texto: e instanceof Error ? e.message : "No se pudo cambiar el ajuste.", tipo: "error" });
    } finally {
      setAlternandoId(null);
    }
  }

  return (
    <section id="cuentas-rendimientos" className="space-y-5">
      {/* Centro de Rendimientos Automáticos */}
      {cuentasRemuneradas.length > 0 && (
        <div className="finance-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#EDF5EF] border border-[#DCE4DB] text-[#286F50]">
                <Sparkles size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold text-[#1C3028]">Rendimientos automáticos</h2>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    algunaAutoActiva
                      ? "bg-[#EDF5EF] text-[#286F50] border border-emerald-500/25"
                      : "bg-[#F4F7F2] text-[#5E7165] border border-[#DCE4DB]"
                  }`}>
                    {algunaAutoActiva ? "Activos diariamente" : "Pausados"}
                  </span>
                </div>
                <p className="text-xs text-[#5E7165] mt-1">
                  Se acreditan cada día cerrado con cálculo 360/365 e ISR. Si difiere por centavos con tu banco, concilia tu saldo en 1 clic.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={sincronizando}
              onClick={manejarSyncRendimientos}
              className="finance-action shrink-0"
            >
              {sincronizando ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              {sincronizando ? "Sincronizando…" : "Sincronizar ahora"}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-4 border-t border-[#DCE4DB]">
            <div>
              <p className="text-[11px] text-[#5E7165]">Ganado este mes</p>
              <p className="text-lg sm:text-xl font-bold text-[#286F50] tabular-nums money-value mt-0.5">
                +{formatearMonto(totalGanadoMes)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#5E7165]">Tasa ponderada</p>
              <p className="text-lg sm:text-xl font-bold text-[#1C3028] tabular-nums mt-0.5">
                {tasaEfectivaPromedio.toFixed(2)}%
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#5E7165]">Próximos 30 días</p>
              <p className="text-lg sm:text-xl font-bold text-[#1C3028] tabular-nums money-value mt-0.5">
                +{formatearMonto(estimado30Dias)}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{cuentas.length} {cuentas.length === 1 ? "cuenta registrada" : "cuentas registradas"}</h2>
        </div>
        <button type="button" onClick={() => abrir("cuenta")} className="finance-action">
          <Plus size={15} /> Nueva cuenta
        </button>
      </div>

      <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cuentas.map(c => {
          const dia = manana.find(p => p.cuentaId === c.id);
          const treinta = mes.find(p => p.cuentaId === c.id);
          const autoActivo = c.rendimiento_automatico !== false;
          const esRemunerada = Boolean(c.grupo_rendimiento && c.rendimiento_desde);
          const esEfectivo = c.tipo === "efectivo";
          const marca = esEfectivo ? null : detectarBanco(c.banco, c.nombre);
          const etiquetaTipo =
            esEfectivo
              ? "Efectivo"
              : c.excluida_disponible
                ? "Ahorro / Inversión"
                : "Débito · Disponible";

          return (
            <article key={c.id} className="finance-card overflow-hidden">
              {/* Cabecera visual estilo tarjeta personalizable */}
              <div
                className="p-5 text-white relative"
                style={{ background: gradienteTarjeta(c.color, marca, esEfectivo) }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BankLogo bank={c.banco} fallbackName={c.nombre} esEfectivo={esEfectivo} />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-white/75 font-semibold truncate">
                        {c.banco || (esEfectivo ? "Dinero físico" : "Cuenta propia")}
                      </p>
                      <h4 className="font-bold text-base leading-tight truncate mt-0.5">{c.nombre}</h4>
                    </div>
                  </div>
                  {!esEfectivo && (
                    <span className="shrink-0 text-[11px] font-mono tracking-wider bg-white/15 px-2 py-1 rounded-lg">
                      {c.ultimos_cuatro ? `•••• ${c.ultimos_cuatro}` : c.excluida_disponible ? "AHORRO" : "DÉBITO"}
                    </span>
                  )}
                </div>

                <div className="mt-5 flex items-end justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <p className="text-[11px] text-white/75">Saldo confirmado</p>
                    <p className="text-3xl font-bold tabular-nums money-value mt-0.5 truncate">
                      {formatearMonto(c.saldo)}
                    </p>
                  </div>
                  <span className="text-[10px] font-semibold bg-white/15 px-2.5 py-1 rounded-full text-white/95">
                    {etiquetaTipo}
                  </span>
                </div>
              </div>

              <div className="p-5">
                <p className="text-xs text-[#5E7165]">
                  {c.excluida_disponible ? "Separado del disponible para gastar" : "Incluido en tu disponible"}
                </p>

                {esRemunerada && (
                  <div className="account-returns">
                    <div className="flex items-center justify-between gap-2 pb-2 mb-1 border-b border-[#DCE4DB]/60">
                      <span className="text-xs font-medium text-[#475C50]">Acreditación automática</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoActivo}
                        disabled={alternandoId === c.id}
                        onClick={() => manejarAlternarAuto(c)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                          autoActivo
                            ? "bg-[#EDF5EF] text-[#286F50] border-emerald-500/30"
                            : "bg-[#F4F7F2] text-[#5E7165] border-[#DCE4DB]"
                        }`}
                      >
                        {alternandoId === c.id && <Loader2 size={11} className="animate-spin" />}
                        {autoActivo ? "Activa" : "Pausada"}
                      </button>
                    </div>
                    <p><span>Ganado este mes · neto</span><strong className="money-value text-[#286F50]">+{formatearMonto(c.rendimientosMes)}</strong></p>
                    {dia && (
                      <>
                        <p><span>Próximo día · estimado</span><strong className="text-[#286F50] money-value">+{formatearMonto(dia.neto)}</strong></p>
                        <p><span>Tasa anual ponderada</span><strong>{dia.tasaPonderada.toFixed(2)}%</strong></p>
                        <p><span>30 días · estimado neto</span><strong className="money-value">+{formatearMonto(treinta?.neto ?? 0)}</strong></p>
                      </>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className="finance-action !py-1.5" onClick={() => abrir("ajuste", c)}>Conciliar saldo</button>
                  <button type="button" className="finance-action !py-1.5" onClick={() => abrir("cuenta", c)}>Editar</button>
                  {cuentas.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Cerrar o eliminar ${c.nombre}`}
                      title="Cerrar o eliminar cuenta"
                      className="finance-action !py-1.5 !text-[#AA524A]"
                      onClick={() => {
                        setConciliarAlCerrar(true);
                        setCuentaACerrar(c);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                  {c.grupo_rendimiento && (
                    <button type="button" className="text-xs font-medium text-[#5E7165] hover:text-[#286F50] px-2 py-1.5 underline" onClick={() => abrir("rendimiento", c)}>
                      Interés manual
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {children}

      <div className="finance-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-bold flex gap-2 items-center"><ArrowRightLeft size={17} /> Mover dinero entre tus cuentas</h4>
            <p className="text-xs text-[#5E7165] mt-1">Aportar o retirar ahorro no cambia el dinero total que tienes.</p>
          </div>
          <button type="button" className="finance-action" onClick={() => abrir("traspaso")}>Registrar traspaso</button>
        </div>

        {eliminada && (
          <div role="status" className="mt-3 text-xs text-[#286F50]">
            Traspaso quitado.{" "}
            <button
              type="button"
              className="underline font-semibold"
              disabled={borrando}
              onClick={async () => {
                setBorrando(true);
                try {
                  await restaurarTransferencia(eliminada);
                  setEliminada(null);
                  onCambio({ texto: "Traspaso restaurado." });
                } catch (e) {
                  onCambio({ texto: e instanceof Error ? e.message : "No se pudo restaurar.", tipo: "error" });
                } finally {
                  setBorrando(false);
                }
              }}
            >
              Deshacer
            </button>
          </div>
        )}

        {!!transferencias.length && (
          <div className="mt-4 divide-y divide-[#DCE4DB]">
            {transferencias.map(t => (
              <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs" key={t.id}>
                <div>
                  <p className="font-semibold">
                    {nombres.get(t.cuenta_origen_id || "") || t.origen} → {nombres.get(t.cuenta_destino_id || "") || t.destino}
                  </p>
                  <p className="text-[#5E7165] mt-1">{formatearFechaCorta(t.fecha)}{t.descripcion ? ` · ${t.descripcion}` : ""}</p>
                </div>
                <div className="flex items-center gap-3">
                  <strong className="money-value">{formatearMonto(t.monto)}</strong>
                  <button type="button" className="underline" onClick={() => abrir("traspaso", t)}>Editar</button>
                  <button type="button" disabled={borrando} className="text-[#AA524A] underline" onClick={() => setTraspasoABorrar(t)}>Quitar</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {manana.length > 1 && (
        <p className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-4 text-xs leading-relaxed text-[#5E7165]">
          <TrendingUp size={15} className="inline mr-1.5" />
          Los apartados del mismo producto comparten los límites de tasa. Sus intereses y retenciones se calculan por separado y las fracciones de centavo se acumulan.
        </p>
      )}

      {cuentasArchivadas.length > 0 && (
        <details className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-4">
          <summary className="text-xs font-semibold text-[#5E7165] cursor-pointer">
            Cuentas cerradas ({cuentasArchivadas.length})
          </summary>
          <div className="mt-3 divide-y divide-[#DCE4DB]">
            {cuentasArchivadas.map(c => (
              <div key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-[#1C3028]">
                    {c.nombre}{c.banco ? ` · ${c.banco}` : ""}
                  </p>
                  <p className="text-[#5E7165]">
                    Saldo final: <span className="money-value">{formatearMonto(c.saldo)}</span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={restaurandoCuentaId === c.id}
                  onClick={() => manejarRestaurarCuenta(c)}
                  className="finance-action !min-h-9 !py-1.5 !text-xs"
                >
                  {restaurandoCuentaId === c.id ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                  Reactivar
                </button>
              </div>
            ))}
          </div>
        </details>
      )}

      <ChangeHistory onCambio={onCambio} />

      {modo && (
        <AccountOperation
          key={`${modo}-${editando?.id || "nuevo"}`}
          modo={modo}
          item={editando}
          cuentas={cuentas}
          onCerrar={() => setModo(null)}
          onCambio={onCambio}
        />
      )}

      {cuentaACerrar && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14251D]/45 backdrop-blur-sm p-0 sm:p-4"
          onClick={e => { if (e.target === e.currentTarget && !cerrandoCuenta) setCuentaACerrar(null); }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cerrar-cuenta-titulo"
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 border border-[#DCE4DB] shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="cerrar-cuenta-titulo" className="text-base font-bold text-[#1C3028]">
                  Cerrar cuenta “{cuentaACerrar.nombre}”
                </h3>
                <p className="text-xs text-[#5E7165] mt-1 leading-relaxed">
                  Si la cuenta no tiene movimientos se eliminará por completo. Si tiene historial, se archivará para conservar tus reportes anteriores y dejará de aparecer en tus cuentas activas.
                </p>
              </div>
              <button type="button" disabled={cerrandoCuenta} aria-label="Cerrar" onClick={() => setCuentaACerrar(null)}>
                <X size={20} />
              </button>
            </div>

            {Math.abs(cuentaACerrar.saldo) >= 0.01 && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-50 p-3.5 space-y-2.5 text-xs">
                <p className="font-semibold text-[#A66E31]">
                  Esta cuenta aún tiene un saldo de <span className="money-value">{formatearMonto(cuentaACerrar.saldo)}</span>.
                </p>
                <p className="text-[#6E5324]">
                  Si transferiste ese dinero a otra cuenta, registra primero el traspaso. Si prefieres cerrarla ya, podemos dejarla en $0.00 para que no siga sumando a tu saldo disponible.
                </p>
                <label className="flex items-center gap-2 font-semibold text-[#1C3028] pt-1">
                  <input
                    type="checkbox"
                    checked={conciliarAlCerrar}
                    onChange={e => setConciliarAlCerrar(e.target.checked)}
                  />
                  Conciliar saldo a $0.00 al cerrar
                </label>
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={cerrandoCuenta}
                onClick={() => setCuentaACerrar(null)}
                className="finance-action flex-1"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={cerrandoCuenta}
                onClick={confirmarCerrarCuenta}
                className="finance-action-primary !bg-[#AA524A] !border-[#AA524A] hover:!bg-[#914039] flex-1"
              >
                {cerrandoCuenta ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                {cerrandoCuenta ? "Cerrando…" : "Sí, cerrar cuenta"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        abierto={Boolean(traspasoABorrar)}
        titulo="Quitar traspaso"
        descripcion="¿Quitar este traspaso del historial? Podrás deshacerlo enseguida."
        confirmarTexto="Sí, quitar"
        variante="danger"
        cargando={borrando}
        onCancelar={() => setTraspasoABorrar(null)}
        onConfirmar={confirmarBorrarTraspaso}
      />
    </section>
  );
}

function AccountOperation({
  modo,
  item,
  cuentas,
  onCerrar,
  onCambio,
}: {
  modo: Modo;
  item: Transferencia | CuentaConSaldo | null;
  cuentas: CuentaConSaldo[];
  onCerrar: () => void;
  onCambio: Avisar;
}) {
  const cuenta = item && "codigo" in item ? item : null;
  const traspaso = item && "origen" in item ? item : null;
  const [origen, setOrigen] = useState(traspaso?.cuenta_origen_id || cuenta?.id || cuentas.find(c => c.codigo === "principal")?.id || cuentas[0]?.id || "");
  const [destino, setDestino] = useState(traspaso?.cuenta_destino_id || cuentas.find(c => c.tipo === "ahorro")?.id || "");
  const [monto, setMonto] = useState(traspaso ? String(traspaso.monto) : modo === "ajuste" && cuenta ? String(cuenta.saldo) : "");
  const [fecha, setFecha] = useState(traspaso?.fecha || hoyISOEnMexico());
  const [descripcion, setDescripcion] = useState(traspaso?.descripcion || "");
  const [soloNeto, setSoloNeto] = useState(false);
  const [retencion, setRetencion] = useState("");
  const [nombre, setNombre] = useState(cuenta?.nombre || "");
  const [tipo, setTipo] = useState<CuentaConSaldo["tipo"]>(cuenta?.tipo || "principal");
  const [banco, setBanco] = useState(cuenta?.banco || "");
  const [color, setColor] = useState(
    cuenta?.color || detectarBanco(cuenta?.banco, cuenta?.nombre)?.color || "#1F4B38",
  );
  const [ultimosCuatro, setUltimosCuatro] = useState(cuenta?.ultimos_cuatro || "");
  const [remunerada, setRemunerada] = useState(Boolean(cuenta?.grupo_rendimiento));
  const [autoRendimiento, setAutoRendimiento] = useState(cuenta?.rendimiento_automatico !== false);
  const [tasa, setTasa] = useState(String(cuenta?.tasa_anual || 0));
  const [impuesto, setImpuesto] = useState(String(cuenta?.retencion_anual || 0));
  const [limitePref, setLimitePref] = useState(String(cuenta?.limite_preferente ?? 25000));
  const [tasaExcedente, setTasaExcedente] = useState(String(cuenta?.tasa_excedente ?? cuenta?.tasa_anual ?? 0));
  const [limiteSegundo, setLimiteSegundo] = useState(String(cuenta?.limite_segundo_tramo ?? 1000000));
  const [tasaSuperior, setTasaSuperior] = useState(String(cuenta?.tasa_superior ?? cuenta?.tasa_anual ?? 0));
  const [verTramos, setVerTramos] = useState(false);
  const [desde, setDesde] = useState(cuenta?.rendimiento_desde || hoyISOEnMexico());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const solicitud = useRef(crypto.randomUUID());

  useEscapeKey(!guardando, onCerrar);

  const titulo =
    modo === "traspaso"
      ? traspaso ? "Editar traspaso" : "Registrar traspaso"
      : modo === "rendimiento"
        ? "Registrar interés manual"
        : modo === "ajuste"
          ? "Conciliar saldo real"
          : cuenta ? "Editar cuenta" : "Nueva cuenta";

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      if (modo !== "cuenta") {
        // Una tarjeta puede quedar en negativo: al conciliar sí se acepta un saldo menor a cero.
        const problema = modo === "ajuste"
          ? Number.isNaN(parsearMonto(monto)) ? "Escribe el saldo solo con números, por ejemplo 1,250.50." : null
          : errorDeMonto(monto) ?? (modo === "rendimiento" && !soloNeto ? errorDeMonto(retencion, { permitirCero: true }) : null);
        if (problema) throw new Error(problema);
      } else if (remunerada && ([tasa, impuesto, ...(verTramos ? [tasaExcedente, tasaSuperior] : [])].some(v => Number.isNaN(parsearTasa(v))) || (verTramos && [limitePref, limiteSegundo].some(v => Number.isNaN(parsearMonto(v)))))) {
        throw new Error("Revisa las tasas y los límites: usa solo números, por ejemplo 7.5 y 25,000.");
      }
      if (modo === "traspaso") {
        const a = cuentas.find(c => c.id === origen), b = cuentas.find(c => c.id === destino);
        if (!a || !b || a.id === b.id) throw new Error("Selecciona dos cuentas distintas.");
        const payload = {
          cuenta_origen_id: a.id,
          cuenta_destino_id: b.id,
          origen: a.metodo_pago,
          destino: b.metodo_pago,
          monto: parsearMonto(monto),
          descripcion,
          fecha,
          clave_solicitud: solicitud.current,
        };
        if (traspaso) await actualizarTransferencia(traspaso.id, payload);
        else await crearTransferencia(payload);
      } else if (modo === "rendimiento") {
        await registrarRendimiento({
          cuenta_id: origen,
          fecha,
          ...(soloNeto ? { neto: parsearMonto(monto) } : { bruto: parsearMonto(monto), retencion: parsearMonto(retencion) }),
          descripcion,
          clave_solicitud: solicitud.current,
        });
      } else if (modo === "ajuste") {
        await ajustarSaldoCuenta(origen, parsearMonto(monto), descripcion);
      } else {
        const tasaBase = parsearTasa(tasa);
        const digitos = tipo === "efectivo" ? null : (ultimosCuatro.replace(/\D/g, "").slice(0, 4) || null);
        if (tipo !== "efectivo" && ultimosCuatro.trim() && (!digitos || digitos.length !== 4)) {
          throw new Error("Escribe los últimos 4 dígitos o déjalo vacío.");
        }
        await guardarCuenta({
          id: cuenta?.id,
          nombre,
          tipo,
          banco: tipo === "efectivo" ? null : banco,
          color,
          ultimos_cuatro: digitos,
          remunerada,
          rendimiento_desde: desde,
          rendimiento_automatico: autoRendimiento,
          tasa_anual: tasaBase,
          retencion_anual: parsearTasa(impuesto),
          ...(verTramos
            ? {
                limite_preferente: parsearMonto(limitePref),
                tasa_excedente: parsearTasa(tasaExcedente),
                limite_segundo_tramo: parsearMonto(limiteSegundo),
                tasa_superior: parsearTasa(tasaSuperior),
              }
            : {}),
          plan: cuenta?.plan,
        });
      }
      onCambio({ texto: "Guardado. Tus saldos ya están actualizados.", tipo: "success" });
      onCerrar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  }

  const selector = (valor: string, cambiar: (s: string) => void, label: string, lista = cuentas) => (
    <label className="space-y-1 block text-xs font-medium">
      {label}
      <select required value={valor} onChange={e => cambiar(e.target.value)} className={campo}>
        {lista.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
    </label>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14251D]/45 p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget && !guardando) onCerrar(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="operacion-cuenta-titulo"
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 max-h-[90dvh] overflow-y-auto overflow-x-hidden border border-[#DCE4DB]"
      >
        <div className="flex justify-between items-center gap-3">
          <h3 id="operacion-cuenta-titulo" className="font-bold">{titulo}</h3>
          <button type="button" disabled={guardando} aria-label="Cerrar" onClick={onCerrar}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={guardar} className="mt-5 space-y-4">
          {modo === "cuenta" ? (
            <>
              {/* Vista previa en vivo de la tarjeta/cuenta */}
              <div
                className="rounded-2xl p-4 text-white shadow-sm"
                style={{
                  background: gradienteTarjeta(
                    color,
                    tipo === "efectivo" ? null : detectarBanco(banco, nombre),
                    tipo === "efectivo",
                  ),
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BankLogo bank={banco} fallbackName={nombre} esEfectivo={tipo === "efectivo"} size="sm" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-white/75 font-semibold truncate">
                        {tipo === "efectivo" ? "Dinero físico" : banco.trim() || "Tarjeta / Banco"}
                      </p>
                      <p className="font-bold text-sm truncate mt-0.5">{nombre.trim() || "Nombre de tu cuenta"}</p>
                    </div>
                  </div>
                  {tipo !== "efectivo" && (
                    <span className="shrink-0 text-[11px] font-mono bg-white/15 px-2 py-0.5 rounded-lg">
                      {ultimosCuatro ? `•••• ${ultimosCuatro}` : tipo === "ahorro" ? "AHORRO" : "DÉBITO"}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-medium min-w-0">
                  Nombre
                  <input required maxLength={80} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Ej. BBVA Nómina, Nu Débito…" className={campo} />
                </label>
                <label className="block text-xs font-medium min-w-0">
                  Uso
                  <select value={tipo} onChange={e => setTipo(e.target.value as typeof tipo)} className={campo}>
                    <option value="principal">Disponible para gastar (débito)</option>
                    <option value="ahorro">Ahorro e inversión</option>
                    <option value="efectivo">Efectivo</option>
                  </select>
                </label>
              </div>

              {tipo !== "efectivo" && (
                <>
                  <BankBrandPicker
                    value={banco}
                    onSelect={marca => {
                      if (!marca) {
                        setBanco("");
                        return;
                      }
                      setBanco(marca.name);
                      setColor(marca.color);
                      if (!nombre.trim()) setNombre(tipo === "ahorro" ? `Ahorro ${marca.name}` : marca.name);
                    }}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-medium min-w-0">
                      Banco o institución
                      <input
                        value={banco}
                        onChange={e => {
                          const val = e.target.value;
                          setBanco(val);
                          const detectado = detectarBanco(val);
                          if (detectado) setColor(detectado.color);
                        }}
                        className={campo}
                        placeholder="Ej. BBVA, Nu, Santander…"
                      />
                    </label>
                    <label className="block text-xs font-medium min-w-0">
                      Últimos 4 dígitos (opcional)
                      <input
                        inputMode="numeric"
                        maxLength={4}
                        value={ultimosCuatro}
                        onChange={e => setUltimosCuatro(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        placeholder="4321"
                        className={campo}
                      />
                    </label>
                  </div>
                </>
              )}

              <div>
                <span className="block text-xs font-medium text-[#5E7165] mb-2">Color de la tarjeta</span>
                <div className="flex flex-wrap items-center gap-2">
                  {PALETA_COLORES_TARJETA.map(opcion => (
                    <button
                      key={opcion.hex}
                      type="button"
                      aria-label={opcion.label}
                      aria-pressed={color.toLowerCase() === opcion.hex.toLowerCase()}
                      onClick={() => setColor(opcion.hex)}
                      className={`h-8 w-8 rounded-xl border-2 transition-transform ${
                        color.toLowerCase() === opcion.hex.toLowerCase()
                          ? "border-[#1C3028] scale-105 ring-2 ring-[#286F50]/30"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: opcion.hex }}
                    />
                  ))}
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-2.5 py-1 text-[11px] font-medium text-[#5E7165] cursor-pointer">
                    <span>Otro</span>
                    <input
                      type="color"
                      aria-label="Elegir color personalizado"
                      value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#1F4B38"}
                      onChange={e => setColor(e.target.value)}
                      className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                  </label>
                </div>
              </div>

              <label className="flex gap-2 items-center text-sm">
                <input type="checkbox" checked={remunerada} onChange={e => setRemunerada(e.target.checked)} />
                Genera rendimientos
              </label>
              {remunerada && (
                <>
                  <label className="flex gap-2 items-center text-xs text-[#475C50]">
                    <input type="checkbox" checked={autoRendimiento} onChange={e => setAutoRendimiento(e.target.checked)} />
                    Acreditar rendimientos diarios automáticamente
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs font-medium min-w-0">
                      Tasa anual %
                      <input required inputMode="decimal" value={tasa} onChange={e => setTasa(e.target.value)} className={campo} />
                    </label>
                    <label className="text-xs font-medium min-w-0">
                      Retención anual %
                      <input required inputMode="decimal" value={impuesto} onChange={e => setImpuesto(e.target.value)} className={campo} />
                    </label>
                  </div>
                  <label className="block text-xs font-medium">
                    Genera rendimientos desde
                    <input required type="date" value={desde} onChange={e => setDesde(e.target.value)} className={campo} />
                  </label>

                  <button
                    type="button"
                    onClick={() => setVerTramos(v => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#286F50]"
                  >
                    Tramos y límites avanzados
                    <ChevronDown size={14} className={`transition-transform ${verTramos ? "rotate-180" : ""}`} />
                  </button>
                  {verTramos && (
                    <div className="rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="text-xs font-medium min-w-0">
                        Límite preferente MXN
                        <input inputMode="decimal" value={limitePref} onChange={e => setLimitePref(e.target.value)} className={campo} />
                      </label>
                      <label className="text-xs font-medium min-w-0">
                        Tasa excedente %
                        <input inputMode="decimal" value={tasaExcedente} onChange={e => setTasaExcedente(e.target.value)} className={campo} />
                      </label>
                      <label className="text-xs font-medium min-w-0">
                        Segundo tramo MXN
                        <input inputMode="decimal" value={limiteSegundo} onChange={e => setLimiteSegundo(e.target.value)} className={campo} />
                      </label>
                      <label className="text-xs font-medium min-w-0">
                        Tasa superior %
                        <input inputMode="decimal" value={tasaSuperior} onChange={e => setTasaSuperior(e.target.value)} className={campo} />
                      </label>
                    </div>
                  )}
                  <p className="text-xs text-[#5E7165]">Si comparte producto con otros apartados, las tasas y límites se sincronizan entre todos.</p>
                </>
              )}
            </>
          ) : (
            <>
              {selector(origen, setOrigen, modo === "traspaso" ? "Cuenta de origen" : "Cuenta", modo === "rendimiento" ? cuentas.filter(c => c.grupo_rendimiento) : cuentas)}
              {modo === "traspaso" && selector(destino, setDestino, "Cuenta de destino")}
              <label className="block text-xs font-medium">
                {modo === "rendimiento"
                  ? soloNeto ? "Interés neto recibido" : "Interés bruto"
                  : modo === "ajuste" ? "Saldo que realmente tienes" : "Importe"}
                <input required inputMode="decimal" value={monto} onChange={e => setMonto(e.target.value)} className={campo} placeholder="0.00" />
              </label>
              {modo === "rendimiento" && (
                <>
                  <label className="flex gap-2 items-center text-xs">
                    <input type="checkbox" checked={soloNeto} onChange={e => setSoloNeto(e.target.checked)} />
                    Solo conozco el neto recibido
                  </label>
                  {!soloNeto && (
                    <label className="block text-xs font-medium">
                      Impuesto retenido
                      <input required inputMode="decimal" value={retencion} onChange={e => setRetencion(e.target.value)} placeholder="0.00" className={campo} />
                    </label>
                  )}
                  <p className="text-xs text-[#5E7165]">Un abono manual reancla el cálculo automático a partir de esta fecha.</p>
                </>
              )}
              {modo !== "ajuste" && (
                <label className="block text-xs font-medium">
                  Fecha
                  <input required type="date" value={fecha} onChange={e => setFecha(e.target.value)} className={campo} />
                </label>
              )}
              <label className="block text-xs font-medium">
                {modo === "ajuste" ? "Motivo de la diferencia" : "Descripción (opcional)"}
                <input required={modo === "ajuste"} value={descripcion} onChange={e => setDescripcion(e.target.value)} className={campo} maxLength={500} />
              </label>
              {modo === "ajuste" && (
                <p className="text-xs text-[#5E7165]">La diferencia se guardará como conciliación de hoy y reancla los rendimientos automáticos.</p>
              )}
            </>
          )}

          {error && <p role="alert" className="text-sm text-[#AA524A] rounded-xl bg-[#FCF0ED] p-3">{error}</p>}
          <button type="submit" disabled={guardando} className="finance-action-primary w-full">
            {guardando ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            {guardando ? "Guardando…" : "Guardar"}
          </button>
        </form>
      </div>
    </div>
  );
}
