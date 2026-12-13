import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export function PageBackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-asah-44 w-fit items-center gap-asah-6 rounded-lg text-[13px] font-semibold text-asah-action-strong hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-blue">
      <ArrowLeft size={16} aria-hidden="true" />{label}
    </Link>
  );
}

interface PageHeaderProps {
  title: string;
  breadcrumb?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  variant?: "card" | "plain";
}

export function PageHeader({ title, breadcrumb, description, action, variant = "card" }: PageHeaderProps) {
  const plain = variant === "plain";

  return (
    <header className={`flex flex-col items-start gap-asah-20 font-asah-sans sm:flex-row sm:items-center ${plain
      ? ""
      : "rounded-2xl border border-asah-line bg-asah-white p-asah-20"}`}>
      <div className="min-w-0 flex-1 space-y-asah-5">
        {breadcrumb && <div className={plain ? "text-asah-dashboard-kicker text-asah-action-strong" : "text-xs font-medium text-asah-text-secondary"}>{breadcrumb}</div>}
        <h1 className={`font-bold wrap-break-word text-asah-ink ${plain ? "text-asah-dashboard-heading min-[810px]:text-asah-dashboard-heading-desktop" : "text-[27px] leading-tight"}`}>{title}</h1>
        {description && <div className={`text-asah-text-secondary ${plain ? "text-sm/5" : "text-[13px] leading-[1.45]"}`}>{description}</div>}
      </div>
      {action && <div className="max-w-full shrink-0">{action}</div>}
    </header>
  );
}
