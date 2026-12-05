import { Package } from "lucide-react";

export function SonySnackBrand() {
  return (
    <span className="inline-flex min-w-0 items-center gap-asah-10 text-asah-label font-bold">
      <span className="grid size-asah-32 shrink-0 place-items-center rounded-lg bg-asah-cream text-asah-action-strong">
        <Package aria-hidden="true" size={20} />
      </span>
      <span className="wrap-break-word">Sony Snack</span>
    </span>
  );
}
