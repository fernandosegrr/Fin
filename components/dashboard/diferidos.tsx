"use client";

import { diferir, enReposo } from "../ui/diferir";

// Pantallas y diálogos que no se ven al abrir la app: `precargarDiferidos` los
// adelanta cuando el navegador queda libre, para que al tocarlos ya estén listos.
export const AccountTransactionForm = diferir(() => import("../finance/transaction-form").then(m => m.AccountTransactionForm));
export const TransactionCaptureModal = diferir(() => import("../transaction-capture-modal").then(m => m.TransactionCaptureModal));
export const HistorialModal = diferir(() => import("../historial-modal").then(m => m.HistorialModal));
export const CategoryManagerModal = diferir(() => import("../category-manager-modal").then(m => m.CategoryManagerModal));

const cargando = "Cargando…";
export const AccountsSection = diferir(() => import("../finance/accounts-section").then(m => m.AccountsSection), { cargando });
export const CreditCardsSection = diferir(() => import("../finance/credit-cards-section").then(m => m.CreditCardsSection), { cargando });
export const SavingsGoalCard = diferir(() => import("../savings-goal-card").then(m => m.SavingsGoalCard), { cargando });
export const MonthInsights = diferir(() => import("../month-insights").then(m => m.MonthInsights), { cargando });
export const AnalyticsSummary = diferir(() => import("../analytics-summary").then(m => m.AnalyticsSummary), { cargando });
export const PresupuestosProgreso = diferir(() => import("../presupuestos-progreso").then(m => m.PresupuestosProgreso), { cargando });
export const RecurringExpenses = diferir(() => import("../recurring-expenses").then(m => m.RecurringExpenses), { cargando });

// Las dos más pesadas (recharts y el asesor) solo se descargan al entrar en su pantalla.
export const FinancialCharts = diferir(() => import("../financial-charts").then(m => m.FinancialCharts), { cargando: "Cargando gráficas…" });
export const AsesorChat = diferir(() => import("../asesor-chat").then(m => m.AsesorChat), { cargando: "Abriendo asesor…" });

/** Adelanta las descargas de una en una, empezando por lo que más se usa. Devuelve cómo cancelarlo. */
export function precargarDiferidos(): () => void {
  const pendientes = [
    AccountTransactionForm, TransactionCaptureModal, AccountsSection, CreditCardsSection, SavingsGoalCard, MonthInsights,
    AnalyticsSummary, RecurringExpenses, PresupuestosProgreso, HistorialModal, CategoryManagerModal,
  ];
  let cancelado = false;
  function siguiente() {
    const componente = pendientes.shift();
    if (cancelado || !componente) return;
    // Un fallo aquí no importa: se vuelve a pedir al abrir esa pantalla.
    componente.precargar().catch(() => {}).finally(() => enReposo(siguiente));
  }
  enReposo(siguiente);
  return () => { cancelado = true; };
}
