"use client";

import { LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ProductPicker } from "@/components/shared/entity-picker";
import { CurrencyInput } from "@/components/shared/number-fields";
import { focusField, PartnerFormCard } from "./form-card";

export interface PartnerPriceOption {
  value: string;
  label: string;
  unit: string;
}

export interface PartnerPriceValues {
  productId: string;
  salePrice: string;
}

type PartnerPriceErrors = Partial<Record<keyof PartnerPriceValues, string>>;

export interface PartnerPriceRowProps {
  value: PartnerPriceValues;
  options: readonly PartnerPriceOption[];
  errors?: PartnerPriceErrors;
  productLocked?: boolean;
  onChange: (value: PartnerPriceValues) => void;
}

export interface PartnerPriceFormProps extends PartnerPriceRowProps {
  partnerName: string;
  disabled?: boolean;
  onSubmit: (value: PartnerPriceValues) => void;
  onCancel: () => void;
}

function PartnerPriceFields({
  value,
  options,
  errors,
  productLocked,
  onChange,
  stacked = false,
}: PartnerPriceRowProps & { stacked?: boolean }) {
  const unit = options.find((option) => option.value === value.productId)?.unit;

  return (
    <>
      <ProductPicker
        label="Produk"
        name="product_id"
        options={options}
        value={value.productId}
        placeholder="Pilih produk"
        required
        disabled={productLocked}
        error={errors?.productId}
        onChange={(event) => onChange({ ...value, productId: event.currentTarget.value })}
      />

      {stacked ? (
        <output
          aria-label="Satuan produk"
          className="flex min-w-0 items-center gap-asah-8 rounded-lg bg-asah-surface p-asah-10"
        >
          <LockKeyhole size={16} aria-hidden="true" className="shrink-0 text-asah-text-secondary" />
          <span className="grid gap-asah-4">
            <span className="text-[0.8125rem] font-semibold">Satuan: {unit || "—"}</span>
            <span className="text-xs text-asah-text-secondary">Mengikuti produk yang dipilih.</span>
          </span>
        </output>
      ) : (
        <div className="grid min-w-0 content-start gap-asah-6">
          <span className="text-[0.8125rem] font-semibold">Satuan otomatis</span>
          <output
            aria-label="Satuan otomatis"
            className="flex min-h-[46px] min-w-0 items-center gap-asah-8 rounded-lg border border-asah-line bg-asah-surface px-asah-10 text-asah-label text-asah-text-secondary"
          >
            <LockKeyhole size={14} aria-hidden="true" className="shrink-0" />
            <span className="wrap-anywhere">{unit || "—"}</span>
          </output>
        </div>
      )}

      <CurrencyInput
        label="Harga jual per satuan"
        name="sale_price"
        value={value.salePrice}
        required
        placeholder="Masukkan harga"
        error={errors?.salePrice}
        hint={stacked ? (unit ? "Harga per " + unit + ", bukan total penjualan." : "Masukkan harga untuk satu satuan produk.") : undefined}
        onChange={(event) => onChange({ ...value, salePrice: event.currentTarget.value })}
      />
    </>
  );
}

export function PartnerPriceRow(props: PartnerPriceRowProps) {
  return (
    <div className="@container min-w-0 rounded-2xl border border-asah-line bg-asah-white p-asah-12 font-asah-sans text-asah-text-primary">
      <div className="grid gap-asah-12 @min-[36rem]:grid-cols-[minmax(0,1fr)_8.25rem_minmax(0,1.25fr)]">
        <PartnerPriceFields {...props} />
      </div>
    </div>
  );
}

export function PartnerPriceForm({
  partnerName,
  disabled = false,
  onSubmit,
  onCancel,
  ...fields
}: PartnerPriceFormProps) {
  const [showRequiredErrors, setShowRequiredErrors] = useState(false);

  const { value, options, errors } = fields;
  const price = value.salePrice.trim();
  const validProduct = options.some((option) => option.value === value.productId);
  const validPrice = /^(?:[0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+)$/.test(price);
  const productError = validProduct ? undefined : "Pilih produk.";
  const priceError = validPrice ? undefined : "Masukkan harga rupiah dalam bilangan bulat.";
  const visibleErrors = {
    productId: errors?.productId || (showRequiredErrors ? productError : undefined),
    salePrice: errors?.salePrice || (showRequiredErrors ? priceError : undefined),
  };
  const hasErrors = Boolean(visibleErrors.productId || visibleErrors.salePrice);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (disabled || hasErrors) {
      return;
    }

    if (productError || priceError) {
      setShowRequiredErrors(true);
      focusField(event.currentTarget, productError ? "product_id" : "sale_price");
      return;
    }

    setShowRequiredErrors(false);
    onSubmit({ productId: value.productId, salePrice: price.replaceAll(".", "") });
  }

  return (
    <PartnerFormCard
      title="Harga jual khusus"
      description={"Tentukan harga awal khusus untuk " + partnerName + "."}
      submitLabel="Simpan harga"
      submitDisabled={disabled || hasErrors}
      onSubmit={handleSubmit}
      onCancel={onCancel}
    >
      <PartnerPriceFields {...fields} errors={visibleErrors} stacked />
    </PartnerFormCard>
  );
}
