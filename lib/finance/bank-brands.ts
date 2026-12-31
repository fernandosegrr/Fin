export interface BankBrand {
  id: string;
  name: string;
  shortName: string;
  /** Ruta local del logo oficial en public/logos/banks/. */
  logo: string;
  /** Color principal de la tarjeta (hex de 6 dígitos). */
  color: string;
  /** Segundo color para el degradado visual de la tarjeta. */
  secondaryColor: string;
  /** Palabras clave normalizadas para detección automática desde `banco` o `nombre`. */
  aliases: string[];
}

export const BANK_BRANDS: readonly BankBrand[] = [
  {
    id: "nu",
    name: "Nu",
    shortName: "nu",
    logo: "/logos/banks/nu.jpg",
    color: "#820AD1",
    secondaryColor: "#40046B",
    aliases: ["nu", "nubank", "nu mexico", "nu credito", "nu debito"],
  },
  {
    id: "bbva",
    name: "BBVA",
    shortName: "BBVA",
    logo: "/logos/banks/bbva.jpg",
    color: "#004481",
    secondaryColor: "#072146",
    aliases: ["bbva", "bancomer", "bbva bancomer"],
  },
  {
    id: "revolut",
    name: "Revolut",
    shortName: "Revolut",
    logo: "/logos/banks/revolut.jpg",
    color: "#191C1F",
    secondaryColor: "#0A0C0E",
    aliases: ["revolut"],
  },
  {
    id: "banamex",
    name: "Banamex",
    shortName: "banamex",
    logo: "/logos/banks/banamex.jpg",
    color: "#003D4C",
    secondaryColor: "#001F29",
    aliases: ["banamex", "citibanamex", "citi"],
  },
  {
    id: "santander",
    name: "Santander",
    shortName: "Santander",
    logo: "/logos/banks/santander.jpg",
    color: "#CC0000",
    secondaryColor: "#6E0000",
    aliases: ["santander", "likeu"],
  },
  {
    id: "banorte",
    name: "Banorte",
    shortName: "Banorte",
    logo: "/logos/banks/banorte.jpg",
    color: "#D90026",
    secondaryColor: "#6B0014",
    aliases: ["banorte"],
  },
  {
    id: "hsbc",
    name: "HSBC",
    shortName: "HSBC",
    logo: "/logos/banks/hsbc.jpg",
    color: "#B91C1C",
    secondaryColor: "#1F2937",
    aliases: ["hsbc", "2now"],
  },
  {
    id: "amex",
    name: "American Express",
    shortName: "AMEX",
    logo: "/logos/banks/amex.jpg",
    color: "#006FCF",
    secondaryColor: "#003768",
    aliases: ["amex", "american express"],
  },
  {
    id: "mercadopago",
    name: "Mercado Pago",
    shortName: "Mercado Pago",
    logo: "/logos/banks/mercadopago.jpg",
    color: "#008AD6",
    secondaryColor: "#00467A",
    aliases: ["mercado pago", "mercadopago", "mp"],
  },
  {
    id: "hey",
    name: "Hey Banco",
    shortName: "hey",
    logo: "/logos/banks/hey.jpg",
    color: "#18181B",
    secondaryColor: "#09090B",
    aliases: ["hey", "hey banco", "heybanco"],
  },
  {
    id: "scotiabank",
    name: "Scotiabank",
    shortName: "Scotia",
    logo: "/logos/banks/scotiabank.jpg",
    color: "#D81E28",
    secondaryColor: "#6E0E14",
    aliases: ["scotiabank", "scotia"],
  },
  {
    id: "klar",
    name: "Klar",
    shortName: "klar",
    logo: "/logos/banks/klar.jpg",
    color: "#1E1B4B",
    secondaryColor: "#0F0D29",
    aliases: ["klar"],
  },
  {
    id: "plata",
    name: "Plata",
    shortName: "plata",
    logo: "/logos/banks/plata.jpg",
    color: "#E05A00",
    secondaryColor: "#7A2D00",
    aliases: ["plata", "plata card", "platacard"],
  },
  {
    id: "stori",
    name: "Stori",
    shortName: "stori",
    logo: "/logos/banks/stori.jpg",
    color: "#00A859",
    secondaryColor: "#064E3B",
    aliases: ["stori"],
  },
  {
    id: "rappicard",
    name: "RappiCard",
    shortName: "RappiCard",
    logo: "/logos/banks/rappicard.jpg",
    color: "#E83E1D",
    secondaryColor: "#7C1D0C",
    aliases: ["rappi", "rappicard"],
  },
  {
    id: "uala",
    name: "Ualá",
    shortName: "Ualá",
    logo: "/logos/banks/uala.jpg",
    color: "#3354D1",
    secondaryColor: "#1A2B75",
    aliases: ["uala", "ualá", "abc capital"],
  },
  {
    id: "spin",
    name: "Spin by OXXO",
    shortName: "spin",
    logo: "/logos/banks/spin.jpg",
    color: "#5B21B6",
    secondaryColor: "#2E1065",
    aliases: ["spin", "oxxo", "spin by oxxo"],
  },
  {
    id: "azteca",
    name: "Banco Azteca",
    shortName: "Azteca",
    logo: "/logos/banks/azteca.jpg",
    color: "#007A33",
    secondaryColor: "#00421B",
    aliases: ["azteca", "banco azteca", "baz"],
  },
  {
    id: "inbursa",
    name: "Inbursa",
    shortName: "Inbursa",
    logo: "/logos/banks/inbursa.jpg",
    color: "#0F2A5F",
    secondaryColor: "#071530",
    aliases: ["inbursa"],
  },
  {
    id: "banregio",
    name: "Banregio",
    shortName: "banregio",
    logo: "/logos/banks/banregio.jpg",
    color: "#EA580C",
    secondaryColor: "#7C2D12",
    aliases: ["banregio"],
  },
  {
    id: "openbank",
    name: "Openbank",
    shortName: "openbank",
    logo: "/logos/banks/openbank.jpg",
    color: "#18181B",
    secondaryColor: "#09090B",
    aliases: ["openbank"],
  },
  {
    id: "didi",
    name: "DiDi Card",
    shortName: "DiDi",
    logo: "/logos/banks/didi.jpg",
    color: "#EA580C",
    secondaryColor: "#7A2804",
    aliases: ["didi", "didi card", "didicard", "didi cuenta"],
  },
] as const;

export const PALETA_COLORES_TARJETA = [
  { hex: "#1F4B38", label: "Verde bosque" },
  { hex: "#820AD1", label: "Morado Nu" },
  { hex: "#004481", label: "Azul BBVA" },
  { hex: "#191C1F", label: "Negro Revolut" },
  { hex: "#CC0000", label: "Rojo Santander" },
  { hex: "#008AD6", label: "Azul Mercado Pago" },
  { hex: "#0F766E", label: "Esmeralda" },
  { hex: "#E05A00", label: "Naranja Plata" },
  { hex: "#1E1B4B", label: "Índigo" },
  { hex: "#8B2635", label: "Borgoña" },
] as const;

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Busca el banco precargado por ID, nombre exacto o coincidencia en el texto de banco/nombre de cuenta. */
export function detectarBanco(banco?: string | null, nombreFallback?: string | null): BankBrand | null {
  const candidatos = [banco, nombreFallback].filter((v): v is string => Boolean(v?.trim())).map(normalizar);
  if (!candidatos.length) return null;

  for (const texto of candidatos) {
    const exacto = BANK_BRANDS.find(
      b => b.id === texto || normalizar(b.name) === texto || b.aliases.some(a => normalizar(a) === texto),
    );
    if (exacto) return exacto;
  }

  for (const texto of candidatos) {
    const parcial = BANK_BRANDS.find(b =>
      b.aliases.some(alias => {
        const norm = normalizar(alias);
        if (norm.length <= 2) {
          const idx = texto.indexOf(norm);
          return idx >= 0 &&
            (idx === 0 || /[^a-z0-9]/.test(texto[idx - 1])) &&
            (idx + norm.length === texto.length || /[^a-z0-9]/.test(texto[idx + norm.length]));
        }
        return texto.includes(norm);
      }),
    );
    if (parcial) return parcial;
  }

  return null;
}

/** Devuelve el degradado CSS para el encabezado de una tarjeta/cuenta. */
export function gradienteTarjeta(colorCustom?: string | null, brand?: BankBrand | null, esEfectivo = false): string {
  if (colorCustom && /^#[0-9a-fA-F]{6}$/.test(colorCustom)) {
    const fin = brand && brand.color.toLowerCase() === colorCustom.toLowerCase() ? brand.secondaryColor : "#121E18";
    return `linear-gradient(135deg, ${colorCustom} 0%, ${fin} 100%)`;
  }
  if (brand) {
    return `linear-gradient(135deg, ${brand.color} 0%, ${brand.secondaryColor} 100%)`;
  }
  if (esEfectivo) {
    return "linear-gradient(135deg, #286F50 0%, #163829 100%)";
  }
  return "linear-gradient(135deg, #1F4B38 0%, #12241C 100%)";
}
