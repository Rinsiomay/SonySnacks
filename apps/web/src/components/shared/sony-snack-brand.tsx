import { Package } from "lucide-react";

const variants = {
  default: { label: "text-asah-label", mark: "size-asah-32" },
  masthead: { label: "text-lg/6", mark: "size-asah-36" },
  sidebar: { label: "text-lg/6", mark: "size-asah-40" },
};

export function SonySnackBrand({ variant = "default" }: { variant?: keyof typeof variants }) {
  const { label, mark } = variants[variant];

  return (
    <span className={`inline-flex min-w-0 items-center gap-asah-10 font-bold ${label}`}>
      <span className={`grid shrink-0 place-items-center rounded-lg bg-asah-cream text-asah-action-strong ${mark}`}>
        <Package aria-hidden="true" size={20} />
      </span>
      <span className="wrap-break-word">Sony Snack</span>
    </span>
  );
}
