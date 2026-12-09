"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type ThemeMode = "light" | "dark";

interface PreferencesContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  privacidad: boolean;
  togglePrivacidad: () => void;
}

const KEY_THEME = "finanzas:theme";
const KEY_PRIVACIDAD = "finanzas:privacidad";

const defaultValue: PreferencesContextValue = {
  theme: "light",
  toggleTheme: () => {},
  privacidad: false,
  togglePrivacidad: () => {},
};

const PreferencesContext = createContext<PreferencesContextValue>(defaultValue);

function aplicarEnDocumento(theme: ThemeMode, privacidad: boolean) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("privacy-mode", privacidad);
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", theme === "dark" ? "#0d1512" : "#f4f6f0");
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [privacidad, setPrivacidad] = useState(false);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem(KEY_THEME) === "dark" ? "dark" : "light";
      const savedPriv = localStorage.getItem(KEY_PRIVACIDAD) === "1";
      setTheme(savedTheme);
      setPrivacidad(savedPriv);
      aplicarEnDocumento(savedTheme, savedPriv);
    } catch {
      // Sin acceso a localStorage en modo restringido
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(prev => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(KEY_THEME, next);
      } catch {
        // Ignorar
      }
      aplicarEnDocumento(next, document.documentElement.classList.contains("privacy-mode"));
      return next;
    });
  }, []);

  const togglePrivacidad = useCallback(() => {
    setPrivacidad(prev => {
      const next = !prev;
      try {
        localStorage.setItem(KEY_PRIVACIDAD, next ? "1" : "0");
      } catch {
        // Ignorar
      }
      aplicarEnDocumento(document.documentElement.classList.contains("dark") ? "dark" : "light", next);
      return next;
    });
  }, []);

  return (
    <PreferencesContext.Provider value={{ theme, toggleTheme, privacidad, togglePrivacidad }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  return useContext(PreferencesContext);
}
