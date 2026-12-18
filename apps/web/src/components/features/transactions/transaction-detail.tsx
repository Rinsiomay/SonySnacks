import { ArrowLeft, ArrowRight, ImagePlus, Info, Package, Pencil } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { buttonClassName } from "@/components/shared/button";
import { PageHeader } from "@/components/shared/page-header";
import type { InventoryTransactionDetail, StockAdjustmentReason } from "@/lib/products";
import type { SaleDetail, SaleItem, TransactionDetail } from "@/lib/transactions";

import { amount, longDate, rupiah, signedQuantity, transactionLabels } from "./transaction-display";

const card = "grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-20";
const heading = "text-xl/6 font-bold tracking-tight";
const adjustmentLabels = {
  selisih_hitung_fisik: "Selisih hitung fisik",
  pecah_kemasan: "Pecah kemasan",
  rusak: "Rusak",
  kedaluwarsa: "Kedaluwarsa",
} satisfies Record<StockAdjustmentReason, string>;

function DetailDate({ date }: { date: string }) {
  return <time dateTime={date}>{longDate.format(new Date(date))}</time>;
}

function Metadata({ label, children, className = "", valueClassName = "" }: {
  label: string; children: ReactNode; className?: string; valueClassName?: string;
}) {
  return (
    <div className={"grid min-w-0 gap-asah-4 " + className}>
      <dt className="text-xs text-asah-text-secondary">{label}</dt>
      <dd className={"text-sm whitespace-pre-wrap wrap-anywhere " + valueClassName}>{children}</dd>
    </div>
  );
}

function SaleAmount({ label, value, deduction, total = false }: { label: string; value: string; deduction?: boolean; total?: boolean }) {
  return (
    <div className={"flex flex-wrap items-baseline justify-between gap-x-asah-10 gap-y-asah-4 py-asah-4 " + (total ? "mt-asah-8 border-t border-asah-line pt-asah-10 font-bold" : "")}>
      <dt className={total ? "text-sm" : "text-asah-text-secondary"}>{label}</dt>
      <dd className={"font-semibold wrap-anywhere tabular-nums " + (total ? "text-xl " + (value.startsWith("-") ? "text-asah-error" : "text-asah-success") : "")}>
        {rupiah(value, deduction)}
      </dd>
    </div>
  );
}

function SaleItemCard({ item, discounted }: { item: SaleItem; discounted: boolean }) {
  return (
    <li className="grid min-w-0 content-start gap-asah-8 rounded-xl border border-asah-line p-asah-12">
      <div className="flex flex-wrap items-center justify-between gap-asah-8 wrap-anywhere">
        <h3 className="flex min-w-0 items-start gap-asah-10 text-sm font-medium">
          <Package aria-hidden="true" size={18} className="shrink-0 text-asah-action-strong" /> {item.name}
        </h3>
        <p className="text-xs text-asah-text-secondary">{item.sku}</p>
      </div>
      <dl className="grid grid-cols-3 gap-asah-8">
        <Metadata label="Jumlah">{amount.format(item.quantity)} {item.unit}</Metadata>
        <Metadata label={"Jual / " + item.unit}>{rupiah(item.sale_price)}</Metadata>
        <Metadata label="Subtotal" valueClassName="text-asah-action-strong">{rupiah(item.gross_sales)}</Metadata>
      </dl>
      <dl className="border-y border-asah-line py-asah-4 text-xs">
        {discounted && (
          <>
            <SaleAmount label="Diskon item" value={item.item_discount} deduction />
            <SaleAmount label="Alokasi diskon transaksi" value={item.allocated_transaction_discount} deduction />
          </>
        )}
        <SaleAmount label="Penjualan bersih" value={item.net_sales} />
        <SaleAmount label="Modal item" value={item.cost_of_goods} />
      </dl>
      <dl className="grid grid-cols-2 gap-asah-10">
        <Metadata label={"Beli tercatat / " + item.unit}>{rupiah(item.purchase_price)}</Metadata>
        <Metadata label="Laba item" valueClassName={item.profit.startsWith("-") ? "text-asah-error" : "text-asah-success"}>{rupiah(item.profit)}</Metadata>
      </dl>
    </li>
  );
}

function SaleSections({ detail }: { detail: SaleDetail }) {
  const { items, discount, totals } = detail;
  const discounted = discount !== null || items.some(item => item.discount !== null);
  const transactionDiscount = discount?.type === "persen"
    ? "Diskon transaksi (" + amount.format(Number(discount.value)) + "%)" : "Diskon transaksi";

  return (
    <>
      <section aria-labelledby="sale-information" className={card}>
        <h2 id="sale-information" className={heading}>Informasi penjualan</h2>
        <dl className="grid grid-cols-2 gap-asah-10">
          <Metadata label="Tanggal transaksi"><DetailDate date={detail.transaction_date} /></Metadata>
          <Metadata label={detail.buyer.type === "partner" ? "Mitra" : "Penerima"}>{detail.buyer.name || "Pembeli langsung"}</Metadata>
          <Metadata label="Catatan" className="col-span-2">{detail.note ?? "Tidak ada catatan."}</Metadata>
        </dl>
      </section>
      <section aria-labelledby="sale-items" className={card}>
        <div className="flex flex-wrap items-center justify-between gap-asah-8">
          <h2 id="sale-items" className={heading}>Item penjualan</h2>
          <p className="text-xs font-semibold text-asah-text-secondary">{amount.format(items.length)} jenis produk</p>
        </div>
        <ul className="grid min-w-0 gap-asah-12 min-[810px]:grid-cols-2">
          {items.map(item => <SaleItemCard key={item.id} item={item} discounted={discounted} />)}
        </ul>
        <p className="flex items-start gap-asah-8 text-xs text-asah-text-secondary">
          <Info aria-hidden="true" size={15} className="shrink-0" />
          Harga jual dan beli di atas adalah nilai per satuan yang tercatat saat transaksi.
        </p>
      </section>
      <section aria-labelledby="sale-summary" className={card}>
        <h2 id="sale-summary" className={heading}>Ringkasan penjualan</h2>
        <dl className="grid gap-asah-4 text-[13px]">
          <SaleAmount label="Subtotal kotor" value={totals.gross_sales} />
          {discounted && (
            <>
              <SaleAmount label="Diskon item" value={totals.item_discount} deduction />
              <SaleAmount label={transactionDiscount} value={totals.transaction_discount} deduction />
            </>
          )}
          <SaleAmount label="Penjualan bersih" value={totals.net_sales} />
          <SaleAmount label="Total modal" value={totals.cost_of_goods} />
          <SaleAmount label="Total laba" value={totals.profit} total />
        </dl>
      </section>
    </>
  );
}

function StockSections({ detail }: { detail: InventoryTransactionDetail }) {
  const adjustment = detail.type === "penyesuaian_stok";
  const batch = detail.items.length > 1;
  const corrected = detail.revision > 1;
  const date = <Metadata label={adjustment ? "Tanggal transaksi" : "Tanggal diterima"}><DetailDate date={detail.transaction_date} /></Metadata>;
  const notes = (adjustment || detail.note) && (
    <dl className="grid gap-asah-12 border-t border-asah-line pt-asah-12 min-[810px]:grid-cols-2">
      {adjustment && <Metadata label="Alasan">{adjustmentLabels[detail.adjustment_reason]}</Metadata>}
      {detail.note && <Metadata label="Catatan">{detail.note}</Metadata>}
    </dl>
  );

  return (
    <section aria-labelledby="stock-information" className={card}>
      <h2 id="stock-information" className={heading}>{adjustment ? "Rincian penyesuaian stok" : "Penerimaan stok"}</h2>
      {/* Batch: tanggal dan catatan milik seluruh penerimaan, jadi ditulis sekali di atas daftar produk. */}
      {batch && <div className="grid min-w-0 gap-asah-12 wrap-anywhere"><dl>{date}</dl>{notes}</div>}
      {detail.items.map(item => {
        const { before, after } = item.stock_change;
        // Koreksi hanya menyentuh sebagian item batch, jadi labelnya mengikuti item itu sendiri.
        const itemCorrected = corrected && (!batch || before !== item.original_stock_change.before || after !== item.original_stock_change.after);
        return (
          <div key={item.id} className={"grid min-w-0 gap-asah-12 wrap-anywhere" + (batch ? " border-t border-asah-line pt-asah-12" : "")}>
            <div className="grid gap-asah-4">
              <h3 className="font-bold">{item.name}</h3>
              <p className="text-xs text-asah-text-secondary">
                {item.sku}{detail.source === "pabrik" && " · Dari pabrik"}{detail.source === "opening_stock" && " · Stok awal"}
              </p>
            </div>
            <dl className={batch ? undefined : "grid grid-cols-2 gap-asah-12 border-t border-asah-line pt-asah-12"}>
              {!batch && date}
              <Metadata label={adjustment ? "Perubahan stok" : "Jumlah diterima"} valueClassName={adjustment ? "text-asah-action-strong" : "text-asah-success"}>
                {signedQuantity(adjustment ? after - before : item.quantity)} {item.unit}
              </Metadata>
            </dl>
            {!batch && notes}
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-asah-8 rounded-lg bg-asah-surface p-asah-12">
              <dl><Metadata label={itemCorrected ? "Stok sebelum koreksi" : "Stok sebelum"} valueClassName="text-xl!">{amount.format(before)} {item.unit}</Metadata></dl>
              <ArrowRight aria-hidden="true" size={18} className="text-asah-text-secondary" />
              <dl><Metadata label={itemCorrected ? "Stok sesudah koreksi" : "Stok sesudah"} valueClassName={adjustment ? "text-xl!" : "text-xl! text-asah-success"}>{amount.format(after)} {item.unit}</Metadata></dl>
            </div>
          </div>
        );
      })}
      {!adjustment && (
        <label className="grid min-w-0 gap-asah-8 rounded-xl border border-dashed border-asah-muted bg-asah-surface p-asah-12 text-sm">
          <span className="flex items-center gap-asah-8 font-semibold"><ImagePlus aria-hidden="true" size={18} /> Pilih foto (opsional)</span>
          <input type="file" accept="image/*" className="min-w-0 rounded-md text-xs file:mr-asah-8 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-asah-line file:bg-asah-white file:px-asah-12 file:font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-blue" />
        </label>
      )}
    </section>
  );
}

export function TransactionDetails({ detail, backHref, correctionHref }: {
  detail: TransactionDetail; backHref: string; correctionHref?: string;
}) {
  return (
    <>
      <div className="grid gap-asah-12">
        <Link href={backHref} className={buttonClassName({ variant: "ghost", className: "w-fit px-0! text-asah-action-strong!" })}>
          <ArrowLeft aria-hidden="true" size={16} /> Riwayat Transaksi
        </Link>
        <PageHeader
          title={detail.number} variant="plain" breadcrumb={<span className="font-bold">DETAIL TRANSAKSI</span>}
          description={transactionLabels[detail.type]}
        />
        {correctionHref && (
          <Link href={correctionHref} className={buttonClassName({ variant: "secondary", size: "sm", className: "w-fit border-asah-line! text-asah-text-secondary!" })}>
            <Pencil aria-hidden="true" size={16} className={detail.type === "barang_masuk" ? "text-asah-action-strong" : undefined} /> Koreksi transaksi
          </Link>
        )}
      </div>
      {detail.type === "penjualan" ? <SaleSections detail={detail} /> : <StockSections key={detail.id} detail={detail} />}
    </>
  );
}
