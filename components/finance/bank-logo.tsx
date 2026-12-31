"use client";

import Image from "next/image";
import { Banknote, CreditCard } from "lucide-react";
import { BANK_BRANDS, detectarBanco, type BankBrand } from "@/lib/finance/bank-brands";

interface LogoProps {
  bank?: string | null;
  fallbackName?: string | null;
  esEfectivo?: boolean;
  /** Tamaño visual: 'sm' para vista previa/chips, 'md' para tarjetas. */
  size?: "sm" | "md";
  /** Variante sobre fondo oscuro (cabecera de tarjeta) o claro (badge). */
  variant?: "on-dark" | "badge";
}

export function BankLogo({
  bank,
  fallbackName,
  esEfectivo = false,
  size = "md",
  variant = "on-dark",
}: LogoProps) {
  const brand = esEfectivo ? null : detectarBanco(bank, fallbackName);
  const px = variant === "badge" ? 28 : size === "sm" ? 32 : 40;
  const dimClass =
    variant === "badge"
      ? "h-7 w-7 rounded-lg"
      : size === "sm"
        ? "h-8 w-8 rounded-xl"
        : "h-10 w-10 rounded-xl";

  if (brand) {
    return (
      <span
        className={`relative inline-flex shrink-0 overflow-hidden bg-white ring-1 ring-white/30 shadow-md ${dimClass}`}
      >
        <Image
          src={brand.logo}
          alt={brand.name}
          width={px}
          height={px}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${
        variant === "badge"
          ? "bg-[#1F4B38] text-white"
          : "bg-white/15 backdrop-blur-sm text-white ring-1 ring-white/20"
      } ${dimClass}`}
    >
      {esEfectivo ? (
        <Banknote size={size === "sm" ? 16 : 19} aria-hidden="true" />
      ) : (
        <CreditCard size={size === "sm" ? 16 : 19} aria-hidden="true" />
      )}
    </span>
  );
}

/** Selector visual de bancos precargados con logos oficiales. */
export function BankBrandPicker({
  value,
  onSelect,
}: {
  value: string;
  onSelect: (brand: BankBrand | null) => void;
}) {
  const actual = detectarBanco(value);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#5E7165]">Banco precargado (logo y color oficial)</span>
        {actual && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="text-[11px] font-semibold text-[#5E7165] hover:text-[#1C3028] underline shrink-0"
          >
            Quitar
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto overflow-x-hidden pr-1">
        {BANK_BRANDS.map(b => {
          const activo = actual?.id === b.id;
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={activo}
              onClick={() => onSelect(b)}
              className={`min-w-0 flex items-center gap-2 rounded-xl border px-2 py-1.5 text-left text-[11px] font-semibold transition-all ${
                activo
                  ? "border-[#286F50] bg-[#EDF5EF] text-[#1C3028] ring-1 ring-[#286F50]/30"
                  : "border-[#DCE4DB] bg-[#F7F9F5] text-[#475C50] hover:border-[#286F50]/60 hover:bg-white"
              }`}
            >
              <span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-lg bg-white ring-1 ring-black/10">
                <Image
                  src={b.logo}
                  alt={b.name}
                  width={24}
                  height={24}
                  className="h-full w-full object-cover"
                />
              </span>
              <span className="truncate">{b.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
