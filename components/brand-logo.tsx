import Image from "next/image";
import Link from "next/link";

interface BrandLogoProps {
  variant?: "icon" | "compact" | "full" | "hero";
  tone?: "default" | "light";
  className?: string;
  withGlow?: boolean;
  withLink?: boolean;
}

export function BrandLogo({
  variant = "compact",
  tone = "default",
  className = "",
  withGlow = false,
  withLink = false,
}: BrandLogoProps) {
  const toneClass = tone === "light" ? "brand-logo--light" : "";
  const glowClass = withGlow ? "brand-logo--glow" : "";
  const content = (
    <span className={`brand-logo brand-logo--${variant} ${toneClass} ${glowClass} ${className}`.trim()}>
      <span className="brand-mark" aria-hidden="true">
        <Image src="/icons/logo-156.webp" alt="" width={52} height={52} priority className="h-full w-full object-cover" />
      </span>
      {variant !== "icon" && (
        <span className="brand-wordmark">
          Nex<em className="brand-wordmark-accent">Fin</em>
          {(variant === "full" || variant === "hero") && <span>Finanzas personales</span>}
        </span>
      )}
    </span>
  );

  return withLink ? (
    <Link href="/dashboard" aria-label="NexFin · Ir al inicio" className="inline-flex rounded-xl">
      {content}
    </Link>
  ) : (
    content
  );
}
