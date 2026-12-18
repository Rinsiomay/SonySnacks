import { ArrowRight, RotateCcw, Search } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { buttonClassName } from "@/components/shared/button";
import type { PickerOption } from "@/components/shared/entity-picker";
import { FeedbackState } from "@/components/shared/feedback-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { getTransaction, type TransactionListResult, type TransactionQuery, type TransactionRow } from "@/lib/transactions";

import { amount, rupiah, shortDate, signedQuantity, transactionColors, transactionLabels } from "./transaction-display";
import { TransactionFilters } from "./transaction-filters";
import { transactionsUrl } from "./transaction-url";

const columns = ["Tanggal / ID", "Jenis", "Ringkasan produk / mitra", "Total penjualan", "Aksi"];
const cell = "px-asah-12 py-asah-8 align-middle";

function TransactionDate({ row }: { row: TransactionRow }) {
  return <time dateTime={row.transaction_date}>{shortDate.format(new Date(row.transaction_date))}</time>;
}

function TypeBadge({ type }: { type: TransactionRow["type"] }) {
  return <span className={"inline-flex rounded-full px-asah-10 py-asah-5 text-xs font-semibold " + transactionColors[type]}>{transactionLabels[type]}</span>;
}

function ProductSummary({ row, adjustment }: { row: TransactionRow; adjustment?: number }) {
  const { product_summary: products, buyer, type, source } = row;
  const summary = products.map(item => item.name + " " + amount.format(item.quantity) + " " + item.unit).join(", ");

  if (type === "penjualan") {
    return (
      <div className="space-y-asah-4">
        <p className="wrap-break-word">{buyer?.name || "Pembeli langsung"} · {amount.format(row.item_count)} jenis produk</p>
        <p className="text-xs wrap-break-word text-asah-text-secondary">{summary}</p>
      </div>
    );
  }

  const origin = source === "pabrik" ? " · dari pabrik" : source === "opening_stock" ? " · stok awal" : "";
  if (products.length > 1) {
    return (
      <div className="space-y-asah-4">
        <p className="wrap-break-word">{amount.format(row.item_count)} jenis produk</p>
        <p className="text-xs wrap-break-word text-asah-text-secondary">{summary}{origin}</p>
      </div>
    );
  }

  const item = products[0];
  const quantity = type === "barang_masuk" ? item.quantity : adjustment;
  return (
    <div className="space-y-asah-4">
      <p className="wrap-break-word">{item.name}</p>
      <p className="text-xs wrap-break-word text-asah-text-secondary">
        {quantity === undefined ? amount.format(item.quantity) : signedQuantity(quantity)} {item.unit}{origin}
      </p>
    </div>
  );
}

function DetailLink({ row, query }: { row: TransactionRow; query: TransactionQuery }) {
  return (
    <Link
      href={transactionsUrl(query, row.id)} prefetch={false} aria-label={"Lihat detail " + row.number}
      className={buttonClassName({ variant: "secondary", size: "sm", className: "w-full whitespace-nowrap border-asah-line! min-[810px]:w-auto" })}
    >
      Lihat detail <ArrowRight aria-hidden="true" size={16} className="text-asah-action-strong" />
    </Link>
  );
}

export function HistoryHeading() {
  return (
    <PageHeader
      title="Riwayat Transaksi" variant="plain"
      breadcrumb={<span className="font-bold">WORKSPACE INVENTORI</span>}
      description="Telusuri penjualan dan barang masuk yang sudah dicatat."
    />
  );
}

export async function TransactionList({ result, query, products }: {
  result: TransactionListResult;
  query: TransactionQuery;
  products: readonly PickerOption[];
}) {
  const lastPage = Math.ceil(result.total / result.page_size);
  const adjustments = new Map(await Promise.all(result.data.filter(row => row.type === "penyesuaian_stok").map(async row => {
    if (row.matched_quantity !== null) return [row.id, row.matched_quantity] as const;
    const detail = await getTransaction(row.id).catch(error => {
      unstable_rethrow(error);
      return null;
    });
    const change = detail?.items[0]?.stock_change;
    return [row.id, change ? change.after - change.before : undefined] as const;
  })));
  return (
    <>
      <HistoryHeading />
      <section aria-labelledby="transaction-list" className="grid min-w-0 gap-asah-14 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-18">
        <div className="flex flex-wrap items-center justify-between gap-asah-8">
          <h2 id="transaction-list" className="text-xl font-bold tracking-tight">Daftar transaksi</h2>
          <p aria-live="polite" className="text-xs font-semibold text-asah-text-secondary">
            {result.total ? amount.format(result.total) + " transaksi" : "0 hasil"}
          </p>
        </div>
        <TransactionFilters query={query} products={products} />
        {result.total === 0 ? (
          <FeedbackState
            state="empty" variant="embedded" icon={Search}
            title="Tidak ada transaksi yang cocok"
            description="Ubah rentang tanggal atau filter lain, atau reset filter untuk melihat semua transaksi."
            action={{ label: "Reset filter", icon: RotateCcw, appearance: "primary", href: transactionsUrl() }}
          />
        ) : (
          <>
            <table aria-labelledby="transaction-list" className="hidden w-full table-auto border-separate border-spacing-0 text-left text-[13px] min-[810px]:table">
              <thead className="bg-asah-cream text-xs">
                <tr>
                  {columns.map(column => (
                    <th key={column} scope="col" className="px-asah-12 py-asah-14 font-semibold first:rounded-l-lg last:rounded-r-lg">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.data.map(row => (
                  <tr key={row.id} className="[&>td]:border-b [&>td]:border-asah-line">
                    <td className={cell + " whitespace-nowrap"}>
                      <p className="font-semibold"><TransactionDate row={row} /></p>
                      <p className="mt-asah-4 text-xs text-asah-text-secondary">{row.number}</p>
                    </td>
                    <td className={cell}><TypeBadge type={row.type} /></td>
                    <td className={cell}><ProductSummary row={row} adjustment={adjustments.get(row.id)} /></td>
                    <td className={cell + " wrap-anywhere tabular-nums"}>
                      {row.net_sales === null ? "—" : rupiah(row.net_sales)}
                    </td>
                    <td className={cell}><DetailLink row={row} query={query} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="grid min-w-0 gap-asah-10 min-[810px]:hidden">
              {result.data.map(row => (
                <li key={row.id} className="grid gap-asah-10 rounded-xl border border-asah-line p-asah-12 text-[13px]">
                  <div className="flex flex-wrap items-start justify-between gap-asah-6">
                    <div>
                      <p className="font-bold">{row.number}</p>
                      <p className="text-xs text-asah-text-secondary"><TransactionDate row={row} /></p>
                    </div>
                    <TypeBadge type={row.type} />
                  </div>
                  <ProductSummary row={row} adjustment={adjustments.get(row.id)} />
                  {row.net_sales !== null && (
                    <p className="flex min-w-0 flex-wrap items-baseline justify-between gap-asah-4 border-t border-asah-line pt-asah-6 text-xs text-asah-text-secondary">
                      Total penjualan
                      <strong className="text-sm wrap-anywhere text-asah-ink tabular-nums">{rupiah(row.net_sales)}</strong>
                    </p>
                  )}
                  <DetailLink row={row} query={query} />
                </li>
              ))}
            </ul>
            {lastPage > 1 && <Pagination page={result.page} lastPage={lastPage} href={transactionsUrl(query)} label="Halaman riwayat transaksi" />}
          </>
        )}
      </section>
    </>
  );
}
