import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  breadcrumb?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  variant?: "card" | "plain";
}

export function PageHeader({ title, breadcrumb, description, action, variant = "card" }: PageHeaderProps) {
  return (
    <header className={`flex flex-col items-start gap-asah-20 font-asah-sans sm:flex-row sm:items-center ${variant === "card"
      ? "rounded-2xl border border-asah-line bg-asah-white p-asah-20"
      : ""}`}>
      <div className="min-w-0 flex-1 space-y-[5px]">
        {breadcrumb && <div className="text-xs font-medium text-asah-text-secondary">{breadcrumb}</div>}
        <h1 className="text-[27px] leading-tight font-bold wrap-break-word text-asah-ink">{title}</h1>
        {description && <div className="text-[13px] leading-[1.45] text-asah-text-secondary">{description}</div>}
      </div>
      {action && <div className="max-w-full shrink-0">{action}</div>}
    </header>
  );
}
