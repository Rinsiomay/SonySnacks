import { ChevronDown, CircleUserRound, Package } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { SonySnackBrand } from "@/components/shared/sony-snack-brand";

import { adminNavigationIcons, type AdminNavigationItem, type NavigationLink } from "./navigation-link";

export interface AdminDesktopNavigationProps {
  homeHref: string;
  links: readonly AdminNavigationItem[];
  currentHref?: string;
  accountLabel?: string;
  accountLinks?: readonly NavigationLink[];
  accountAction?: ReactNode;
  workspaceLabel?: string;
  variant?: "bar" | "sidebar";
}

const focusOnDark = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-cream";
const sidebarItem = "flex min-h-11 w-full items-center gap-asah-8 rounded-lg px-asah-12 py-asah-4 text-sm font-medium [overflow-wrap:anywhere]";
const barItem = "inline-flex min-h-[44px] items-center gap-[7px] rounded-lg px-[11px] py-asah-4 text-[13px] font-medium [overflow-wrap:anywhere]";

export function AdminDesktopNavigation({
  homeHref,
  links,
  currentHref,
  accountLabel,
  accountLinks = [],
  accountAction,
  workspaceLabel,
  variant = "bar",
}: AdminDesktopNavigationProps) {
  const sidebar = variant === "sidebar";
  const navigationItem = sidebar ? sidebarItem : barItem;

  return (
    <header className={`hidden bg-asah-ink font-asah-sans text-asah-white min-[810px]:flex ${sidebar
      ? "min-w-0 flex-col gap-asah-24 px-asah-16 py-asah-24"
      : "min-h-[72px] flex-wrap items-center gap-x-asah-20 gap-y-asah-4 rounded-2xl px-asah-20 py-asah-8"}`}>
      <Link href={homeHref} className={`inline-flex items-center gap-asah-8 rounded-lg ${sidebar ? "min-h-asah-40" : "min-h-asah-44 text-[15px] font-bold"} ${focusOnDark}`}>
        {sidebar ? <SonySnackBrand variant="sidebar" /> : (
          <>
            <Package aria-hidden="true" size={20} className="shrink-0 text-asah-cream" />
            Sony Snack Admin
          </>
        )}
      </Link>
      {sidebar && workspaceLabel && (
        <p className="text-asah-dashboard-workspace font-[650] tracking-wider text-asah-cream uppercase">{workspaceLabel}</p>
      )}
      <nav aria-label="Navigasi admin">
        <ul className={sidebar ? "grid gap-asah-6" : "flex flex-wrap items-center gap-asah-8"}>
          {links.map(({ href, label, icon }) => {
            const Icon = adminNavigationIcons[icon];
            const content = <><Icon aria-hidden="true" size={16} className="shrink-0" />{label}</>;
            return (
              <li key={href ?? label} className="min-w-0">
                {href ? (
                  <Link
                    href={href}
                    aria-current={currentHref === href ? "page" : undefined}
                    className={`${navigationItem} hover:bg-asah-white/15 aria-[current=page]:bg-asah-cream aria-[current=page]:font-bold aria-[current=page]:text-asah-action-strong ${focusOnDark}`}
                  >
                    {content}
                  </Link>
                ) : <span role="link" aria-disabled="true" className={`${navigationItem} ${sidebar ? "text-asah-white" : "text-asah-white/70"}`}>{content}</span>}
              </li>
            );
          })}
        </ul>
      </nav>
      {accountLabel && (
        accountLinks.length > 0 || accountAction ? (
          <details className={`group relative ${sidebar ? "border-t border-asah-white/20 pt-asah-4" : "ml-auto"}`}>
            <summary className={`flex min-h-asah-44 cursor-pointer list-none items-center justify-between gap-asah-10 rounded-lg text-[13px] font-medium [overflow-wrap:anywhere] hover:bg-asah-white/15 [&::-webkit-details-marker]:hidden ${sidebar ? "" : "px-asah-4"} ${focusOnDark}`}>
              {sidebar && <CircleUserRound aria-hidden="true" size={20} className="shrink-0 text-asah-cream" />}
              <span className="min-w-0 flex-1">{accountLabel}</span>
              <ChevronDown aria-hidden="true" size={16} className="shrink-0 group-open:rotate-180" />
            </summary>
            <ul className={`absolute z-10 rounded-2xl border border-asah-line bg-asah-white p-asah-4 text-[13px] font-medium text-asah-ink shadow-sm ${sidebar
              ? "inset-x-0 mt-asah-8"
              : "right-0 mt-asah-8 w-max min-w-40 max-w-64"}`}>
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
              {accountAction && <li>{accountAction}</li>}
            </ul>
          </details>
        ) : (
          <span className="ml-auto text-[13px] font-medium [overflow-wrap:anywhere]">{accountLabel}</span>
        )
      )}
    </header>
  );
}
