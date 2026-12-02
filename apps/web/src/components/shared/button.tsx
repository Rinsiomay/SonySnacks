import type { ComponentProps } from "react";

const variants = {
  primary: "border-transparent bg-asah-action-strong text-asah-white enabled:hover:bg-asah-action-strong/90",
  secondary: "border-asah-muted bg-asah-white text-asah-ink enabled:hover:bg-asah-surface",
  ghost: "border-transparent bg-transparent text-asah-ink enabled:hover:bg-asah-surface",
  subtle: "border-transparent bg-asah-surface text-asah-ink hover:bg-asah-line",
  danger: "border-asah-error bg-asah-error-bg text-asah-error enabled:hover:bg-asah-error/15",
};

const sizes = {
  sm: "gap-asah-6 px-asah-12",
  md: "gap-asah-8 px-asah-16",
};

interface ButtonStyle {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string;
}

export function buttonClassName({
  variant = "primary",
  size = "md",
  className,
}: ButtonStyle = {}) {
  return [
    "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border text-center font-asah-sans text-[13px] leading-snug font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-blue disabled:cursor-default disabled:opacity-55",
    variants[variant],
    sizes[size],
    className,
  ].filter(Boolean).join(" ");
}

type ButtonProps = ComponentProps<"button"> & ButtonStyle;

export function Button({ type = "button", variant, size, className, ...props }: ButtonProps) {
  return <button type={type} className={buttonClassName({ variant, size, className })} {...props} />;
}
