"use client";

import { useId, type FormEventHandler, type ReactNode } from "react";
import { Button } from "@/components/shared/button";

interface PartnerFormCardProps {
  title: string;
  description: string;
  children: ReactNode;
  submitLabel: string;
  submitDisabled: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onCancel: () => void;
}

export function PartnerFormCard({
  title,
  description,
  children,
  submitLabel,
  submitDisabled,
  onSubmit,
  onCancel,
}: PartnerFormCardProps) {
  const titleId = useId();
  const descriptionId = useId();

  return (
    <form
      noValidate
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onSubmit={onSubmit}
      className="grid min-w-0 gap-3.5 rounded-2xl border border-asah-line bg-asah-white p-asah-16 font-asah-sans text-asah-text-primary"
    >
      <header className="grid gap-asah-4">
        <h2 id={titleId} className="text-[1.1875rem] leading-tight font-bold">
          {title}
        </h2>
        <p id={descriptionId} className="text-[0.8125rem] text-asah-text-secondary">
          {description}
        </p>
      </header>

      {children}

      <div className="flex flex-wrap items-center justify-between gap-asah-8 border-t border-asah-line pt-asah-10">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Batal
        </Button>
        <Button type="submit" disabled={submitDisabled}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function focusField(form: HTMLFormElement, name: string) {
  const field = form.elements.namedItem(name);

  if (field instanceof HTMLElement) {
    field.focus();
  }
}
