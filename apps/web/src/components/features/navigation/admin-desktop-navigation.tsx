import { ChevronDown, Package } from "lucide-react";
import Link from "next/link";

import { adminNavigationIcons, type AdminNavigationLink, type NavigationLink } from "./navigation-link";

export interface AdminDesktopNavigationProps {
  homeHref: string;
  links: readonly AdminNavigationLink[];
  currentHref?: string;
  accountLabel?: string;
  accountLinks?: readonly NavigationLink[];
}

const focusOnDark = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-cream";

export function AdminDesktopNavigation({
  homeHref,
  links,
  currentHref,
  accountLabel,
  accountLinks = [],
}: AdminDesktopNavigationProps) {
  return (
    <header className="hidden min-h-[72px] flex-wrap items-center gap-x-asah-20 gap-y-asah-4 rounded-2xl bg-asah-ink px-asah-20 py-asah-8 font-asah-sans text-asah-white min-[810px]:flex">
      <Link href={homeHref} className={`inline-flex min-h-[44px] items-center gap-asah-8 rounded-lg text-[15px] font-bold ${focusOnDark}`}>
        <Package aria-hidden="true" size={20} className="shrink-0 text-asah-cream" />
        Sony Snack Admin
      </Link>
      <nav aria-label="Navigasi admin">
        <ul className="flex flex-wrap items-center gap-asah-8">
          {links.map(({ href, label, icon }) => {
            const Icon = adminNavigationIcons[icon];
            return (
              <li key={href} className="min-w-0">
                <Link
                  href={href}
                  aria-current={currentHref === href ? "page" : undefined}
                  className={`inline-flex min-h-[44px] items-center gap-[7px] rounded-lg px-[11px] py-asah-4 text-[13px] font-medium [overflow-wrap:anywhere] hover:bg-asah-white/15 aria-[current=page]:bg-asah-cream aria-[current=page]:font-bold aria-[current=page]:text-asah-action-strong ${focusOnDark}`}
                >
                  <Icon aria-hidden="true" size={16} className="shrink-0" />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {accountLabel && (
        accountLinks.length > 0 ? (
          <details className="group relative ml-auto">
            <summary className={`flex min-h-[44px] cursor-pointer list-none items-center gap-asah-8 rounded-lg px-asah-4 text-[13px] font-medium [overflow-wrap:anywhere] hover:bg-asah-white/15 [&::-webkit-details-marker]:hidden ${focusOnDark}`}>
              {accountLabel}
              <ChevronDown aria-hidden="true" size={16} className="shrink-0 group-open:rotate-180" />
            </summary>
            <ul className="absolute right-0 z-10 mt-asah-8 w-max min-w-40 max-w-64 rounded-2xl border border-asah-line bg-asah-white p-asah-4 text-[13px] font-medium text-asah-ink shadow-sm">
              {accountLinks.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="flex min-h-[44px] items-center rounded-lg px-asah-12 [overflow-wrap:anywhere] hover:bg-asah-cream focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-asah-action-strong"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <span className="ml-auto text-[13px] font-medium [overflow-wrap:anywhere]">{accountLabel}</span>
        )
      )}
    </header>
  );
}
