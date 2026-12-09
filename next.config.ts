import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Necesario para @opennextjs/cloudflare (--skipNextBuild).
  output: "standalone",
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
        ],
      },
      {
        source: "/icons/:path*",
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
