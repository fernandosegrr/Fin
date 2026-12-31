"use client";

import { Banknote, Building2, CreditCard } from "lucide-react";
import { BANK_BRANDS, detectarBanco, type BankBrand } from "@/lib/finance/bank-brands";

interface LogoProps {
  bank?: string | null;
  fallbackName?: string | null;
  esEfectivo?: boolean;
  /** Tamaño visual: 'sm' para chips/selectores, 'md' para tarjetas. */
  size?: "sm" | "md";
  /** Variante sobre fondo oscuro (cabecera de tarjeta) o claro (selector). */
  variant?: "on-dark" | "badge";
}

function BankSvgMark({ id, className }: { id: string; className: string }) {
  switch (id) {
    case "nu":
      return (
        <svg viewBox="0 0 40 24" fill="none" className={className} aria-hidden="true">
          <path d="M4 19V9.5C4 6.5 6.2 4.5 9 4.5C11.8 4.5 14 6.5 14 9.5V19M14 10.5C14 7 16.4 4.5 19.3 4.5C22.2 4.5 24 6.8 24 9.8V19" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M27.5 5.2V14.2C27.5 17 29.4 19 32.1 19C34.8 19 36.5 17 36.5 14.2V5.2" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case "bbva":
      return (
        <svg viewBox="0 0 58 20" fill="none" className={className} aria-hidden="true">
          <text x="2" y="15.5" fill="currentColor" fontSize="14" fontWeight="800" letterSpacing="0.8" fontFamily="system-ui, sans-serif">
            BBV
          </text>
          <text x="41" y="12.5" fill="currentColor" fontSize="14" fontWeight="800" fontFamily="system-ui, sans-serif">
            A
          </text>
        </svg>
      );
    case "revolut":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M6 4h6.8c3 0 5.2 1.8 5.2 4.7 0 2.3-1.4 3.9-3.6 4.4L18.5 20h-3.8l-3.7-6.4H9.4V20H6V4zm3.4 3v4h3.2c1.3 0 2.1-.8 2.1-2s-.8-2-2.1-2H9.4z" fill="currentColor" />
        </svg>
      );
    case "hsbc":
      return (
        <svg viewBox="0 0 36 20" fill="none" className={className} aria-hidden="true">
          <polygon points="10,2 26,2 18,10" fill="currentColor" opacity="0.95" />
          <polygon points="10,18 26,18 18,10" fill="currentColor" opacity="0.95" />
          <polygon points="2,10 10,2 10,18" fill="currentColor" opacity="0.7" />
          <polygon points="34,10 26,2 26,18" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case "santander":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M12.2 3.5c.8 2.4-1.3 4.2-.8 6.4.4 1.6 2 2.4 2 4.6 0 2.3-1.8 4-4.2 4.3 2.9 1.6 7.8 1 9-2.8.8-2.6-.7-4.5-1.5-6.2-.7-1.5-.4-3 .5-4.3-.9 1.3-2.5 2.4-2.5 4.2 0 1.4.8 2.4.8 3.7 0 1.3-.9 2.3-2 2.6.9-1.1 1-2.6.2-4-.8-1.5-2.6-2.5-2.6-4.8 0-1.6.6-2.7 1.1-3.7z" fill="currentColor" />
        </svg>
      );
    case "banamex":
      return (
        <svg viewBox="0 0 28 22" fill="none" className={className} aria-hidden="true">
          <circle cx="14" cy="11" r="7.5" stroke="currentColor" strokeWidth="2" />
          <path d="M14 3.5v15M6.5 11h15M8.7 5.7l10.6 10.6M19.3 5.7L8.7 16.3" stroke="currentColor" strokeWidth="1.4" opacity="0.85" />
        </svg>
      );
    case "banorte":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" />
          <path d="M9.5 7.5h3.8c1.5 0 2.5.8 2.5 2.1 0 1-.6 1.7-1.5 2 1.2.3 1.9 1.1 1.9 2.3 0 1.5-1.2 2.6-3 2.6H9.5v-9z" fill="currentColor" />
        </svg>
      );
    case "amex":
      return (
        <svg viewBox="0 0 46 20" fill="none" className={className} aria-hidden="true">
          <rect x="1" y="2" width="44" height="16" rx="3" stroke="currentColor" strokeWidth="1.8" />
          <text x="23" y="13.5" textAnchor="middle" fill="currentColor" fontSize="9.5" fontWeight="900" letterSpacing="0.8" fontFamily="system-ui, sans-serif">
            AMEX
          </text>
        </svg>
      );
    case "mercadopago":
      return (
        <svg viewBox="0 0 28 22" fill="none" className={className} aria-hidden="true">
          <ellipse cx="14" cy="11" rx="12" ry="8.5" stroke="currentColor" strokeWidth="2" />
          <path d="M7.5 12c2-2.2 4-2.2 6.5 0 2.5-2.2 4.5-2.2 6.5 0" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "hey":
      return (
        <svg viewBox="0 0 38 20" fill="none" className={className} aria-hidden="true">
          <text x="3" y="15.5" fill="currentColor" fontSize="15" fontWeight="900" letterSpacing="-0.5" fontFamily="system-ui, sans-serif">
            hey
          </text>
        </svg>
      );
    case "scotiabank":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2.2" />
          <path d="M15.2 8.4c-.8-.9-2-1.4-3.3-1.4-1.7 0-2.9.8-2.9 2.1 0 1.4 1.2 1.9 3 2.3 2 .5 3.6 1.1 3.6 3.1 0 1.9-1.6 3.1-3.9 3.1-1.7 0-3.1-.6-4-1.7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case "klar":
      return (
        <svg viewBox="0 0 40 20" fill="none" className={className} aria-hidden="true">
          <text x="2" y="15.5" fill="currentColor" fontSize="14.5" fontWeight="800" letterSpacing="0.5" fontFamily="system-ui, sans-serif">
            klar
          </text>
        </svg>
      );
    case "plata":
      return (
        <svg viewBox="0 0 46 20" fill="none" className={className} aria-hidden="true">
          <text x="2" y="15" fill="currentColor" fontSize="14" fontWeight="800" letterSpacing="-0.2" fontFamily="system-ui, sans-serif">
            plata
          </text>
        </svg>
      );
    case "stori":
      return (
        <svg viewBox="0 0 44 20" fill="none" className={className} aria-hidden="true">
          <text x="2" y="15" fill="currentColor" fontSize="14" fontWeight="800" fontFamily="system-ui, sans-serif">
            stori
          </text>
        </svg>
      );
    case "rappicard":
      return (
        <svg viewBox="0 0 48 20" fill="none" className={className} aria-hidden="true">
          <text x="2" y="15" fill="currentColor" fontSize="13.5" fontWeight="900" fontFamily="system-ui, sans-serif">
            Rappi
          </text>
        </svg>
      );
    case "uala":
      return (
        <svg viewBox="0 0 40 20" fill="none" className={className} aria-hidden="true">
          <text x="2" y="15.5" fill="currentColor" fontSize="14" fontWeight="800" fontFamily="system-ui, sans-serif">
            Ualá
          </text>
        </svg>
      );
    case "spin":
      return (
        <svg viewBox="0 0 40 20" fill="none" className={className} aria-hidden="true">
          <text x="2" y="15" fill="currentColor" fontSize="14.5" fontWeight="900" fontFamily="system-ui, sans-serif">
            spin
          </text>
        </svg>
      );
    case "azteca":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M12 4L4.5 19h3.4l1.5-3.2h5.2L16.1 19h3.4L12 4zm0 5.6l1.7 3.7h-3.4L12 9.6z" fill="currentColor" />
        </svg>
      );
    case "inbursa":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="2.2" />
          <path d="M12 8v8M9.5 8h5M9.5 16h5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case "banregio":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="12" cy="12" r="3.5" fill="currentColor" />
        </svg>
      );
    case "openbank":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="2.8" />
          <path d="M16 12h4.5" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case "didi":
      return (
        <svg viewBox="0 0 40 20" fill="none" className={className} aria-hidden="true">
          <text x="3" y="15" fill="currentColor" fontSize="14.5" fontWeight="900" fontFamily="system-ui, sans-serif">
            DiDi
          </text>
        </svg>
      );
    default:
      return <Building2 className={className} aria-hidden="true" />;
  }
}

export function BankLogo({
  bank,
  fallbackName,
  esEfectivo = false,
  size = "md",
  variant = "on-dark",
}: LogoProps) {
  const brand = esEfectivo ? null : detectarBanco(bank, fallbackName);
  const iconH = size === "sm" ? "h-4 w-auto max-w-[36px]" : "h-5 w-auto max-w-[54px]";

  if (variant === "badge") {
    return (
      <span
        className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-white shrink-0"
        style={{ backgroundColor: brand?.color ?? (esEfectivo ? "#286F50" : "#1F4B38") }}
      >
        {esEfectivo ? (
          <Banknote size={14} aria-hidden="true" />
        ) : brand ? (
          <BankSvgMark id={brand.id} className="h-3.5 w-auto max-w-[32px]" />
        ) : (
          <CreditCard size={14} aria-hidden="true" />
        )}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 backdrop-blur-sm px-2.5 py-1.5 text-white">
      {esEfectivo ? (
        <Banknote size={size === "sm" ? 15 : 17} aria-hidden="true" />
      ) : brand ? (
        <BankSvgMark id={brand.id} className={iconH} />
      ) : (
        <CreditCard size={size === "sm" ? 15 : 17} aria-hidden="true" />
      )}
    </span>
  );
}

/** Selector visual de bancos precargados (al elegir uno, sugiere su color oficial). */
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
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#5E7165]">Banco precargado (con logo y color)</span>
        {actual && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="text-[11px] font-semibold text-[#5E7165] hover:text-[#1C3028] underline"
          >
            Quitar selección
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto overflow-x-hidden pr-1">
        {BANK_BRANDS.map(b => {
          const activo = actual?.id === b.id;
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={activo}
              onClick={() => onSelect(b)}
              className={`min-w-0 flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left text-[11px] font-semibold transition-all ${
                activo
                  ? "border-[#286F50] bg-[#EDF5EF] text-[#1C3028] ring-1 ring-[#286F50]/30"
                  : "border-[#DCE4DB] bg-[#F7F9F5] text-[#475C50] hover:border-[#286F50]/60 hover:bg-white"
              }`}
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white overflow-hidden"
                style={{ backgroundColor: b.color }}
              >
                <BankSvgMark id={b.id} className="h-3 w-auto max-w-[20px]" />
              </span>
              <span className="truncate">{b.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
