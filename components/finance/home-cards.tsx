"use client";

import type { CSSProperties } from "react";
import { ArrowRight, BarChart3, CalendarClock } from "lucide-react";
import { formatearFechaCorta } from "@/lib/dates";
import { formatearMonto } from "@/lib/format";
import { cuandoVence, type PagoProximo, type proximosPagos } from "@/lib/finance/upcoming";
import type { EgresoPorCategoria } from "@/lib/types";

const VISIBLES = 4;

export function UpcomingPayments({ pagos, disponible, hayRecurrentes, onVerPagos }: {
  pagos: NonNullable<ReturnType<typeof proximosPagos>>;
  disponible: number;
  hayRecurrentes: boolean;
  onVerPagos: () => void;
}) {
  const lista: PagoProximo[] = [...pagos.esteMes, ...pagos.siguienteMes].slice(0, VISIBLES);
  const ocultos = pagos.esteMes.length + pagos.siguienteMes.length - lista.length;
  const restante = Math.round((disponible - pagos.pendiente) * 100) / 100;

  return (
    <section className="finance-card home-card" aria-labelledby="proximos-pagos-titulo">
      <div className="home-card-heading">
        <div className="home-card-title">
          <span className="home-card-icon" aria-hidden="true">
            <CalendarClock size={16} />
          </span>
          <h2 id="proximos-pagos-titulo">Próximos pagos</h2>
        </div>
        {pagos.pendiente > 0 && <p>Este mes faltan <strong className="money-value">{formatearMonto(pagos.pendiente)}</strong></p>}
      </div>

      {lista.length === 0 ? (
        <p className="home-card-empty">
          <CalendarClock size={18} aria-hidden="true" />
          {hayRecurrentes ? "No tienes pagos pendientes en los próximos días." : "Programa renta, servicios o suscripciones para verlos aquí antes de que venzan."}
        </p>
      ) : (
        <ul className="home-list">
          {lista.map(p => (
            <li key={`${p.id}-${p.fecha}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`home-urgency-dot ${p.dias < 0 ? "is-danger" : p.dias <= 3 ? "is-warning" : ""}`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="home-list-title">{p.nombre}</p>
                  <p className={p.dias < 0 ? "is-danger" : p.dias <= 3 ? "is-warning" : ""}>
                    {cuandoVence(p.dias)} · {formatearFechaCorta(p.fecha)}
                  </p>
                </div>
              </div>
              <strong className="money-value">{formatearMonto(p.monto)}</strong>
            </li>
          ))}
        </ul>
      )}

      <div className="home-card-footer">
        {pagos.pendiente > 0 && (
          <p className={restante < 0 ? "is-danger" : ""}>
            {restante < 0 ? "Para cubrirlos te faltan " : "Al pagarlos te quedan "}
            <strong className="money-value">{formatearMonto(Math.abs(restante))}</strong>
          </p>
        )}
        <button type="button" className="money-link" onClick={onVerPagos}>
          {ocultos > 0 ? `Ver ${ocultos} más` : hayRecurrentes ? "Ver pagos fijos" : "Programar un pago"} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

export function TopCategories({ categorias, onVerCategoria, onVerAnalisis }: {
  categorias: EgresoPorCategoria[];
  onVerCategoria: (id: string) => void;
  onVerAnalisis: () => void;
}) {
  const conGasto = categorias.filter(c => c.monto > 0);
  const total = conGasto.reduce((s, c) => s + Math.round(c.monto * 100), 0) / 100;

  return (
    <section className="finance-card home-card" aria-labelledby="en-que-gastas-titulo">
      <div className="home-card-heading">
        <div className="home-card-title">
          <span className="home-card-icon" aria-hidden="true">
            <BarChart3 size={16} />
          </span>
          <h2 id="en-que-gastas-titulo">En qué se fue tu dinero</h2>
        </div>
      </div>

      {conGasto.length === 0 ? (
        <p className="home-card-empty">Todavía no hay gastos en este mes.</p>
      ) : (
        <ul className="home-list home-list--bars">
          {conGasto.slice(0, VISIBLES).map((c, idx) => {
            const parte = (c.monto / total) * 100;
            return (
              <li key={c.categoria_id}>
                <button type="button" onClick={() => onVerCategoria(c.categoria_id)} aria-label={`Ver movimientos de ${c.nombre}`}>
                  <span className="home-list-row">
                    <span className="home-list-title">{c.nombre}</span>
                    <span className="home-list-amount">
                      <small>{parte < 1 ? "<1" : Math.round(parte)}%</small>
                      <strong className="money-value">{formatearMonto(c.monto)}</strong>
                    </span>
                  </span>
                  <span className="home-bar" aria-hidden="true">
                    <span
                      style={{
                        width: `${Math.max(2, parte)}%`,
                        "--bar-delay": `${140 + idx * 75}ms`,
                      } as CSSProperties}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {conGasto.length > 0 && (
        <div className="home-card-footer">
          <button type="button" className="money-link" onClick={onVerAnalisis}>
            {conGasto.length > VISIBLES ? `Ver las ${conGasto.length} categorías` : "Ver análisis"} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
