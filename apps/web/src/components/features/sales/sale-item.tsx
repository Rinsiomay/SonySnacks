"use client";

import { Package, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/shared/button";
import { TextField } from "@/components/shared/field";
import { CurrencyInput, QuantityInput } from "@/components/shared/number-fields";

type SaleItemBase = {
  productName: string;
  quantity: number;
  unit: string;
  unitPrice: string | null;
  subtotal: string | null;
  discount?: ReactNode;
  children?: ReactNode;
};

type EditableSaleItem = {
  mode: "edit";
  onUnitPriceChange?: (price: string) => void;
  onRemove?: () => void;
  quantityError?: string;
  priceError?: string;
  disabled?: boolean;
} & (
  { onQuantityChange: (quantity: number) => void; onQuantityTextChange?: never; quantityText?: never }
  | { onQuantityTextChange: (quantity: string) => void; quantityText: string; onQuantityChange?: never }
);

type ReadonlySaleItem = {
  mode: "read";
  sku?: string;
};

export type SaleItemProps = SaleItemBase & (EditableSaleItem | ReadonlySaleItem);

const numberFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const labelClass = "text-xs font-medium text-asah-text-secondary";
const detailClass = "min-w-0 space-y-[5px]";
const detailValueClass = "wrap-anywhere text-sm font-[650] tabular-nums";
const inlineFieldClass = "space-y-[5px]! border-0! bg-transparent! p-0!";

function formatAmount(value: string | null) {
  return value !== null && /^-?\d+$/.test(value) ? numberFormat.format(BigInt(value)) : null;
}

function formatRupiah(value: string | null) {
  return formatAmount(value)?.replace(/^(-?)/, "$1Rp") ?? "—";
}

export function SaleItem(props: SaleItemProps) {
  const { productName, unit, quantity, unitPrice, subtotal, discount, children } = props;

  return (
    <article
      aria-label={productName}
      className="grid content-start gap-asah-10 rounded-2xl border border-asah-line bg-asah-white p-3.5 font-asah-sans text-asah-ink"
    >
      <header className="flex min-w-0 items-center gap-asah-12">
        <Package size={18} className="shrink-0 text-asah-action-strong" aria-hidden="true" />
        <p className="min-w-0 flex-1 wrap-anywhere text-[15px] font-[650]">{productName}</p>
        {props.mode === "read" && props.sku && (
          <span className="max-w-[45%] shrink-0 wrap-anywhere text-right text-xs text-asah-text-secondary">
            {props.sku}
          </span>
        )}
        {props.mode === "edit" && props.onRemove && (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Hapus ${productName}`}
            onClick={props.onRemove}
            disabled={props.disabled}
            className="size-11 shrink-0"
          >
            <Trash2 size={16} className="text-asah-error" aria-hidden="true" />
          </Button>
        )}
      </header>

      {props.mode === "edit" ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] items-start gap-asah-10">
          {props.onQuantityTextChange ? (
            <TextField label={<span className={labelClass}>Jumlah</span>} inputMode="numeric" trailing={unit}
              fieldClassName={inlineFieldClass} value={props.quantityText}
              onChange={(event) => props.onQuantityTextChange?.(event.target.value)}
              error={props.quantityError} disabled={props.disabled} />
          ) : <QuantityInput
            label={<span className={labelClass}>Jumlah</span>}
            unit={unit}
            hint=""
            fieldClassName={inlineFieldClass}
            value={quantity}
            onValueChange={props.onQuantityChange}
            error={props.quantityError}
            disabled={props.disabled}
          />}
          <CurrencyInput
            label={<span className={labelClass}>Harga satuan</span>}
            fieldClassName={inlineFieldClass}
            value={props.onUnitPriceChange ? unitPrice ?? "" : formatAmount(unitPrice) ?? ""}
            onChange={(event) => props.onUnitPriceChange?.(event.target.value)}
            readOnly={!props.onUnitPriceChange}
            error={props.priceError}
            disabled={props.disabled}
          />
          <div className={detailClass}>
            <p className={labelClass}>Subtotal</p>
            <p className={`${detailValueClass} text-asah-action-strong`}>{formatRupiah(subtotal)}</p>
          </div>
        </div>
      ) : (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-asah-10">
          <div className={detailClass}>
            <dt className={labelClass}>Jumlah</dt>
            <dd className={detailValueClass}>{numberFormat.format(quantity)} {unit}</dd>
          </div>
          <div className={detailClass}>
            <dt className={labelClass}>Harga satuan</dt>
            <dd className={detailValueClass}>{formatRupiah(unitPrice)}</dd>
          </div>
          <div className={detailClass}>
            <dt className={labelClass}>Subtotal</dt>
            <dd className={`${detailValueClass} text-asah-action-strong`}>{formatRupiah(subtotal)}</dd>
          </div>
        </dl>
      )}

      {children}
      {discount}
    </article>
  );
}
