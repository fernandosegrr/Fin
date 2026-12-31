import type { NextConfig } from "next";
import path from "node:path";

// Las pruebas E2E compilan aparte para no mezclar nunca su Supabase local con
// el `.next` que se despliega, y dejan los tipos a `npm run typecheck`. Sin la variable, la configuración no cambia.
const carpetaE2E = process.env.NEXT_DIST_DIR;

const nextConfig: NextConfig = {
  ...(carpetaE2E
    ? { distDir: carpetaE2E, typescript: { tsconfigPath: "tsconfig.e2e.json", ignoreBuildErrors: true } }
    // Necesario para @opennextjs/cloudflare (--skipNextBuild).
    : { output: "standalone" as const }),
  // Ancla la raíz del workspace a este proyecto: evita que Next.js la infiera
  // mal si existe otro package-lock.json más arriba en el árbol de carpetas.
  outputFileTracingRoot: path.join(__dirname),
  // Cloudflare Workers no ejecuta el servidor de sharp por defecto; mantiene compatibilidad con <img>/<Image>.
  images: {
    unoptimized: true,
  },
  poweredByHeader: false,
  // Evita empaquetar drivers/CLI de Prisma usados solo en scripts locales dentro del bundle del Worker.
  serverExternalPackages: ["@prisma/client", "prisma", "pg"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          // No restringe scripts (Next los inserta en línea); cierra incrustación, <base> y envíos a otros sitios.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
        ],
      },
      {
        source: "/icons/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/logos/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      {
        source: "/manifest.json",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
