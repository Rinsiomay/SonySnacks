import { ArrowRight, History, PackagePlus, Receipt } from "lucide-react";

import { Button } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import type { TransactionRow } from "@/lib/dashboard";
import type { Product } from "@/lib/products";

const historyColumns = ["Tanggal", "Jenis & nomor transaksi", "Perubahan stok", "Aksi"];
const dateFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta",
});
const quantityFormat = new Intl.NumberFormat("id-ID", { signDisplay: "exceptZero" });
const historyCell = "border-b border-asah-line px-asah-10 py-asah-6";

function TransactionType({ row, mobile = false }: { row: TransactionRow; mobile?: boolean }) {
  const incoming = row.type === "barang_masuk";
  const Icon = incoming ? PackagePlus : Receipt;

  return (
    <div className="flex min-w-0 items-center gap-asah-8">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-asah-cream text-asah-action-strong">
        <Icon size={16} />
      </span>
      <div className="min-w-0">
        <p className="font-semibold">{incoming ? "Barang masuk" : "Penjualan"}</p>
        <p className="text-xs wrap-break-word text-asah-text-secondary">
          {row.number}{mobile && <> · <TransactionDate row={row} /></>}
        </p>
      </div>
    </div>
  );
}

function TransactionDate({ row }: { row: TransactionRow }) {
  return <time dateTime={row.transaction_date}>{dateFormat.format(new Date(row.transaction_date))}</time>;
}

function StockChange({ row, unit }: { row: TransactionRow; unit: Product["unit"] }) {
  if (row.matched_quantity === null) return <span>—</span>;

  const incoming = row.type === "barang_masuk";
  const quantity = incoming ? row.matched_quantity : -row.matched_quantity;
  const formatted = quantityFormat.format(quantity).replace("-", "−");
  return <span className={`font-semibold ${incoming ? "text-asah-success" : ""}`}>{formatted} {unit}</span>;
}

function TransactionAction({ number }: { number: string }) {
  return (
    <Button
      disabled
      aria-label={`Detail transaksi ${number}`}
      variant="ghost"
      size="sm"
      className="justify-start! px-0! text-asah-action-strong! disabled:opacity-100!"
    >
      Detail transaksi <ArrowRight aria-hidden="true" size={14} />
    </Button>
  );
}

export function ProductHistory({ product, transactions }: { product: Product; transactions: TransactionRow[] }) {
  return (
    <section aria-labelledby="product-history-heading" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-16">
      <div className="grid gap-asah-4">
        <h2 id="product-history-heading" className="text-xl font-bold tracking-tight">Riwayat transaksi</h2>
        <p className="text-[13px] wrap-break-word text-asah-text-secondary">Barang masuk dan penjualan khusus {product.name}.</p>
      </div>
      {transactions.length === 0 ? (
        <FeedbackState
          state="empty"
          variant="embedded"
          icon={History}
          title="Belum ada riwayat transaksi"
          description={`Barang masuk dan penjualan ${product.name} akan muncul di sini setelah dicatat.`}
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
                  <td className={historyCell}><StockChange row={row} unit={product.unit} /></td>
                  <td className={historyCell}><TransactionAction number={row.number} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="min-[810px]:hidden">
            {transactions.map(row => (
              <li key={row.id} className="grid min-w-0 border-b border-asah-line pt-asah-8 text-[13px] last:border-b-0">
                <div className="flex flex-wrap items-start justify-between gap-asah-8">
                  <TransactionType row={row} mobile />
                  <StockChange row={row} unit={product.unit} />
                </div>
                <div><TransactionAction number={row.number} /></div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
