import { ArrowRight, History, PackagePlus, Receipt, SlidersHorizontal } from "lucide-react";
import Link from "next/link";

import { transactionsUrl } from "@/components/features/transactions/transaction-url";
import { buttonClassName } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import type { TransactionRow } from "@/lib/dashboard";
import type { Product } from "@/lib/products";

const historyColumns = ["Tanggal", "Jenis & nomor transaksi", "Perubahan stok", "Aksi"];
const dateFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta",
});
const quantityFormat = new Intl.NumberFormat("id-ID", { signDisplay: "exceptZero" });
const stockFormat = new Intl.NumberFormat("id-ID");
const historyCell = "border-b border-asah-line px-asah-10 py-asah-6";
const transactionTypes = {
  barang_masuk: { label: "Barang masuk", icon: PackagePlus },
  penjualan: { label: "Penjualan", icon: Receipt },
  penyesuaian_stok: { label: "Penyesuaian stok", icon: SlidersHorizontal },
};

export type StockChanges = Record<string, { before: number; after: number; corrected?: boolean }>;

function TransactionType({ row, mobile = false }: { row: TransactionRow; mobile?: boolean }) {
  const { label, icon: Icon } = transactionTypes[row.type];

  return (
    <div className="flex min-w-0 items-center gap-asah-8">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-asah-cream text-asah-action-strong">
        <Icon size={16} />
      </span>
      <div className="min-w-0">
        <p className="font-semibold">{label}</p>
        <p className="text-xs wrap-break-word text-asah-text-secondary">
          {row.number}{row.source === "opening_stock" && " · Stok awal"}{row.source === "pabrik" && " · Pabrik"}{mobile && <> · <TransactionDate row={row} /></>}
        </p>
      </div>
    </div>
  );
}

function TransactionDate({ row }: { row: TransactionRow }) {
  return <time dateTime={row.transaction_date}>{dateFormat.format(new Date(row.transaction_date))}</time>;
}

function StockChange({ row, unit, change }: { row: TransactionRow; unit: string; change?: StockChanges[string] }) {
  const { matched_quantity: quantity } = row;
  if (quantity === null) return <span>—</span>;

  const formatted = quantityFormat.format(quantity).replace("-", "−");
  return (
    <div className="grid gap-asah-4">
      <span className={`font-semibold ${quantity > 0 ? "text-asah-success" : ""}`}>{formatted} {unit}</span>
      {change && (
        <span className="text-xs text-asah-text-secondary">
          {change.corrected && "Koreksi: "}{stockFormat.format(change.before)} → {stockFormat.format(change.after)} {unit}
        </span>
      )}
    </div>
  );
}

function TransactionAction({ row, productId }: { row: TransactionRow; productId: string }) {
  return (
    <Link
      href={transactionsUrl({ product_id: productId }, row.id)}
      prefetch={false}
      aria-label={`Detail transaksi ${row.number}`}
      className={buttonClassName({ variant: "ghost", size: "sm", className: "justify-start! px-0! text-asah-action-strong!" })}
    >
      Detail transaksi <ArrowRight aria-hidden="true" size={14} />
    </Link>
  );
}

export function ProductHistory({ product, transactions, stockChanges }: { product: Product; transactions: TransactionRow[]; stockChanges: StockChanges }) {
  return (
    <section aria-labelledby="product-history-heading" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-16">
      <div className="grid gap-asah-4">
        <h2 id="product-history-heading" className="text-xl font-bold tracking-tight">Riwayat transaksi</h2>
        <p className="text-[13px] wrap-break-word text-asah-text-secondary">Barang masuk, penjualan, dan penyesuaian stok khusus {product.name}.</p>
      </div>
      {transactions.length === 0 ? (
        <FeedbackState
          state="empty"
          variant="embedded"
          icon={History}
          title="Belum ada riwayat transaksi"
          description={`Barang masuk, penjualan, dan penyesuaian stok ${product.name} akan muncul di sini setelah dicatat.`}
        />
      ) : (
        <>
          <table aria-labelledby="product-history-heading" className="hidden w-full border-separate border-spacing-0 text-left text-[13px] min-[810px]:table">
            <thead className="bg-asah-cream text-xs">
              <tr>
                {historyColumns.map(column => (
                  <th key={column} scope="col" className="px-asah-10 py-asah-12 font-semibold first:rounded-l-lg last:rounded-r-lg">{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {transactions.map(row => (
                <tr key={row.id} className="last:[&>*]:border-b-0">
                  <td className={historyCell}><TransactionDate row={row} /></td>
                  <td className={historyCell}><TransactionType row={row} /></td>
                  <td className={historyCell}><StockChange row={row} unit={row.product_summary.find(item => item.product_id === product.id)?.unit ?? product.unit} change={stockChanges[row.id]} /></td>
                  <td className={historyCell}><TransactionAction row={row} productId={product.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="min-[810px]:hidden">
            {transactions.map(row => (
              <li key={row.id} className="grid min-w-0 border-b border-asah-line pt-asah-8 text-[13px] last:border-b-0">
                <div className="flex flex-wrap items-start justify-between gap-asah-8">
                  <TransactionType row={row} mobile />
                  <StockChange row={row} unit={row.product_summary.find(item => item.product_id === product.id)?.unit ?? product.unit} change={stockChanges[row.id]} />
                </div>
                <div><TransactionAction row={row} productId={product.id} /></div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
