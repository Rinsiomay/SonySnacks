"use client";

import { useState, type ReactNode } from "react";
import { TextField, type TextFieldProps } from "./field";

interface QuantityInputProps extends Omit<TextFieldProps, "label" | "type" | "min" | "max" | "step" | "value" | "defaultValue" | "onChange" | "trailing"> {
  label?: ReactNode;
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
  unit?: string;
}

export function QuantityInput({
  label = "Jumlah",
  value,
  min = 1,
  max,
  unit,
  hint = "Isi bilangan bulat.",
  required = true,
  onValueChange,
  ...props
}: QuantityInputProps) {
  const [draft, setDraft] = useState<{ source: number; text: string } | null>(null);

  return (
    <TextField
      {...props}
      label={unit ? <>{label}<span className="sr-only"> dalam {unit}</span></> : label}
      hint={hint}
      required={required}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      trailing={unit}
      value={draft?.source === value ? draft.text : value}
      onChange={(event) => {
        const input = event.currentTarget;
        const next = input.valueAsNumber;
        if (input.validity.valid && Number.isSafeInteger(next)) {
          setDraft(null);
          onValueChange(next);
        } else {
          setDraft({ source: value, text: input.value });
        }
      }}
    />
  );
}

type CurrencyInputProps = Omit<TextFieldProps, "label" | "type" | "inputMode" | "leading"> & { label?: ReactNode };

export function CurrencyInput({ label = "Harga satuan", required = true, ...props }: CurrencyInputProps) {
  return (
    <TextField
      {...props}
      label={<>{label}<span className="sr-only"> dalam rupiah</span></>}
      required={required}
      type="text"
      inputMode="numeric"
      leading="Rp"
    />
  );
}
