import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/shared/button";

export type TransactionSummaryRow = {
  id: string;
  label: string;
  value: ReactNode;
};

export type TransactionSummaryProps = {
  title?: string;
  totalLabel?: string;
  profit?: ReactNode;
  buyer?: ReactNode;
  rows: readonly TransactionSummaryRow[];
  total: ReactNode;
  discount?: ReactNode;
  save?: {
    form?: string;
    disabled?: boolean;
    onClick?: () => void;
  };
};

const detailRow = "grid grid-cols-[minmax(0,1fr)_minmax(0,max-content)] items-baseline gap-asah-12";
const detailValue = "wrap-anywhere text-right tabular-nums";

export function TransactionSummary({ title = "Ringkasan transaksi", totalLabel = "Total", profit, buyer, rows, total, discount, save }: TransactionSummaryProps) {
  return (
    <section
      aria-label={title}
      className="grid gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-18 font-asah-sans text-asah-ink"
    >
      <header className="grid gap-asah-12">
        <h2 className="text-xl font-bold">{title}</h2>
        {buyer != null && <p className="wrap-anywhere text-[13px] text-asah-text-secondary">{buyer}</p>}
      </header>

      {rows.length > 0 && (
        <dl className="grid gap-asah-12">
          {rows.map((row) => (
            <div key={row.id} className={detailRow}>
              <dt className="wrap-anywhere text-[13px] text-asah-text-secondary">{row.label}</dt>
              <dd className={`${detailValue} text-sm font-semibold`}>{row.value ?? "—"}</dd>
            </div>
          ))}
        </dl>
      )}

      {discount}

      <dl className="border-t border-asah-line pt-asah-12">
        <div className={detailRow}>
          <dt className="text-[15px] font-bold">{totalLabel}</dt>
          <dd className={`${detailValue} text-xl font-bold text-asah-action-strong`}>{total ?? "—"}</dd>
        </div>
        {profit !== undefined && <div className={`${detailRow} mt-asah-10`}>
          <dt className="text-[15px] font-bold">Laba</dt>
          <dd className={`${detailValue} font-bold`}>{profit ?? "—"}</dd>
        </div>}
      </dl>
      {save && (
        <Button
          variant="primary"
          type={save.onClick ? "button" : "submit"}
          form={save.form}
          onClick={save.onClick}
          disabled={save.disabled || total == null}
          className="justify-self-start"
        >
          <Check size={16} aria-hidden="true" />
          Simpan transaksi
        </Button>
      )}
    </section>
  );
}
