import type { ReactNode } from "react";

import { SonySnackBrand } from "@/components/shared/sony-snack-brand";

export function InventoryWizardShell({ name, editing = false, children }: {
  name: string;
  editing?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-asah-surface font-asah-sans text-asah-ink">
      <header className={`flex items-center justify-between gap-asah-12 bg-asah-ink px-asah-20 py-asah-10 text-asah-white min-[810px]:min-h-asah-64 min-[810px]:px-asah-32 ${editing ? "min-h-[72px]" : "min-h-asah-64"}`}>
        <SonySnackBrand variant="masthead" />
        <p className="text-right text-xs font-medium wrap-break-word">{name}</p>
      </header>
      <main className={`mx-auto grid w-full max-w-[944px] flex-1 content-start gap-asah-16 px-asah-20 pb-asah-24 has-[>[data-page-loading]]:content-stretch min-[810px]:px-asah-24 min-[810px]:pb-asah-32 ${editing ? "pt-asah-20 min-[810px]:pt-asah-24" : "pt-asah-12 min-[810px]:pt-asah-20"}`}>
        {children}
      </main>
    </div>
  );
}
