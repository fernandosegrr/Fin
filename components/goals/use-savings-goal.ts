"use client";

import { useState } from "react";
import { errorDeMonto, parsearMonto, redondearMonto } from "@/lib/format";
import { useEscapeKey } from "@/lib/use-escape-key";
import { eliminarMetaAhorro, guardarMetaAhorro } from "@/app/dashboard/actions";
import type { CuentaConSaldo } from "@/lib/finance/types";
import type { MetaAhorro } from "@/lib/types";

interface Options {
  meta: MetaAhorro | null;
  saldoActual: number;
  cuentas?: CuentaConSaldo[];
  onCambio: (mensajeToast?: { texto: string; tipo?: "success" | "error" | "info" }) => void;
}

export function useSavingsGoal({ meta, saldoActual, cuentas = [], onCambio }: Options) {
  const [modalAbierto, setModalAbierto] = useState(false);
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  const [nombre, setNombre] = useState(meta?.nombre ?? "");
  const [montoTexto, setMontoTexto] = useState(meta ? String(meta.monto_objetivo) : "");
  const [fecha, setFecha] = useState(meta?.fecha_limite ?? "");
  const [cuentaId, setCuentaId] = useState(meta?.cuenta_id ?? "");
  const [guardando, setGuardando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(modalAbierto && !confirmarBorrar, () => setModalAbierto(false));

  function abrir() {
    setNombre(meta?.nombre ?? "");
    setMontoTexto(meta ? String(meta.monto_objetivo) : "");
    setFecha(meta?.fecha_limite ?? "");
    setCuentaId(meta?.cuenta_id ?? "");
    setError(null);
    setModalAbierto(true);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const problema = errorDeMonto(montoTexto);
    if (problema) {
      setError(problema);
      return;
    }
    const monto = parsearMonto(montoTexto);
    setGuardando(true);
    setError(null);
    try {
      const resultado = await guardarMetaAhorro({
        nombre,
        monto_objetivo: monto,
        fecha_limite: fecha || null,
        cuenta_id: cuentaId || null,
      });
      if (!resultado.ok) {
        setError(resultado.error);
        return;
      }
      setModalAbierto(false);
      onCambio({ texto: "Meta de ahorro guardada.", tipo: "success" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la meta.");
    } finally {
      setGuardando(false);
    }
  }

  async function borrar() {
    setBorrando(true);
    try {
      await eliminarMetaAhorro();
      setConfirmarBorrar(false);
      onCambio({ texto: "Meta de ahorro eliminada.", tipo: "info" });
    } catch (err) {
      onCambio({
        texto: err instanceof Error ? err.message : "No se pudo eliminar la meta.",
        tipo: "error",
      });
      setConfirmarBorrar(false);
    } finally {
      setBorrando(false);
    }
  }

  const cuentaVinculada = meta?.cuenta_id
    ? cuentas.find(c => c.id === meta.cuenta_id && !c.archivada)
    : null;
  const saldoMedido = cuentaVinculada ? cuentaVinculada.saldo : saldoActual;
  const objetivo = meta?.monto_objetivo ?? 0;
  const porcentaje = objetivo > 0 ? Math.min(100, Math.round((Math.max(0, saldoMedido) / objetivo) * 100)) : 0;
  const restante = redondearMonto(objetivo - saldoMedido);

  return {
    modalAbierto, setModalAbierto, confirmarBorrar, setConfirmarBorrar, borrando,
    nombre, setNombre, montoTexto, setMontoTexto, fecha, setFecha, cuentaId, setCuentaId,
    guardando, error, abrir, guardar, borrar, objetivo, porcentaje, restante,
    saldoMedido, cuentaVinculada,
  };
}
