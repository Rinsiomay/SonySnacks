import { MessageCircle, Package } from "lucide-react";
import Link from "next/link";

import { SonySnackWordmark } from "@/components/shared/sony-snack-wordmark";

import type { NavigationLink } from "./navigation-link";

export interface PublicHeaderProps {
  homeHref: string;
  links: readonly NavigationLink[];
  contactHref: string;
  currentHref?: string;
  brandName?: string;
  contactLabel?: string;
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-action-strong";

export function PublicHeader({
  homeHref,
  links,
  contactHref,
  currentHref,
  brandName = "Sony Snack",
  contactLabel = "Hubungi kami",
}: PublicHeaderProps) {
  return (
    <header className="flex min-h-[72px] flex-wrap items-center gap-x-asah-24 gap-y-asah-4 rounded-2xl border border-asah-line bg-asah-white px-asah-20 py-asah-8 font-asah-sans text-asah-ink">
      <Link
        href={homeHref}
        className={`inline-flex min-h-[44px] min-w-0 basis-full items-center gap-asah-8 rounded-lg text-lg min-[640px]:basis-auto font-bold [overflow-wrap:anywhere] ${focus}`}
      >
        {brandName === "Sony Snack" ? <SonySnackWordmark /> : (
          <>
            <Package aria-hidden="true" size={21} className="shrink-0 text-asah-action-strong" />
            {brandName}
          </>
        )}
      </Link>
      <nav aria-label="Navigasi publik" className="mr-auto min-w-0 min-[640px]:mr-0 min-[640px]:ml-auto">
        <ul className="flex flex-wrap gap-x-asah-12 gap-y-asah-4 min-[640px]:gap-x-asah-24">
          {links.map(({ href, label }) => (
            <li key={href} className="min-w-0">
              <Link
                href={href}
                aria-current={currentHref === href ? "page" : undefined}
                className={`inline-flex min-h-[44px] items-center rounded-sm text-sm font-medium text-asah-text-secondary [overflow-wrap:anywhere] hover:text-asah-action-strong aria-[current=page]:font-bold aria-[current=page]:text-asah-action-strong ${focus}`}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <a
        href={contactHref}
        className={`ml-auto inline-flex min-h-[44px] min-w-0 items-center gap-asah-8 rounded-lg bg-asah-action-strong px-asah-16 py-asah-8 text-[13px] font-semibold text-asah-white [overflow-wrap:anywhere] hover:bg-asah-ink min-[640px]:ml-0 ${focus}`}
      >
        <MessageCircle aria-hidden="true" size={16} className="shrink-0" />
        {contactLabel}
      </a>
    </header>
  );
}
