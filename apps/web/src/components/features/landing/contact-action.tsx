import type { ReactNode } from "react";

export function ContactAction({ href, className, children }: { href?: string | null; className: string; children: ReactNode }) {
  return href ? (
    <a href={href} className={className} target="_blank" rel="noreferrer">{children}</a>
  ) : (
    <button type="button" disabled className={className}>{children}</button>
  );
}
