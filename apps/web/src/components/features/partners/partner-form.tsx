"use client";

import { useState, type FormEvent } from "react";
import { SelectField, TextAreaField, TextField } from "@/components/shared/field";
import { focusField, PartnerFormCard } from "./form-card";

type PartnerType = "toko" | "sales";

export interface PartnerFormValues {
  name: string;
  type: "" | PartnerType;
  contact: string;
  termsNote: string;
}

type PartnerFormErrors = Partial<Record<keyof PartnerFormValues, string>>;

export interface PartnerFormProps {
  mode: "tambah" | "edit";
  values: PartnerFormValues;
  errors?: PartnerFormErrors;
  disabled?: boolean;
  onChange: (values: PartnerFormValues) => void;
  onSubmit: (values: PartnerFormValues & { type: PartnerType }) => void;
  onCancel: () => void;
}

export function PartnerForm({
  mode,
  values,
  errors,
  disabled = false,
  onChange,
  onSubmit,
  onCancel,
}: PartnerFormProps) {
  const [showRequiredErrors, setShowRequiredErrors] = useState(false);

  const name = values.name.trim();
  const type = values.type;
  const nameError = errors?.name || (showRequiredErrors && !name ? "Nama mitra wajib diisi." : undefined);
  const typeError = errors?.type || (showRequiredErrors && !type ? "Pilih jenis Toko atau Sales." : undefined);
  const hasErrors = Boolean(nameError || typeError || errors?.contact || errors?.termsNote);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (disabled || hasErrors) {
      return;
    }

    if (!name || !type) {
      setShowRequiredErrors(true);
      focusField(event.currentTarget, name ? "type" : "name");
      return;
    }

    setShowRequiredErrors(false);
    onSubmit({ ...values, name, type });
  }

  return (
    <PartnerFormCard
      title="Informasi mitra"
      description="Field bertanda * wajib diisi."
      submitLabel={mode === "edit" ? "Simpan perubahan" : "Simpan mitra"}
      submitDisabled={disabled || hasErrors}
      onSubmit={handleSubmit}
      onCancel={onCancel}
    >
      <TextField
        name="name"
        label="Nama mitra"
        value={values.name}
        placeholder="Contoh: Toko A"
        required
        error={nameError}
        onChange={(event) => onChange({ ...values, name: event.currentTarget.value })}
      />

      <SelectField
        name="type"
        label="Jenis mitra"
        value={type}
        required
        error={typeError}
        onChange={(event) => {
          const nextType = event.currentTarget.value;
          onChange({ ...values, type: nextType === "toko" || nextType === "sales" ? nextType : "" });
        }}
      >
        <option value="" disabled>Pilih Toko atau Sales</option>
        <option value="toko">Toko</option>
        <option value="sales">Sales</option>
      </SelectField>

      <TextField
        name="contact"
        label="Kontak (opsional)"
        value={values.contact}
        placeholder="Nomor telepon atau email"
        error={errors?.contact}
        onChange={(event) => onChange({ ...values, contact: event.currentTarget.value })}
      />

      <TextAreaField
        name="terms_note"
        label="Catatan ketentuan (opsional)"
        value={values.termsNote}
        placeholder="Contoh: Ketentuan pembayaran"
        rows={mode === "edit" ? 4 : 3}
        error={errors?.termsNote}
        onChange={(event) => onChange({ ...values, termsNote: event.currentTarget.value })}
      />
    </PartnerFormCard>
  );
}
