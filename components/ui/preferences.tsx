"use client";

import { useEffect, useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark";

const KEY_THEME = "finanzas:theme";
const KEY_PRIVACIDAD = "finanzas:privacidad";

/**
 * El estado vive en las clases de <html>, que el guion de `app/layout.tsx` pone antes
 * del primer dibujo. No es un contexto de React a propósito: cambiarlo al arrancar, con el
 * panel aún llegando, hacía que React descartara lo que el servidor estaba enviando.
 */
const oyentes = new Set<() => void>();
const suscribir = (avisar: () => void) => { oyentes.add(avisar); return () => { oyentes.delete(avisar); }; };
const leerTema = (): ThemeMode => (document.documentElement.classList.contains("dark") ? "dark" : "light");
const leerPrivacidad = () => document.documentElement.classList.contains("privacy-mode");

function aplicar(theme: ThemeMode, privacidad: boolean) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("privacy-mode", privacidad);
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0d1512" : "#f4f6f0");
  oyentes.forEach(avisar => avisar());
}

function recordar(clave: string, valor: string) {
  // Sin acceso a localStorage (modo restringido) el cambio vale solo para esta visita.
  try { localStorage.setItem(clave, valor); } catch { /* Sin persistencia. */ }
}

function toggleTheme() {
  const siguiente: ThemeMode = leerTema() === "dark" ? "light" : "dark";
  recordar(KEY_THEME, siguiente);
  aplicar(siguiente, leerPrivacidad());
}

function togglePrivacidad() {
  const siguiente = !leerPrivacidad();
  recordar(KEY_PRIVACIDAD, siguiente ? "1" : "0");
  aplicar(leerTema(), siguiente);
}

/** Completa lo que el guion inicial no puede hacer todavía: el color de la barra del navegador. */
export function AplicarPreferencias() {
  useEffect(() => aplicar(leerTema(), leerPrivacidad()), []);
  return null;
}

export function usePreferences() {
  const theme = useSyncExternalStore(suscribir, leerTema, () => "light" as ThemeMode);
  const privacidad = useSyncExternalStore(suscribir, leerPrivacidad, () => false);
  return { theme, toggleTheme, privacidad, togglePrivacidad };
}
