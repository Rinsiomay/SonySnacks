import { ArrowRight, CircleAlert, CircleCheck, LoaderCircle, PackageOpen, Plus, RotateCw, type LucideIcon } from "lucide-react";
import type { MouseEventHandler } from "react";
import { Button, buttonClassName } from "./button";

const views = {
  loading: { icon: LoaderCircle, color: "bg-asah-info-bg text-asah-info", actionIcon: null },
  empty: { icon: PackageOpen, color: "bg-asah-cream text-asah-action-strong", actionIcon: Plus },
  error: { icon: CircleAlert, color: "bg-asah-error-bg text-asah-error", actionIcon: RotateCw },
  success: { icon: CircleCheck, color: "bg-asah-success-bg text-asah-success", actionIcon: ArrowRight },
};

type FeedbackAction = { label: string; icon?: LucideIcon; appearance?: "outlined" | "primary" } & (
  | { href: string; onClick?: never }
  | { href?: never; onClick: MouseEventHandler<HTMLButtonElement> }
);

interface FeedbackStateProps {
  state: keyof typeof views;
  title: string;
  description?: string;
  action?: FeedbackAction;
  variant?: "card" | "embedded";
  icon?: LucideIcon;
}

export function FeedbackState({ state, title, description, action, variant = "card", icon }: FeedbackStateProps) {
  const { icon: defaultIcon, color, actionIcon } = views[state];
  const StateIcon = icon ?? defaultIcon;
  const ActionIcon = action?.icon ?? actionIcon;
  const loading = state === "loading";
  const outlined = action?.appearance === "outlined";
  const actionStyle = outlined
    ? { variant: "secondary" as const, size: "sm" as const, className: "border-asah-line!" }
    : { variant: action?.appearance === "primary" ? "primary" as const : "subtle" as const, size: "sm" as const };
  const actionContent = action && ActionIcon && (
    <><ActionIcon aria-hidden="true" className={outlined ? "text-asah-action-strong" : undefined} size={16} />{action.label}</>
  );

  return (
    <div className={`flex min-w-0 flex-col items-start gap-asah-8 rounded-2xl font-asah-sans ${variant === "embedded" ? "bg-asah-surface p-asah-14" : "min-h-48 border border-asah-line bg-asah-white p-3.5"}`}>
      <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-lg ${color}`}>
        <StateIcon size={20} className={loading ? "motion-safe:animate-spin" : undefined} />
      </span>
      <div role={state === "error" ? "alert" : "status"} className="space-y-asah-8">
        <p className={`text-[15px] font-bold wrap-break-word text-asah-ink ${variant === "embedded" ? "leading-asah-18" : "leading-snug"}`}>{title}</p>
        {description && <p className="text-[13px] leading-[1.45] wrap-break-word text-asah-text-secondary">{description}</p>}
      </div>
      {loading && (
        <div aria-hidden="true" className="w-full space-y-[7px] pt-[5px]">
          <div className="h-2 rounded-lg bg-asah-line" />
          <div className="h-2 w-[110px] max-w-full rounded-lg bg-asah-line" />
        </div>
      )}
      {actionContent && (action?.href !== undefined
        ? <a href={action.href} className={buttonClassName(actionStyle)}>{actionContent}</a>
        : <Button onClick={action?.onClick} {...actionStyle}>{actionContent}</Button>)}
    </div>
  );
}
