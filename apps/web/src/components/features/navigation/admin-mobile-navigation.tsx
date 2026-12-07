"use client";

import { ArrowRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { type KeyboardEvent, type ReactNode, type Ref, useEffect, useId, useRef, useState } from "react";

import { adminNavigationIcons, type AdminNavigationItem } from "./navigation-link";

export interface AdminMobileNavigationProps {
  links: readonly AdminNavigationItem[];
  currentHref?: string;
  menuLinks?: readonly AdminNavigationItem[];
  menuAction?: ReactNode;
}

export interface AdminMobileMenuPanelProps {
  links: readonly AdminNavigationItem[];
  currentHref?: string;
  onClose: () => void;
  closeButtonRef?: Ref<HTMLButtonElement>;
  action?: ReactNode;
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-asah-action-strong";
const navigationItem = "flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-[3px] rounded-2xl px-asah-4 py-asah-4 text-center text-[11px] leading-tight [overflow-wrap:anywhere]";
const menuItem = "flex min-h-asah-48 items-center gap-asah-10 border-b border-asah-line px-asah-10 py-asah-4 text-sm font-[650]";

export function AdminMobileMenuPanel({
  links,
  currentHref,
  onClose,
  closeButtonRef,
  action,
}: AdminMobileMenuPanelProps) {
  return (
    <div className="space-y-asah-6 rounded-2xl bg-asah-white p-asah-12 font-asah-sans text-asah-ink inset-ring inset-ring-asah-line">
      <div aria-hidden="true" className="grid h-asah-12 place-items-center">
        <div className="h-asah-4 w-asah-32 rounded-full bg-asah-line" />
      </div>
      <div className="flex min-h-asah-44 items-center justify-between gap-asah-12">
        <p className="text-[19px] font-bold">Menu</p>
        <button
          type="button"
          ref={closeButtonRef}
          aria-label="Tutup menu"
          onClick={onClose}
          className={`flex size-[44px] shrink-0 items-center justify-center rounded-lg bg-asah-surface hover:bg-asah-cream ${focus}`}
        >
          <X aria-hidden="true" size={20} />
        </button>
      </div>
      <nav aria-label="Menu admin">
        <ul className="space-y-asah-6">
          {links.map(({ href, label, icon }) => {
            const Icon = adminNavigationIcons[icon];
            const content = <>
              <Icon aria-hidden="true" size={19} className="shrink-0" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
            </>;
            return (
              <li key={href ?? label}>
                {href ? (
                  <Link
                    href={href}
                    aria-current={currentHref === href ? "page" : undefined}
                    onClick={onClose}
                    className={`${menuItem} hover:bg-asah-surface aria-[current=page]:bg-asah-cream aria-[current=page]:text-asah-action-strong ${focus}`}
                  >
                    {content}
                    <ArrowRight aria-hidden="true" size={16} className="shrink-0 text-asah-text-secondary" />
                  </Link>
                ) : (
                  <span role="link" aria-disabled="true" className={menuItem}>
                    {content}
                    <ArrowRight aria-hidden="true" size={16} className="shrink-0 text-asah-text-secondary" />
                  </span>
                )}
              </li>
            );
          })}
          {action && <li>{action}</li>}
        </ul>
      </nav>
    </div>
  );
}

export function AdminMobileNavigation({
  links,
  currentHref,
  menuLinks = [],
  menuAction,
}: AdminMobileNavigationProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const hasMenu = menuLinks.length > 0 || Boolean(menuAction);
  const menuVisible = open && hasMenu;
  const menuIsCurrent = menuLinks.some(({ href }) => href !== undefined && href === currentHref);

  useEffect(() => {
    if (menuVisible) closeButtonRef.current?.focus();
  }, [menuVisible]);

  function closeMenu() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && menuVisible) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
    }
  }

  return (
    <div onKeyDown={onKeyDown} className="font-asah-sans min-[810px]:hidden">
      {hasMenu && (
        <div id={panelId} hidden={!menuVisible} className="mb-asah-8">
          <AdminMobileMenuPanel
            links={menuLinks}
            currentHref={currentHref}
            closeButtonRef={closeButtonRef}
            onClose={closeMenu}
            action={menuAction}
          />
        </div>
      )}
      <nav aria-label="Navigasi admin" className="rounded-3xl border border-asah-line bg-asah-white px-asah-6 py-[5px]">
        <ul className="flex gap-asah-4">
          {links.map(({ href, label, icon }) => {
            const Icon = adminNavigationIcons[icon];
            const content = <><Icon aria-hidden="true" size={22} className="shrink-0" />{label}</>;
            return (
              <li key={href ?? label} className="min-w-0 flex-1">
                {href ? (
                  <Link
                    href={href}
                    aria-current={currentHref === href ? "page" : undefined}
                    className={`${navigationItem} font-[550] text-asah-text-secondary hover:bg-asah-surface aria-[current=page]:bg-asah-cream aria-[current=page]:font-bold aria-[current=page]:text-asah-action-strong ${focus}`}
                  >
                    {content}
                  </Link>
                ) : <span role="link" aria-disabled="true" className={`${navigationItem} text-asah-text-secondary`}>{content}</span>}
              </li>
            );
          })}
          {hasMenu && (
            <li className="min-w-0 flex-1">
              <button
                type="button"
                ref={triggerRef}
                aria-expanded={menuVisible}
                aria-controls={panelId}
                onClick={() => setOpen(!menuVisible)}
                className={`${navigationItem} w-full font-semibold hover:bg-asah-surface aria-expanded:bg-asah-cream aria-expanded:font-bold aria-expanded:text-asah-action-strong ${menuIsCurrent ? "bg-asah-cream text-asah-action-strong" : "text-asah-ink"} ${focus}`}
              >
                <Menu aria-hidden="true" size={22} className="shrink-0" />
                Menu
              </button>
            </li>
          )}
        </ul>
      </nav>
    </div>
  );
}
