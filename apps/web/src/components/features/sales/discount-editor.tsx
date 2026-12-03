"use client";

import { useId, type ChangeEvent, type ReactNode } from "react";

import { TextField } from "@/components/shared/field";
import { CurrencyInput } from "@/components/shared/number-fields";

export type DiscountValue = {
  type: "rp" | "persen";
  value: string;
};

export type DiscountEditorProps = {
  scope: "item" | "transaction";
  value: DiscountValue;
  onChange: (discount: DiscountValue) => void;
  basis?: string;
  hint?: string;
  deduction?: ReactNode;
  error?: string;
  disabled?: boolean;
};

const unitChoices = [
  { type: "rp", label: "Rp", accessibleLabel: "Rupiah" },
  { type: "persen", label: "%", accessibleLabel: "Persen" },
] as const;

export function DiscountEditor({
  scope,
  value,
  onChange,
  basis,
  hint,
  deduction,
  error,
  disabled,
}: DiscountEditorProps) {
  const titleId = useId();
  const basisId = `${titleId}-basis`;
  const isItem = scope === "item";
  const title = isItem ? "Diskon item" : "Diskon transaksi";
  const defaultBasis = isItem ? "Berlaku untuk subtotal item ini." : "Berlaku untuk subtotal setelah diskon item.";

  const amountField = {
    fieldClassName: "border-0! bg-transparent! p-0!",
    "aria-describedby": basisId,
    hint,
    value: value.value,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      onChange({ type: value.type, value: event.target.value });
    },
    error,
    disabled,
    required: false,
  };

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className="grid gap-[7px] rounded-lg border border-asah-line bg-asah-surface p-asah-10 font-asah-sans"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(94px,1.1fr)] items-center gap-asah-6">
        <p id={titleId} className="wrap-anywhere text-[13px] font-bold text-asah-ink">{title}</p>
        <div role="group" aria-label="Satuan diskon" className="flex justify-between gap-asah-6">
          {unitChoices.map((unit) => {
            const selected = value.type === unit.type;

            return (
              <button
                key={unit.type}
                type="button"
                aria-label={unit.accessibleLabel}
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => {
                  if (!selected) onChange({ type: unit.type, value: "" });
                }}
                className={`size-11 rounded-lg border text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-blue disabled:opacity-50 ${selected ? "border-asah-action-strong bg-asah-cream text-asah-action-strong" : "border-asah-line bg-asah-white text-asah-text-secondary"}`}
              >
                {unit.label}
              </button>
            );
          })}
        </div>
      </div>

      {value.type === "rp" ? (
        <CurrencyInput label="Nilai diskon" {...amountField} />
      ) : (
        <TextField
          label={<>Nilai diskon<span className="sr-only"> dalam persen</span></>}
          inputMode="decimal"
          trailing="%"
          {...amountField}
        />
      )}
      <p id={basisId} className="text-xs text-asah-text-secondary">{basis ?? defaultBasis}</p>
      {!error && deduction != null && (
        <p className="text-[13px] font-[650] text-asah-action-strong">Potongan {deduction}</p>
      )}
    </div>
  );
}
