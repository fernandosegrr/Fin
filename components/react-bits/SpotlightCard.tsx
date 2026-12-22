"use client";

import type { HTMLAttributes, ReactNode } from "react";

interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  spotlightColor?: string;
}

export function SpotlightCard({
  children,
  className = "",
  spotlightColor = "var(--line)",
  style,
  ...props
}: SpotlightCardProps) {
  return (
    <div
      className={`finance-card relative overflow-hidden ${className}`}
      style={{ ...style, borderTopColor: spotlightColor }}
      {...props}
    >
      {children}
    </div>
  );
}
