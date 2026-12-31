"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Trash2, X, Zap } from "lucide-react";
import { eliminarTransaccion } from "@/app/dashboard/actions";
import { hoyISOEnMexico } from "@/lib/dates";
import { errorDeMonto, formatearMonto, parsearMonto } from "@/lib/format";
import { naturalezaDe } from "@/lib/finance/ledger";
import { DESTINOS_GASTO, etiquetasConDestino, NOMBRES_DESTINO, type DestinoGasto } from "@/lib/finance/spending";
import type { CuentaFinanciera } from "@/lib/finance/types";
import type { DashboardToast, RegistrarMovimiento } from "@/components/dashboard/use-dashboard-data";
import type { Categoria, TransaccionConCategoria } from "@/lib/types";
import { useEscapeKey } from "@/lib/use-escape-key";
import type { ValoresInicialesMovimiento } from "./transaction-form";

const STORAGE_KEY = "finanzas:plantillas-v1";

export interface PlantillaRapida {
  id: string;
  nombre: string;
  tipo: "egreso" | "ingreso";
  monto: number | null;
  categoriaId: string;
  cuentaId: string;
  paraQuien: DestinoGasto;
  sugerida?: boolean;
}

interface Props {
  categorias: Categoria[];
  cuentas: CuentaFinanciera[];
  transacciones: TransaccionConCategoria[];
  onAbrirFormulario: (valores: ValoresInicialesMovimiento) => void;
  onGuardado: (toast?: DashboardToast) => void;
  onRegistrar: RegistrarMovimiento;
}

export function QuickTemplates({
  categorias,
  cuentas,
  transacciones,
  onAbrirFormulario,
  onGuardado,
  onRegistrar,
}: Props) {
  const [plantillas, setPlantillas] = useState<PlantillaRapida[]>([]);
  const [cargado, setCargado] = useState(false);
  const [registrandoId, setRegistrandoId] = useState<string | null>(null);
  const [modalAbierto, setModalAbierto] = useState(false);

  // Estado del modal de creación/edición
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<"egreso" | "ingreso">("egreso");
  const [montoTexto, setMontoTexto] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [cuentaId, setCuentaId] = useState("");
  const [paraQuien, setParaQuien] = useState<DestinoGasto>("personal");
  const [errorModal, setErrorModal] = useState<string | null>(null);

  const cuentasActivas = useMemo(() => cuentas.filter(c => !c.archivada), [cuentas]);
  const cuentaDefault = cuentasActivas.find(c => c.codigo === "principal")?.id || cuentasActivas[0]?.id || "";

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setPlantillas(parsed);
      }
    } catch {
      // Ignorar errores de almacenamiento
    } finally {
      setCargado(true);
    }
  }, []);

  useEscapeKey(modalAbierto, () => setModalAbierto(false));

  function persistir(lista: PlantillaRapida[]) {
    setPlantillas(lista);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lista));
    } catch {
      // Ignorar
    }
  }

  // Si el usuario aún no guarda plantillas propias, inferir hasta 4 frecuentes del mes.
  const sugerencias = useMemo<PlantillaRapida[]>(() => {
    if (plantillas.length > 0) return [];
    const conteo = new Map<string, { n: number; tx: TransaccionConCategoria }>();
    for (const tx of transacciones) {
      const nat = naturalezaDe(tx);
      if (nat !== "egreso" && nat !== "ingreso") continue;
      if (!tx.categoria_id) continue;
      const desc = (tx.descripcion || tx.categoria?.nombre || "").trim();
      if (!desc) continue;
      const clave = `${nat}:${tx.categoria_id}:${desc.toLowerCase()}`;
      const prev = conteo.get(clave);
      if (prev) prev.n += 1;
      else conteo.set(clave, { n: 1, tx });
    }
    return [...conteo.entries()]
      .sort(([, a], [, b]) => b.n - a.n)
      .slice(0, 4)
      .map(([clave, { tx }]) => ({
        id: `sug-${clave}`,
        nombre: (tx.descripcion || tx.categoria?.nombre || "Movimiento").slice(0, 26),
        tipo: naturalezaDe(tx) === "ingreso" ? "ingreso" : "egreso",
        monto: Number(tx.monto) || null,
        categoriaId: tx.categoria_id,
        cuentaId: tx.cuenta_id || cuentaDefault,
        paraQuien: "personal",
        sugerida: true,
      }));
  }, [plantillas.length, transacciones, cuentaDefault]);

  const visibles = plantillas.length > 0 ? plantillas : sugerencias;

  function abrirCrear(base?: PlantillaRapida) {
    setEditandoId(base && !base.sugerida ? base.id : null);
    setNombre(base?.nombre ?? "");
    setTipo(base?.tipo ?? "egreso");
    setMontoTexto(base?.monto ? String(base.monto) : "");
    setCategoriaId(base?.categoriaId ?? "");
    setCuentaId(base?.cuentaId || cuentaDefault);
    setParaQuien(base?.paraQuien ?? "personal");
    setErrorModal(null);
    setModalAbierto(true);
  }

  function guardarPlantilla(e: React.FormEvent) {
    e.preventDefault();
    const nom = nombre.trim();
    if (!nom) {
      setErrorModal("Ponle un nombre corto al acceso rápido.");
      return;
    }
    if (!categoriaId) {
      setErrorModal("Elige una categoría.");
      return;
    }
    let montoNum: number | null = null;
    if (montoTexto.trim()) {
      const problema = errorDeMonto(montoTexto);
      if (problema) {
        setErrorModal(`${problema} También puedes dejarlo vacío.`);
        return;
      }
      montoNum = parsearMonto(montoTexto);
    }
    const nueva: PlantillaRapida = {
      id: editandoId || crypto.randomUUID(),
      nombre: nom.slice(0, 32),
      tipo,
      monto: montoNum,
      categoriaId,
      cuentaId: cuentaId || cuentaDefault,
      paraQuien,
    };
    const siguiente = editandoId
      ? plantillas.map(p => (p.id === editandoId ? nueva : p))
      : [...plantillas, nueva];
    persistir(siguiente);
    setModalAbierto(false);
  }

  async function usarPlantilla(p: PlantillaRapida) {
    if (!p.monto || p.monto <= 0) {
      onAbrirFormulario({
        naturaleza: p.tipo,
        descripcion: p.nombre,
        categoriaId: p.categoriaId,
        cuentaId: p.cuentaId || cuentaDefault,
        paraQuien: p.paraQuien,
      });
      return;
    }

    const cuenta = cuentasActivas.find(c => c.id === p.cuentaId) ?? cuentasActivas.find(c => c.id === cuentaDefault);
    const cat = categorias.find(c => c.id === p.categoriaId && !c.archivada);
    if (!cuenta || !cat) {
      onAbrirFormulario({
        naturaleza: p.tipo,
        monto: String(p.monto),
        descripcion: p.nombre,
        categoriaId: p.categoriaId,
        cuentaId: p.cuentaId,
        paraQuien: p.paraQuien,
      });
      return;
    }

    setRegistrandoId(p.id);
    try {
      const { id } = await onRegistrar({
        categoria_id: cat.id,
        monto: p.monto,
        descripcion: p.nombre,
        fecha: hoyISOEnMexico(),
        naturaleza: p.tipo,
        cuenta_id: cuenta.id,
        metodo_pago: cuenta.metodo_pago,
        etiquetas: p.tipo === "egreso" ? etiquetasConDestino([], p.paraQuien) : [],
        clave_solicitud: crypto.randomUUID(),
      }, { categoria: cat });
      onGuardado({
        texto: `${p.nombre}: ${formatearMonto(p.monto)} registrado`,
        tipo: "success",
        // Un toque registra dinero de verdad: un toque también debe poder quitarlo.
        accion: {
          etiqueta: "Deshacer",
          ejecutar: () => {
            eliminarTransaccion(id)
              .then(() => onGuardado({ texto: `${p.nombre} ya no está registrado.`, tipo: "info" }))
              .catch(err => onGuardado({ texto: err instanceof Error ? err.message : "No se pudo deshacer.", tipo: "error" }));
          },
        },
      });
    } catch (err) {
      onGuardado({
        texto: err instanceof Error ? err.message : "No se pudo registrar el acceso rápido.",
        tipo: "error",
      });
    } finally {
      setRegistrandoId(null);
    }
  }

  const categoriasDelTipo = categorias.filter(
    c => !c.archivada && c.tipo === tipo && (!c.naturaleza || c.naturaleza === tipo),
  );

  return (
    <>
      <section className="finance-card p-4 sm:p-5" aria-label="Accesos rápidos">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="home-card-icon" aria-hidden="true">
              <Zap size={16} />
            </span>
            <h2 className="text-sm font-semibold text-[#1C3028] truncate">
              {plantillas.length > 0 ? "Accesos rápidos" : "Registra en 1 toque"}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => abrirCrear()}
            className="inline-flex min-h-11 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#286F50] hover:bg-[#E7F1E8] transition-colors shrink-0"
          >
            <Plus size={14} /> Nuevo atajo
          </button>
        </div>

        {visibles.length === 0 ? (
          <p className="mt-2.5 text-xs text-[#5E7165]">
            Guarda tus gastos diarios (café, gasolina, comida) para registrarlos con un toque.
          </p>
        ) : (
          // Ocultos hasta leer los atajos guardados: ocupan su sitio sin que un toque registre el equivocado.
          <div className={`mt-3 flex flex-wrap gap-2 ${cargado ? "" : "invisible"}`}>
            {visibles.map(p => {
              const cargando = registrandoId === p.id;
              return (
                <div
                  key={p.id}
                  className="quick-chip"
                >
                  <button
                    type="button"
                    disabled={Boolean(registrandoId)}
                    onClick={() => void usarPlantilla(p)}
                    title={p.monto ? `Registrar ${p.nombre} ahora` : `Abrir formulario con ${p.nombre}`}
                    className="flex min-h-11 items-center gap-2 px-3 py-2 text-xs font-medium text-[#1C3028] hover:bg-[#E7F1E8] transition-colors disabled:opacity-50"
                  >
                    {cargando ? (
                      <Loader2 size={13} className="animate-spin text-[#286F50]" />
                    ) : (
                      <span
                        className="quick-chip-dot"
                        style={{ backgroundColor: p.tipo === "ingreso" ? "var(--accent)" : "var(--warning)" }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate max-w-[140px]">{p.nombre}</span>
                    {p.monto ? (
                      <span className={`font-semibold tabular-nums money-value ${p.tipo === "ingreso" ? "text-[#286F50]" : "text-[#5E7165]"}`}>
                        {formatearMonto(p.monto)}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#7A897D]">$…</span>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Ajustar ${p.nombre}`}
                    title="Abrir en formulario"
                    onClick={() =>
                      onAbrirFormulario({
                        naturaleza: p.tipo,
                        monto: p.monto ? String(p.monto) : "",
                        descripcion: p.nombre,
                        categoriaId: p.categoriaId,
                        cuentaId: p.cuentaId || cuentaDefault,
                        paraQuien: p.paraQuien,
                      })
                    }
                    className="flex min-h-11 min-w-11 items-center justify-center border-l border-[#DCE4DB] text-[#5E7165] hover:text-[#286F50] hover:bg-[#E7F1E8] transition-colors"
                  >
                    <Pencil size={14} />
                  </button>
                  {!p.sugerida && (
                    <button
                      type="button"
                      aria-label={`Quitar atajo ${p.nombre}`}
                      title="Quitar atajo"
                      onClick={() => persistir(plantillas.filter(x => x.id !== p.id))}
                      className="flex min-h-11 min-w-11 items-center justify-center border-l border-[#DCE4DB] text-[#5E7165] hover:text-[#AA524A] hover:bg-[#FCF0ED] transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {modalAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14251D]/45 backdrop-blur-sm sm:p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setModalAbierto(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-nuevo-atajo"
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#DCE4DB] bg-white p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE4DB]">
              <h3 id="titulo-nuevo-atajo" className="text-sm font-bold text-[#1C3028]">
                {editandoId ? "Editar acceso rápido" : "Nuevo acceso rápido"}
              </h3>
              <button type="button" onClick={() => setModalAbierto(false)} aria-label="Cerrar">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={guardarPlantilla} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F4F7F2] p-1 border border-[#DCE4DB]">
                {(["egreso", "ingreso"] as const).map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTipo(t);
                      setCategoriaId("");
                    }}
                    className={`py-2 rounded-lg text-xs font-bold ${
                      tipo === t ? "bg-white text-[#1C3028] shadow-sm" : "text-[#5E7165]"
                    }`}
                  >
                    {t === "egreso" ? "Gasto" : "Ingreso"}
                  </button>
                ))}
              </div>

              <label className="block text-xs font-medium text-[#5E7165]">
                Nombre del atajo
                <input
                  required
                  maxLength={32}
                  value={nombre}
                  onChange={e => setNombre(e.target.value)}
                  placeholder="Ej. Café, Gasolina, Estacionamiento"
                  className="mt-1 w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5 text-sm"
                />
              </label>

              <label className="block text-xs font-medium text-[#5E7165]">
                Monto fijo (opcional — déjalo vacío si varía)
                <input
                  value={montoTexto}
                  onChange={e => setMontoTexto(e.target.value)}
                  inputMode="decimal"
                  placeholder="Ej. 65.00"
                  className="mt-1 w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5 text-sm"
                />
              </label>

              <label className="block text-xs font-medium text-[#5E7165]">
                Categoría
                <select
                  required
                  value={categoriaId}
                  onChange={e => setCategoriaId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5 text-sm"
                >
                  <option value="">Selecciona una categoría</option>
                  {categoriasDelTipo.map(c => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-[#5E7165]">
                Cuenta
                <select
                  value={cuentaId}
                  onChange={e => setCuentaId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5 text-sm"
                >
                  {cuentasActivas.map(c => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
              </label>

              {tipo === "egreso" && (
                <label className="block text-xs font-medium text-[#5E7165]">
                  ¿Para quién?
                  <select
                    value={paraQuien}
                    onChange={e => setParaQuien(e.target.value as DestinoGasto)}
                    className="mt-1 w-full rounded-xl border border-[#DCE4DB] bg-[#F7F9F5] px-3 py-2.5 text-sm"
                  >
                    {DESTINOS_GASTO.map(d => (
                      <option key={d} value={d}>{NOMBRES_DESTINO[d]}</option>
                    ))}
                  </select>
                </label>
              )}

              {errorModal && (
                <p role="alert" className="rounded-xl bg-[#FCF0ED] p-3 text-xs text-[#AA524A]">
                  {errorModal}
                </p>
              )}

              <button type="submit" className="finance-action-primary w-full">
                Guardar acceso rápido
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
