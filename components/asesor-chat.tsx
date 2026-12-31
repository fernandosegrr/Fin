"use client";

import { useEffect, useState } from "react";
import {
  ArrowDown,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  Eraser,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { nombreDelMes } from "@/lib/dates";
import { GlowButton } from "@/components/react-bits/GlowButton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { AdvisorMarkdown } from "./advisor/advisor-markdown";
import { MAX_CARACTERES, useAdvisorChat } from "./advisor/use-advisor-chat";

interface Props {
  /** Mes que el usuario tiene abierto en el dashboard: el asesor razona sobre ESE mes, no sobre el de hoy. */
  anio: number;
  mes: number;
  onDatosCambiados?: () => void;
  activo?: boolean;
}

const SUGERENCIAS = [
  "¿Cuánto y cuándo debo pagar mi tarjeta de crédito para no generar intereses?",
  "¿Cuánto puedo gastar esta semana considerando mis pagos pendientes?",
  "Compara mis gastos de este mes contra el mes pasado",
  "Anota $150 de comida con mi tarjeta de crédito",
];

function formatearFechaCorta(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";
  return fecha.toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

export function AsesorChat({ anio, mes, onDatosCambiados, activo = true }: Props) {
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  const [memoriaAbierta, setMemoriaAbierta] = useState(false);
  const [ideasAbiertas, setIdeasAbiertas] = useState(false);
  const [copiadoId, setCopiadoId] = useState<string | null>(null);

  const {
    mensajes,
    cargando,
    errorCarga,
    texto,
    setTexto,
    enviando,
    borrando,
    finRef,
    textareaRef,
    enviarMensaje,
    ajustarAlturaTextarea,
    manejarSubmit,
    manejarTeclaTextarea,
    borrarConversacion,
    nombreMes,
    cercaDelLimite,
    reintentarCarga,
    listaRef,
    panelRef,
    alDesplazarLista,
    mostrarIrAlFinal,
    irAlFinal,
    hayAnteriores,
    cargarAnteriores,
    cargandoAnteriores,
    estadoRespuesta,
    notasMemoria,
    cargandoNotas,
    errorNotas,
    eliminandoNotaId,
    cargarNotasMemoria,
    eliminarNota,
  } = useAdvisorChat(anio, mes, onDatosCambiados, activo);

  useEffect(() => {
    if (!memoriaAbierta) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMemoriaAbierta(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [memoriaAbierta]);

  function abrirMemoria() {
    setMemoriaAbierta(true);
    void cargarNotasMemoria();
  }

  async function copiarRespuesta(id: string, contenido: string) {
    try {
      await navigator.clipboard?.writeText(contenido);
      setCopiadoId(id);
      window.setTimeout(() => {
        setCopiadoId((actual) => (actual === id ? null : actual));
      }, 2000);
    } catch {
      /* Portapapeles no disponible en este contexto. */
    }
  }

  return (
    <div
      ref={panelRef}
      className="advisor-panel relative rounded-3xl border border-[#DCE4DB] bg-white shadow-2xl shadow-black/5 overflow-hidden flex flex-col"
    >
      <div className="advisor-heading px-4 sm:px-6 py-4 border-b border-[#DCE4DB] flex items-center gap-3 bg-[#F4F7F2]">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E7F1E8] border border-[#D0E1D1] text-[#286F50] shrink-0">
          <Bot className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-sm sm:text-base font-black text-[#1C3028] flex items-center gap-1.5">
              Asesor <span className="font-semibold text-[#7A897D] text-xs capitalize">· {nombreMes}</span>
            </h1>
            <span className="advisor-context-badge inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-[#286F50]">
              Con tus movimientos
            </span>
          </div>
          <p className="text-[11px] text-[#5E7165]">
            Pregunta sobre tus finanzas, gestiona pagos o registra movimientos.
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={abrirMemoria}
            title="Memoria del asesor"
            aria-label="Ver memoria del asesor"
            className="icon-button text-[#5E7165] hover:text-[#286F50] hover:bg-emerald-500/10 transition-colors"
          >
            <Brain className="h-4 w-4" />
          </button>

          {mensajes.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmarBorrar(true)}
              disabled={enviando || borrando}
              title="Borrar conversación"
              aria-label="Borrar conversación"
              className="icon-button text-[#5E7165] hover:text-[#AA524A] hover:bg-rose-500/10 disabled:opacity-40 transition-colors"
            >
              {borrando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eraser className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      <div
        ref={listaRef}
        onScroll={alDesplazarLista}
        role="log"
        aria-label="Conversación con el asesor"
        aria-live="polite"
        className="advisor-messages px-3 sm:px-6 py-5 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain flex-1 min-h-0 min-w-0 max-w-full"
      >
        {hayAnteriores && (
          <button type="button" onClick={cargarAnteriores} disabled={cargandoAnteriores} className="finance-action w-full">
            {cargandoAnteriores ? "Cargando…" : "Ver mensajes anteriores"}
          </button>
        )}

        {cargando && (
          <div className="space-y-3">
            <div className="h-14 w-2/3 rounded-2xl bg-[#E8EEE7] animate-pulse border border-[#DCE4DB]" />
            <div className="h-14 w-3/4 rounded-2xl bg-[#EFF3EE] animate-pulse ml-auto border border-[#DCE4DB]" />
          </div>
        )}

        {!cargando && errorCarga && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/20 p-4 text-center">
            <p className="text-xs text-[#AA524A] mb-2">{errorCarga}</p>
            <button type="button" onClick={reintentarCarga} className="text-xs font-bold text-[#AA524A] hover:underline">
              Reintentar
            </button>
          </div>
        )}

        {!cargando && !errorCarga && mensajes.length === 0 && !enviando && (
          <div className="text-center py-8 sm:py-12">
            <div className="inline-flex h-14 w-14 items-center justify-center rounded-3xl bg-emerald-500/10 border border-emerald-500/20 text-[#286F50] mb-4 shadow-lg shadow-emerald-500/10">
              <Sparkles className="h-7 w-7" />
            </div>
            <h3 className="text-xl sm:text-2xl font-black tracking-tight text-[#1C3028] mb-2">
              Tu copiloto financiero inteligente
            </h3>
            <p className="text-xs text-[#5E7165] max-w-md mx-auto mb-5 leading-relaxed">
              Pregúntame qué compraste cualquier día, compara meses, revisa rendimientos automáticos, marca pagos fijos o registra movimientos de {nombreDelMes(anio, mes)}.
            </p>
            <div className="flex flex-wrap justify-center gap-2 max-w-lg mx-auto">
              {SUGERENCIAS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => enviarMensaje(s)}
                  className="max-w-full text-left rounded-2xl border border-[#DCE4DB] bg-[#F7F9F5] px-3.5 py-2 text-xs font-semibold text-[#475C50] hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-[#286F50] transition-all shadow-sm"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {!cargando &&
          !errorCarga &&
          mensajes.map((m) => (
            <div key={m.id} className={`flex min-w-0 max-w-full ${m.rol === "usuario" ? "justify-end" : "justify-start"}`}>
              <div
                className={`min-w-0 max-w-[94%] sm:max-w-[85%] overflow-hidden break-words [overflow-wrap:anywhere] rounded-2xl px-3.5 sm:px-4 py-3 text-sm leading-relaxed ${
                  m.rol === "usuario"
                    ? "bg-[#286F50] text-white font-normal"
                    : m.esError
                      ? "bg-rose-500/10 border border-rose-500/20 text-[#AA524A]"
                      : "bg-[#F7F9F5] border border-[#DCE4DB] text-[#263D33] shadow-sm"
                }`}
              >
                {m.rol === "usuario" || m.esError ? (
                  <div className="min-w-0">
                    <span className="whitespace-pre-wrap break-words">{m.contenido}</span>
                    {m.esError && m.reintentoTexto && (
                      <div className="mt-2.5 flex justify-end">
                        <button
                          type="button"
                          disabled={enviando}
                          onClick={() => enviarMensaje(m.reintentoTexto, true)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 px-3 py-1.5 text-xs font-bold text-[#AA524A] transition-colors disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Reintentar
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="min-w-0 max-w-full">
                    <AdvisorMarkdown content={m.contenido} />
                    <div className="mt-2 pt-1.5 border-t border-[#DCE4DB]/60 flex items-center justify-between gap-2 text-[11px] text-[#7A897D]">
                      <div className="flex items-center gap-1.5">
                        {m.datosModificados && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-[#286F50]">
                            <CheckCircle2 className="h-3 w-3" /> Datos actualizados
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void copiarRespuesta(m.id, m.contenido)}
                        aria-label="Copiar respuesta"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-[#E8EEE7] hover:text-[#1C3028] transition-colors"
                      >
                        {copiadoId === m.id ? (
                          <>
                            <Check className="h-3 w-3 text-[#286F50]" />
                            <span className="text-[#286F50] font-semibold">Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

        {enviando && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-sm bg-[#F7F9F5] border border-[#DCE4DB] text-[#5E7165]">
              <span className="flex items-center gap-2 font-medium">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#286F50]" /> {estadoRespuesta || "Analizando tus datos…"}
              </span>
            </div>
          </div>
        )}

        <div ref={finRef} />
      </div>

      {mostrarIrAlFinal && (
        <button
          type="button"
          onClick={irAlFinal}
          className="advisor-scroll-btn absolute right-5 bottom-24 rounded-full border border-[#DCE4DB] bg-white p-2.5 shadow-lg text-[#286F50]"
          aria-label="Ir al último mensaje"
        >
          <ArrowDown size={19} />
        </button>
      )}

      {ideasAbiertas && mensajes.length > 0 && !enviando && (
        <div className="shrink-0 px-4 sm:px-6 pt-2.5 pb-1 border-t border-[#DCE4DB] bg-[#F7F9F5] flex flex-wrap gap-1.5">
          {SUGERENCIAS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setIdeasAbiertas(false);
                enviarMensaje(s);
              }}
              className="rounded-full border border-[#DCE4DB] bg-white px-3 py-1 text-[11px] font-semibold text-[#475C50] hover:border-emerald-400/40 hover:text-[#286F50] transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={manejarSubmit}
        className="shrink-0 px-4 sm:px-6 py-3.5 border-t border-[#DCE4DB] bg-[#F7F9F5] flex items-end gap-2"
      >
        {mensajes.length > 0 && (
          <button
            type="button"
            onClick={() => setIdeasAbiertas((v) => !v)}
            title="Ideas de preguntas"
            aria-label="Mostrar ideas de preguntas"
            aria-expanded={ideasAbiertas}
            className={`icon-button shrink-0 transition-colors ${
              ideasAbiertas
                ? "bg-[#E7F1E8] text-[#286F50]"
                : "text-[#5E7165] hover:text-[#286F50] hover:bg-emerald-500/10"
            }`}
          >
            <Sparkles className="h-4 w-4" />
          </button>
        )}
        <div className="flex-1 min-w-0 rounded-2xl bg-white border border-[#DCE4DB] px-3.5 py-2.5 focus-within:border-emerald-400/50 transition-colors">
          <textarea
            ref={textareaRef}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value.slice(0, MAX_CARACTERES));
              requestAnimationFrame(ajustarAlturaTextarea);
            }}
            onKeyDown={manejarTeclaTextarea}
            placeholder="Escribe tu mensaje…"
            rows={1}
            maxLength={MAX_CARACTERES}
            readOnly={cargando || Boolean(errorCarga)}
            aria-label="Mensaje para el asesor"
            className="w-full bg-transparent text-base sm:text-sm text-[#1C3028] placeholder:text-[#96A399] focus:outline-none resize-none"
          />
          {cercaDelLimite && (
            <p className="text-[10px] text-[#7A897D] text-right">
              {texto.length}/{MAX_CARACTERES}
            </p>
          )}
        </div>
        <GlowButton
          type="submit"
          aria-label="Enviar mensaje"
          variant="primary"
          disabled={enviando || cargando || Boolean(errorCarga) || !texto.trim()}
          className="!p-3 shrink-0 rounded-2xl"
        >
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </GlowButton>
      </form>

      {memoriaAbierta && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setMemoriaAbierta(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-memoria-asesor"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#DCE4DB] bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="titulo-memoria-asesor" className="text-base font-bold text-[#1C3028] flex items-center gap-2">
                  <Brain className="h-4 w-4 text-[#286F50]" /> Memoria del asesor
                </h2>
                <p className="text-xs text-[#5E7165] mt-1">
                  Datos y preferencias que el asesor recuerda entre conversaciones. Puedes borrar cualquiera.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMemoriaAbierta(false)}
                aria-label="Cerrar memoria"
                className="icon-button text-[#5E7165] hover:text-[#1C3028]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {cargandoNotas && (
              <div className="space-y-2 py-2">
                <div className="h-11 rounded-xl bg-[#E8EEE7] animate-pulse" />
                <div className="h-11 rounded-xl bg-[#EFF3EE] animate-pulse" />
              </div>
            )}

            {!cargandoNotas && errorNotas && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-[#AA524A] flex items-center justify-between gap-2">
                <span>{errorNotas}</span>
                <button
                  type="button"
                  onClick={() => void cargarNotasMemoria()}
                  className="font-bold hover:underline shrink-0"
                >
                  Reintentar
                </button>
              </div>
            )}

            {!cargandoNotas && !errorNotas && notasMemoria.length === 0 && (
              <div className="rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] p-4 text-center text-xs text-[#5E7165]">
                Aún no hay notas guardadas. Puedes pedirle al asesor que recuerde metas, reglas o preferencias tuyas.
              </div>
            )}

            {!cargandoNotas && notasMemoria.length > 0 && (
              <ul className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {notasMemoria.map((nota) => (
                  <li
                    key={nota.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[#1C3028] leading-relaxed">{nota.contenido}</p>
                      {nota.creado_en && (
                        <span className="text-[10px] text-[#7A897D]">
                          Guardada el {formatearFechaCorta(nota.creado_en)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={eliminandoNotaId === nota.id}
                      onClick={() => void eliminarNota(nota.id)}
                      aria-label="Olvidar nota"
                      title="Olvidar esta nota"
                      className="icon-button !w-9 !h-9 text-[#5E7165] hover:text-[#AA524A] hover:bg-rose-500/10 shrink-0"
                    >
                      {eliminandoNotaId === nota.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        abierto={confirmarBorrar}
        titulo="Borrar conversación"
        descripcion="¿Borrar el historial de esta conversación? Las notas que el asesor recuerde de ti se conservan."
        confirmarTexto="Sí, borrar"
        variante="danger"
        cargando={borrando}
        onCancelar={() => setConfirmarBorrar(false)}
        onConfirmar={async () => {
          await borrarConversacion();
          setConfirmarBorrar(false);
        }}
      />
    </div>
  );
}
