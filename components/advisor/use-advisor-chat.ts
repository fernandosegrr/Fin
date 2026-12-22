"use client";

import { useEffect, useRef, useState } from "react";
import {
  borrarHistorialAsesor,
  eliminarNotaMemoriaAsesor,
  obtenerHistorialAsesor,
  obtenerNotasMemoriaAsesor,
  type NotaMemoriaAsesor,
} from "@/app/dashboard/asesor-actions";
import { consultarAsesor } from "@/lib/advisor/transport";
import { capitalizarPrimeraLetra } from "@/lib/format";
import { nombreDelMes } from "@/lib/dates";
import type { MensajeAsesor } from "@/lib/types";

export type MensajeUI = MensajeAsesor & {
  esError?: boolean;
  datosModificados?: boolean;
  reintentoTexto?: string;
};

export const MAX_CARACTERES = 4000;

export function useAdvisorChat(anio: number, mes: number, onDatosCambiados?: () => void, activo = true) {
  const [mensajes, setMensajes] = useState<MensajeUI[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [intentoCarga, setIntentoCarga] = useState(0);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [estadoRespuesta, setEstadoRespuesta] = useState("");
  const [borrando, setBorrando] = useState(false);

  const [notasMemoria, setNotasMemoria] = useState<NotaMemoriaAsesor[]>([]);
  const [cargandoNotas, setCargandoNotas] = useState(false);
  const [errorNotas, setErrorNotas] = useState<string | null>(null);
  const [eliminandoNotaId, setEliminandoNotaId] = useState<string | null>(null);

  const finRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const alFinalRef = useRef(true);
  const [mostrarIrAlFinal, setMostrarIrAlFinal] = useState(false);
  const [cargandoAnteriores, setCargandoAnteriores] = useState(false);
  const [hayAnteriores, setHayAnteriores] = useState(false);
  const cursorRef = useRef<{ creado_en: string; id: string } | null>(null);
  const solicitudRef = useRef<{ texto: string; id: string } | null>(null);
  const enviandoRef = useRef(false);

  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    setErrorCarga(null);
    obtenerHistorialAsesor()
      .then((resultado) => {
        if (cancelado) return;
        if (resultado.ok) {
          setMensajes(resultado.mensajes);
          setHayAnteriores(Boolean(resultado.hayMas));
          cursorRef.current = resultado.cursorAnterior ?? null;
          alFinalRef.current = true;
        } else {
          setErrorCarga(resultado.error);
        }
      })
      .catch((err) => {
        if (!cancelado) setErrorCarga(err instanceof Error ? err.message : "No se pudo cargar el historial.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [intentoCarga]);

  useEffect(() => {
    if (!activo || !alFinalRef.current || cargandoAnteriores) return;
    const id = requestAnimationFrame(() => {
      const el = listaRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(id);
  }, [mensajes.length, enviando, activo, cargandoAnteriores]);

  useEffect(() => {
    if (!activo) return;
    document.documentElement.classList.add("advisor-open");
    window.scrollTo({ top: 0 });
    const viewport = window.visualViewport;
    let altoSinTeclado = viewport?.height ?? window.innerHeight;
    function ajustarViewport() {
      const el = panelRef.current;
      if (!el) return;
      const alto = viewport?.height ?? window.innerHeight;
      const entradaActiva =
        el.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || "");
      if (!entradaActiva) altoSinTeclado = Math.max(altoSinTeclado, alto);
      // resizes-content también reduce innerHeight: comparar sólo esas dos
      // alturas no detecta el teclado en Chrome. Conservar la altura sin foco.
      const teclado = Boolean(
        entradaActiva && (altoSinTeclado - alto > 120 || (viewport && viewport.height < window.innerHeight * 0.78)),
      );
      document.documentElement.classList.toggle("advisor-keyboard-open", teclado);
      document.documentElement.style.setProperty("--advisor-viewport-height", `${alto}px`);
      const top = el.getBoundingClientRect().top - (viewport?.offsetTop ?? 0);
      const nav = !teclado && window.innerWidth < 1024 ? 86 : 20;
      el.style.maxHeight = `${Math.max(180, alto - Math.max(0, top) - nav)}px`;
    }
    ajustarViewport();
    const panel = panelRef.current;
    const ajustarFoco = () => requestAnimationFrame(ajustarViewport);
    panel?.addEventListener("focusin", ajustarFoco);
    panel?.addEventListener("focusout", ajustarFoco);
    viewport?.addEventListener("resize", ajustarViewport);
    viewport?.addEventListener("scroll", ajustarViewport);
    window.addEventListener("resize", ajustarViewport);
    return () => {
      viewport?.removeEventListener("resize", ajustarViewport);
      viewport?.removeEventListener("scroll", ajustarViewport);
      panel?.removeEventListener("focusin", ajustarFoco);
      panel?.removeEventListener("focusout", ajustarFoco);
      window.removeEventListener("resize", ajustarViewport);
      document.documentElement.classList.remove("advisor-keyboard-open");
      document.documentElement.classList.remove("advisor-open");
      document.documentElement.style.removeProperty("--advisor-viewport-height");
    };
  }, [activo]);

  function alDesplazarLista() {
    const el = listaRef.current;
    if (!el) return;
    alFinalRef.current = el.scrollHeight - el.clientHeight - el.scrollTop < 80;
    setMostrarIrAlFinal(!alFinalRef.current);
  }

  function irAlFinal() {
    alFinalRef.current = true;
    setMostrarIrAlFinal(false);
    if (listaRef.current) listaRef.current.scrollTop = listaRef.current.scrollHeight;
  }

  async function cargarAnteriores() {
    if (cargandoAnteriores || !cursorRef.current) return;
    const altoAnterior = listaRef.current?.scrollHeight ?? 0;
    const posicionAnterior = listaRef.current?.scrollTop ?? 0;
    alFinalRef.current = false;
    setCargandoAnteriores(true);
    try {
      const r = await obtenerHistorialAsesor(cursorRef.current);
      if (!r.ok) throw new Error(r.error);
      cursorRef.current = r.cursorAnterior ?? null;
      setHayAnteriores(Boolean(r.hayMas));
      setMensajes((prev) => [...r.mensajes.filter((m) => !prev.some((p) => p.id === m.id)), ...prev]);
      requestAnimationFrame(() => {
        const el = listaRef.current;
        if (el) el.scrollTop = posicionAnterior + el.scrollHeight - altoAnterior;
      });
    } catch (e) {
      agregarError(e instanceof Error ? e.message : "No se pudo cargar el historial anterior.");
    } finally {
      setCargandoAnteriores(false);
    }
  }

  function ajustarAlturaTextarea() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }

  function agregarError(mensaje: string, reintentoTexto?: string) {
    setMensajes((prev) => [
      ...prev,
      {
        id: `error-${Date.now()}`,
        rol: "asistente",
        contenido: mensaje,
        creado_en: new Date().toISOString(),
        esError: true,
        reintentoTexto,
      },
    ]);
  }

  function enviarMensaje(contenidoForzado?: string, esReintento = false) {
    const contenidoEnviar = (contenidoForzado ?? texto).trim();
    if (!contenidoEnviar || cargando || errorCarga || enviandoRef.current) return;
    if (contenidoEnviar.length > MAX_CARACTERES) return;

    const mensajeUsuario: MensajeUI = {
      id: `local-${Date.now()}`,
      rol: "usuario",
      contenido: contenidoEnviar,
      creado_en: new Date().toISOString(),
    };

    enviandoRef.current = true;
    alFinalRef.current = true;
    if (!solicitudRef.current || solicitudRef.current.texto !== contenidoEnviar) {
      solicitudRef.current = { texto: contenidoEnviar, id: crypto.randomUUID() };
    }
    if (!esReintento || texto.trim() === contenidoEnviar) {
      setTexto("");
    }
    setEnviando(true);
    setEstadoRespuesta("Consultando tus movimientos…");

    setMensajes((prev) => {
      // Al reintentar un mensaje fallido, quita la burbuja de error anterior y evita duplicar el mensaje del usuario.
      const sinErrorFinal = prev.length > 0 && prev[prev.length - 1].esError ? prev.slice(0, -1) : prev;
      const ultimo = sinErrorFinal[sinErrorFinal.length - 1];
      if (ultimo && ultimo.rol === "usuario" && ultimo.contenido === contenidoEnviar) {
        return sinErrorFinal;
      }
      return [...sinErrorFinal, mensajeUsuario];
    });

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    });

    consultarAsesor(contenidoEnviar, anio, mes, solicitudRef.current.id, setEstadoRespuesta)
      .then((resultado) => {
        if (resultado.ok) {
          solicitudRef.current = null;
          setMensajes((prev) => [
            ...prev,
            { ...resultado.mensajeAsistente, datosModificados: Boolean(resultado.datosModificados) },
          ]);
          if (resultado.datosModificados) {
            onDatosCambiados?.();
          }
        } else {
          agregarError(resultado.error, resultado.datosModificados ? undefined : contenidoEnviar);
          if (resultado.datosModificados) onDatosCambiados?.();
          else setTexto((prev) => prev || contenidoEnviar);
        }
      })
      .catch((err: unknown) => {
        agregarError(err instanceof Error ? err.message : "No se pudo obtener respuesta.", contenidoEnviar);
        setTexto((prev) => prev || contenidoEnviar);
      })
      .finally(() => {
        enviandoRef.current = false;
        setEnviando(false);
      });
  }

  function manejarSubmit(e: React.FormEvent) {
    e.preventDefault();
    enviarMensaje();
  }

  function manejarTeclaTextarea(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      enviarMensaje();
    }
  }

  async function borrarConversacion() {
    if (enviando || borrando) return;
    setBorrando(true);
    try {
      const resultado = await borrarHistorialAsesor();
      if (resultado.ok) {
        setMensajes([]);
        setHayAnteriores(false);
        cursorRef.current = null;
        solicitudRef.current = null;
      } else {
        agregarError(resultado.error);
      }
    } catch (err) {
      agregarError(err instanceof Error ? err.message : "No se pudo borrar la conversación.");
    } finally {
      setBorrando(false);
    }
  }

  async function cargarNotasMemoria() {
    setCargandoNotas(true);
    setErrorNotas(null);
    try {
      const res = await obtenerNotasMemoriaAsesor();
      if (res.ok) setNotasMemoria(res.notas);
      else setErrorNotas(res.error);
    } catch (err) {
      setErrorNotas(err instanceof Error ? err.message : "No se pudo cargar la memoria.");
    } finally {
      setCargandoNotas(false);
    }
  }

  async function eliminarNota(id: string) {
    if (eliminandoNotaId) return;
    setEliminandoNotaId(id);
    setErrorNotas(null);
    try {
      const res = await eliminarNotaMemoriaAsesor(id);
      if (res.ok) {
        setNotasMemoria((prev) => prev.filter((n) => n.id !== id));
      } else {
        setErrorNotas(res.error);
      }
    } catch (err) {
      setErrorNotas(err instanceof Error ? err.message : "No se pudo eliminar la nota.");
    } finally {
      setEliminandoNotaId(null);
    }
  }

  const nombreMes = capitalizarPrimeraLetra(nombreDelMes(anio, mes));
  const cercaDelLimite = texto.length > MAX_CARACTERES - 400;

  return {
    mensajes,
    cargando,
    errorCarga,
    texto,
    setTexto,
    enviando,
    borrando,
    finRef,
    textareaRef,
    listaRef,
    panelRef,
    alDesplazarLista,
    mostrarIrAlFinal,
    irAlFinal,
    hayAnteriores,
    cargarAnteriores,
    cargandoAnteriores,
    estadoRespuesta,
    enviarMensaje,
    ajustarAlturaTextarea,
    manejarSubmit,
    manejarTeclaTextarea,
    borrarConversacion,
    nombreMes,
    cercaDelLimite,
    reintentarCarga: () => setIntentoCarga((n) => n + 1),
    notasMemoria,
    cargandoNotas,
    errorNotas,
    eliminandoNotaId,
    cargarNotasMemoria,
    eliminarNota,
  };
}
