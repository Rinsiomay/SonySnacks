import { Package, ReceiptText } from "lucide-react";

import { amount, rupiah } from "@/components/features/transactions/transaction-display";
import { FeedbackState } from "@/components/shared/feedback-state";
import type { ReportProduct, SalesSummary } from "@/lib/reports";

import { reportCard, reportMetrics, reportPeriodLabel } from "./report-display";

const heading = "text-asah-card font-bold text-asah-ink";

export function reportProductKey(product: ReportProduct) {
  return JSON.stringify([product.product_id, product.unit]);
}

export function ReportResults({ report }: { report: SalesSummary }) {
  return (
    <div className="grid min-w-0 items-start gap-asah-14 min-[960px]:grid-cols-[minmax(16rem,0.53fr)_minmax(0,1fr)] min-[960px]:gap-asah-20">
      <section className={reportCard} aria-labelledby="report-totals">
        <h2 id="report-totals" className={heading}>Ringkasan periode</h2>
        <dl className="mt-asah-8 space-y-asah-6 text-[13px] leading-snug">
          {reportMetrics(report).map(({ id, label, value }) => (
            <div key={id} className={`flex flex-wrap items-baseline justify-between gap-x-asah-8 gap-y-1 ${id === "profit" ? "mt-asah-10 border-t border-asah-line pt-asah-10" : ""}`}>
              <dt className={id === "profit" ? "font-bold" : "text-asah-text-secondary"}>{label}</dt>
              <dd className={`min-w-0 text-right font-bold wrap-break-word tabular-nums ${id === "profit" ? `text-xl ${report.profit.startsWith("-") ? "text-asah-error" : report.profit === "0" ? "text-asah-ink" : "text-asah-success"}` : ""}`}>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={reportCard} aria-labelledby="report-products">
        <h2 id="report-products" className={`${heading} mb-asah-10`}>Rincian per produk</h2>
        {report.products.length === 0 ? (
          <FeedbackState state="empty" icon={ReceiptText} variant="embedded" title="Tidak ada penjualan"
            description={`Belum ada penjualan pada ${reportPeriodLabel(report.period)}. Pilih rentang tanggal lain untuk melihat rekap.`} />
        ) : (
          <>
            <table aria-labelledby="report-products" className="hidden w-full table-fixed border-spacing-0 text-left text-[13px] min-[810px]:table">
              <thead className="bg-asah-cream text-asah-ink">
                <tr>
                  <th scope="col" className="w-[48%] rounded-s-lg px-asah-8 py-asah-8">Produk</th>
                  <th scope="col" className="w-[15%] px-asah-6 py-asah-8">Jumlah</th>
                  <th scope="col" className="w-[15%] px-asah-6 py-asah-8">Satuan</th>
                  <th scope="col" className="rounded-e-lg px-asah-8 py-asah-8 text-right">Penjualan</th>
                </tr>
              </thead>
              <tbody>
                {report.products.map(product => (
                  <tr key={reportProductKey(product)} className="border-b border-asah-line">
                    <th scope="row" className="px-asah-8 py-asah-10 text-left font-semibold wrap-break-word">
                      <span className="flex items-center gap-asah-8">
                        <ProductIcon /><span className="min-w-0">{product.name}</span>
                      </span>
                    </th>
                    <td className="px-asah-6 py-asah-10 wrap-break-word tabular-nums">{amount.format(product.quantity)}</td>
                    <td className="px-asah-6 py-asah-10 wrap-break-word text-asah-text-secondary">{product.unit}</td>
                    <td className="px-asah-8 py-asah-10 text-right font-bold wrap-break-word tabular-nums">{rupiah(product.net_sales)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-asah-line rounded-xl border border-asah-line min-[810px]:hidden" role="list">
              {report.products.map(product => (
                <li key={reportProductKey(product)} className="flex items-center gap-asah-8 p-asah-10 text-[13px] leading-snug">
                  <ProductIcon />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold wrap-break-word">{product.name}</p>
                    <p className="wrap-break-word text-asah-text-secondary">{amount.format(product.quantity)} {product.unit}</p>
                  </div>
                  <p className="max-w-[42%] text-right font-bold wrap-break-word tabular-nums">{rupiah(product.net_sales)}</p>
                </li>
              ))}
            </ul>
            <p className="mt-asah-10 text-xs leading-snug text-asah-text-secondary">Jumlah ditampilkan per produk sesuai satuan transaksi.</p>
          </>
        )}
      </section>
    </div>
  );
}

function ProductIcon() {
  return <span className="grid size-7 shrink-0 place-items-center rounded-md bg-asah-cream text-asah-action-strong">
    <Package aria-hidden="true" size={15} />
  </span>;
}
