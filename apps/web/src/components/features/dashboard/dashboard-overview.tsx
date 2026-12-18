import { ArrowRight, CalendarDays, PackagePlus, Plus, Receipt } from "lucide-react";
import Link from "next/link";

import { addProductUrl, stockReceiptUrl } from "@/components/features/inventory/product-url";
import { historyHref, salesHref } from "@/components/features/navigation/navigation-link";
import { buttonClassName } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import type { DashboardOverview, DashboardTransactionRow } from "@/lib/dashboard";

const numberFormat = new Intl.NumberFormat("id-ID");
const periodFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const activityDateFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "short",
});
const activityTimeFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const card = "min-w-0 rounded-2xl bg-asah-white p-asah-16 inset-ring inset-ring-asah-line min-[810px]:p-asah-20";
const heading = "text-xl/6 font-bold";
const quickAction = "min-h-asah-46 gap-asah-8 font-[650]";

function formatRupiah(value: string) {
  return numberFormat.format(BigInt(value)).replace(/^(-?)/, "$1Rp");
}

export function DashboardShortcuts() {
  return (
    <div role="group" aria-label="Aksi cepat" className="grid grid-cols-2 gap-asah-8 min-[810px]:flex min-[810px]:flex-wrap">
      <Link href={salesHref} className={buttonClassName({ size: "sm", className: `col-span-2 ${quickAction}` })}>
        <Receipt aria-hidden="true" size={20} className="shrink-0" />
        Catat penjualan
      </Link>
      <Link href={stockReceiptUrl({ fromDashboard: true })} className={buttonClassName({ size: "sm", variant: "secondary", className: `${quickAction} border-asah-line!` })}>
        <PackagePlus aria-hidden="true" size={20} className="shrink-0" />
        Barang masuk
      </Link>
      <Link href={addProductUrl({})} className={buttonClassName({ size: "sm", variant: "secondary", className: `${quickAction} border-asah-line!` })}>
        <Plus aria-hidden="true" size={20} className="shrink-0" />
        Tambah produk
      </Link>
    </div>
  );
}

export function DashboardSummary({ overview }: { overview: DashboardOverview }) {
  const { period, active_product_count, net_sales, profit } = overview;
  const metrics = [
    { label: "Jenis produk", value: numberFormat.format(active_product_count), description: "Aktif saat ini" },
    { label: "Omzet", value: formatRupiah(net_sales), description: "Penjualan dalam periode" },
    { label: "Laba penjualan", value: formatRupiah(profit), description: "Omzet dikurangi harga pokok" },
  ];

  return (
    <section aria-labelledby="dashboard-summary" className={`${card} space-y-asah-12`}>
      <div className="flex flex-col items-start gap-asah-8 min-[810px]:flex-row min-[810px]:items-center min-[810px]:justify-between">
        <h2 id="dashboard-summary" className={heading}>Ringkasan</h2>
        <p className="flex min-h-asah-34 items-center gap-asah-8 rounded-lg bg-asah-surface px-asah-10 text-asah-dashboard-control font-[550]">
          <CalendarDays aria-hidden="true" size={16} className="shrink-0 text-asah-text-secondary" />
          {periodFormat.formatRange(new Date(period.from), new Date(period.to))}
        </p>
      </div>
      <dl className="grid min-[810px]:grid-cols-3 min-[810px]:gap-asah-16">
        {metrics.map(({ label, value, description }) => (
          <div key={label} className="relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-asah-12 gap-y-asah-6 py-asah-10 before:absolute before:inset-x-0 before:top-0 before:border-t before:border-asah-line min-[810px]:grid-cols-1 min-[810px]:pt-asah-14">
            <dt className="text-asah-dashboard-control font-[550] text-asah-text-secondary">{label}</dt>
            <dd className="max-w-40 text-right text-xl/6 font-bold wrap-anywhere tabular-nums min-[810px]:max-w-none min-[810px]:text-left min-[810px]:text-asah-dashboard-stat">
              {value}
            </dd>
            <dd className="col-span-full text-asah-dashboard-caption text-asah-text-secondary">{description}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const activityLabels = {
  penjualan: "Penjualan",
  barang_masuk: "Barang masuk",
  penyesuaian_stok: "Penyesuaian Stok",
};

function ActivityRow({ transaction }: { transaction: DashboardTransactionRow }) {
  const { type, number, created_at, buyer, net_sales, product_summary } = transaction;
  const sale = type === "penjualan";
  const label = activityLabels[type];
  const Icon = sale ? Receipt : PackagePlus;
  const date = new Date(created_at);
  const product = product_summary[0];
  // Penerimaan batch bisa memakai satuan berbeda-beda, jadi jumlah ditulis per produk dan tidak dijumlahkan.
  const batch = product_summary.length > 1;
  const quantityPrefix = type === "barang_masuk" ? "+" : "";
  const context = sale ? buyer?.name || "Pembeli langsung"
    : batch ? product_summary.map(item => `${item.name} ${quantityPrefix}${numberFormat.format(item.quantity)} ${item.unit}`).join(", ")
    : product?.name;
  const value = sale
    ? net_sales !== null && formatRupiah(net_sales)
    : !batch && product && `${quantityPrefix}${numberFormat.format(product.quantity)} ${product.unit}`;

  return (
    <li className="flex min-w-0 items-center gap-asah-10 border-b border-asah-line py-asah-8">
      <span className="grid size-asah-36 shrink-0 place-items-center rounded-lg bg-asah-cream text-asah-action-strong">
        <Icon aria-hidden="true" size={20} />
      </span>
      <div className="min-w-0 flex-1 space-y-asah-4 wrap-anywhere">
        <p className="text-asah-dashboard-control font-[650]">{label} · {number}</p>
        <p className="text-asah-dashboard-caption text-asah-text-secondary">
          {context && <>{context} · </>}
          <time dateTime={created_at}>{activityDateFormat.format(date)}, {activityTimeFormat.format(date)}</time>
        </p>
      </div>
      {value && <p className="max-w-32 text-right text-xs font-[650] wrap-anywhere tabular-nums">{value}</p>}
    </li>
  );
}

export function DashboardActivity({ transactions }: { transactions: DashboardTransactionRow[] }) {
  return (
    <section aria-labelledby="dashboard-activity" className={`${card} space-y-asah-8`}>
      <h2 id="dashboard-activity" className={heading}>Aktivitas terbaru</h2>
      {transactions.length === 0 ? (
        <FeedbackState
          state="empty"
          variant="embedded"
          icon={Receipt}
          title="Belum ada transaksi"
          description="Belum ada penjualan atau barang masuk pada periode ini."
        />
      ) : (
        <ul>
          {transactions.map((transaction) => <ActivityRow key={transaction.id} transaction={transaction} />)}
        </ul>
      )}
      <Link href={historyHref} className={buttonClassName({ variant: "ghost", className: "px-0! text-asah-action-strong!" })}>
        Lihat riwayat transaksi <ArrowRight aria-hidden="true" size={16} />
      </Link>
    </section>
  );
}
