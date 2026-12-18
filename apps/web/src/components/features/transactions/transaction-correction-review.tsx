import { Info } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import type { CorrectableTransaction, CorrectionPreview } from "@/lib/transaction-corrections";
import type { SaleDetail, SaleItem } from "@/lib/transactions";

import { amount, longDate, rupiah, signedQuantity } from "./transaction-display";

const panel = "grid min-w-0 content-start gap-asah-10 rounded-xl border border-asah-line bg-asah-surface p-asah-12";
const columns = "grid min-w-0 gap-asah-10 min-[810px]:grid-cols-2";

export function CorrectionMetric({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0 wrap-anywhere"><dt className="text-xs text-asah-text-secondary">{label}</dt>
    <dd className="mt-asah-4 font-semibold tabular-nums">{children}</dd></div>;
}

export function quantityText(quantity: number, unit: string) {
  return `${amount.format(quantity)} ${unit}`;
}

export function SnapshotPrices({ item }: { item: SaleItem }) {
  return <p className="text-xs wrap-anywhere text-asah-text-secondary">
    Jual {rupiah(item.sale_price)}/{item.unit} · Modal {rupiah(item.purchase_price)}/{item.unit}
  </p>;
}

export function CorrectionTotals({ label, totals, after = false }: { label: string; totals: SaleDetail["totals"]; after?: boolean }) {
  const entries = [
    ["Penjualan bersih", totals.net_sales], ["Modal", totals.cost_of_goods], ["Laba", totals.profit],
  ];
  return (
    <section className={`${panel} ${after ? "border-asah-action-strong/25 bg-asah-cream" : ""}`}>
      <h3 className="text-sm font-bold">{label}</h3>
      <dl className="grid gap-asah-6 text-[13px]">
        {entries.map(([name, value]) => (
          <div key={name} className={`flex flex-wrap justify-between gap-x-asah-8 ${name === "Laba" ? "border-t border-asah-line pt-asah-6 font-bold" : ""}`}>
            <dt>{name}</dt><dd className="tabular-nums">{rupiah(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function SaleImpact({ before, after, change, latestStock }: {
  before: SaleItem; after: SaleItem; change: CorrectionPreview["changes"][number] | undefined;
  latestStock?: number;
}) {
  const stockDelta = change?.stock_delta ?? 0;
  return (
    <li className={panel}>
      <div className="space-y-asah-4"><h3 className="text-sm font-bold wrap-anywhere">{before.name}</h3><SnapshotPrices item={before} /></div>
      <dl className="grid grid-cols-2 gap-asah-8 rounded-lg bg-asah-white p-asah-10 text-sm">
        <CorrectionMetric label="Sebelum">{quantityText(before.quantity, before.unit)}</CorrectionMetric>
        <CorrectionMetric label="Sesudah">{quantityText(after.quantity, before.unit)}</CorrectionMetric>
      </dl>
      <ul className="space-y-asah-4 text-xs wrap-anywhere text-asah-text-secondary">
        <li>Subtotal kotor {rupiah(before.gross_sales)} → {rupiah(after.gross_sales)}</li>
        <li>Diskon item {rupiah(before.item_discount)}{before.item_discount !== "0" || after.item_discount !== "0" ? ` → ${rupiah(after.item_discount)}` : ""}</li>
        <li>Alokasi diskon transaksi {rupiah(before.allocated_transaction_discount)} → {rupiah(after.allocated_transaction_discount)}</li>
      </ul>
      <p className="text-xs font-semibold text-asah-info">
        {stockDelta > 0 ? `${quantityText(stockDelta, before.unit)} kembali ke stok.`
          : stockDelta < 0 ? `${quantityText(-stockDelta, before.unit)} dikurangi dari stok.` : "Jumlah tetap."}
      </p>
      {change && stockDelta !== 0 && <p className="text-xs text-asah-text-secondary">
        Stok aktual {quantityText(latestStock ?? change.stock_before, before.unit)} → {latestStock === undefined ? quantityText(change.stock_after, before.unit) : "—"}
      </p>}
    </li>
  );
}

function moneyChange(label: string, before: string, after: string) {
  const delta = BigInt(after) - BigInt(before);
  if (delta === BigInt(0)) return `${label} tetap`;
  return `${label} ${delta > 0 ? "naik" : "turun"} ${rupiah((delta > 0 ? delta : -delta).toString())}`;
}

function ImpactNote({ children }: { children: ReactNode }) {
  return <p className="flex items-start gap-asah-8 rounded-lg bg-asah-info-bg p-asah-10 text-xs text-asah-info">
    <Info aria-hidden="true" size={16} className="shrink-0" /> {children}
  </p>;
}

export function CorrectionReview({ transaction, preview, currentStocks }: {
  transaction: CorrectableTransaction; preview: CorrectionPreview; currentStocks?: Record<string, number>;
}) {
  const { totals_before: before, totals_after: after, items_before, items_after } = preview;
  if (before && after && items_before && items_after) {
    return <>
      <ul className={columns}>{items_before.map((item, index) => (
        <SaleImpact key={item.id} before={item} after={items_after[index]} latestStock={currentStocks?.[item.product_id]}
          change={preview.changes.find(change => change.item_id === item.id)} />
      ))}</ul>
      <div className={columns}><CorrectionTotals label="Sebelum koreksi" totals={before} /><CorrectionTotals label="Sesudah koreksi" totals={after} after /></div>
      <ImpactNote>{moneyChange("Penjualan bersih", before.net_sales, after.net_sales)}, {moneyChange("modal", before.cost_of_goods, after.cost_of_goods)}, dan {moneyChange("laba", before.profit, after.profit)}.</ImpactNote>
    </>;
  }

  // Penerimaan batch: hanya item yang jumlahnya berubah yang tampil, masing-masing dengan stoknya sendiri.
  return <>{preview.changes.map(change => {
    const item = transaction.items.find(entry => entry.id === change.item_id);
    if (!item) return null;
    const actual = currentStocks?.[item.product_id] ?? change.stock_before;
    return <Fragment key={change.item_id}>
      <section className={panel}>
        <h3 className="text-sm font-bold">{item.name} · {longDate.format(new Date(transaction.transaction_date))}</h3>
        <dl className="grid grid-cols-3 gap-asah-8 rounded-lg bg-asah-white p-asah-10 text-sm">
          <CorrectionMetric label="Jumlah lama">{quantityText(change.quantity_before, item.unit)}</CorrectionMetric>
          <CorrectionMetric label="Jumlah baru">{quantityText(change.quantity_after, item.unit)}</CorrectionMetric>
          <CorrectionMetric label="Selisih">{signedQuantity(change.stock_delta)} {item.unit}</CorrectionMetric>
        </dl>
        <dl className="grid grid-cols-3 gap-asah-8 border-t border-asah-line pt-asah-10 text-sm">
          <CorrectionMetric label="Stok awal tercatat">{quantityText(item.original_stock_change.before, item.unit)}</CorrectionMetric>
          <CorrectionMetric label="Stok aktual">{quantityText(actual, item.unit)}</CorrectionMetric>
          <CorrectionMetric label="Stok setelah koreksi">{currentStocks ? "—" : quantityText(change.stock_after, item.unit)}</CorrectionMetric>
        </dl>
      </section>
      {!currentStocks && <ImpactNote>Stok {item.name} {change.stock_delta < 0 ? "dikurangi" : "ditambah"} {quantityText(Math.abs(change.stock_delta), item.unit)} untuk menyesuaikan penerimaan.</ImpactNote>}
    </Fragment>;
  })}</>;
}
