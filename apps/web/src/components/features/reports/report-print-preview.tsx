"use client";

import { ArrowLeft, Printer } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { amount, longDate, rupiah } from "@/components/features/transactions/transaction-display";
import { Button } from "@/components/shared/button";
import type { ReportProduct, SalesSummary } from "@/lib/reports";

import { reportMetrics, reportPeriodLabel } from "./report-display";
import { reportPageEnds } from "./report-pagination";
import { reportProductKey } from "./report-results";
import styles from "./report-print.module.css";

const columns = ["Produk", "Jumlah", "Satuan", "Penjualan"];

function PrintTable({ products }: { products: readonly ReportProduct[] }) {
  return (
    <table className={styles.table} aria-label="Rincian per produk">
      <thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>
        {products.map(product => (
          <tr key={reportProductKey(product)}>
            <th scope="row">{product.name}</th>
            <td>{amount.format(product.quantity)}</td>
            <td>{product.unit}</td>
            <td>{rupiah(product.net_sales)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ReportSheet({ report, printedAt, products, number, total }: {
  report: SalesSummary;
  printedAt: Date;
  products: readonly ReportProduct[];
  number: number;
  total: number;
}) {
  const first = number === 1;
  return (
    <article className={styles.sheet} aria-label={`Halaman ${number} dari ${total}`}>
      <div className={styles.documentBody}>
        {first && (
          <>
            <header className={styles.documentTitle}>
              <p>Sony Snack</p>
              <h2>Rekap Penjualan</h2>
            </header>
            <dl className={styles.printDates}>
              <div><dt>Rentang rekap</dt><dd>{reportPeriodLabel(report.period)}</dd></div>
              <div><dt>Tanggal cetak</dt><dd>{longDate.format(printedAt)}</dd></div>
            </dl>
            <h3>Ringkasan penjualan</h3>
            <dl className={styles.printMetrics}>
              {reportMetrics(report).map(({ id, label, value }) => (
                <div key={id}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
            <h3>Rincian per produk</h3>
          </>
        )}
        <PrintTable products={products} />
        {report.products.length === 0 && <p className={styles.empty}>Tidak ada penjualan pada periode ini.</p>}
      </div>
      <footer className={styles.footer}>
        <span>Sony Snack · Rekap Penjualan</span><span>{number} / {total}</span>
      </footer>
    </article>
  );
}

function bodyRoom(sheet: Element, body: HTMLTableSectionElement) {
  const footer = sheet.querySelector("footer");
  return footer ? footer.getBoundingClientRect().top - body.getBoundingClientRect().top - 12 : 0;
}

export function ReportPrintPreview({ report, printedAt, onBack }: {
  report: SalesSummary;
  printedAt: Date;
  onBack: () => void;
}) {
  const [pageEnds, setPageEnds] = useState<number[] | null>(null);
  const [scale, setScale] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const sheetColumn = useRef<HTMLDivElement>(null);

  useEffect(() => {
    heading.current?.focus();
    window.scrollTo(0, 0);
    const column = sheetColumn.current;
    const [first, next] = Array.from(measure.current?.children ?? []);
    const firstRows = first?.querySelector("tbody");
    const nextRows = next?.querySelector("tbody");
    if (!column || !firstRows || !nextRows) return;

    function updateScale() {
      if (column) setScale(column.clientWidth / first.getBoundingClientRect().width);
    }

    const resize = new ResizeObserver(updateScale);
    resize.observe(column);
    let active = true;
    void document.fonts.ready.then(() => {
      if (!active) return;
      const rowHeights = Array.from(firstRows.rows, row => row.getBoundingClientRect().height);
      setPageEnds(reportPageEnds(rowHeights, bodyRoom(first, firstRows), bodyRoom(next, nextRows)));
      updateScale();
    });
    return () => {
      active = false;
      resize.disconnect();
    };
  }, []);

  return (
    <div className={styles.preview}>
      <header className={styles.toolbar}>
        <div className={styles.toolbarInner}>
          <div>
            <p className={styles.previewKicker}>Sony Snack / Rekap Penjualan</p>
            <h1 ref={heading} tabIndex={-1}>Pratinjau Cetak Rekap</h1>
          </div>
          <div className={styles.toolbarActions}>
            <Button variant="ghost" size="sm" className="bg-asah-white/12! text-asah-white! hover:bg-asah-white/20!" onClick={onBack}>
              <ArrowLeft aria-hidden="true" size={16} />Kembali
            </Button>
            <Button size="sm" disabled={!pageEnds} onClick={() => window.print()}><Printer aria-hidden="true" size={16} />Cetak</Button>
          </div>
          <p className={styles.previewHint}>Cetak membuka dialog cetak perangkat.</p>
        </div>
      </header>

      <main className={styles.previewLayout}>
        <div className={styles.sheetColumn} ref={sheetColumn}>
          <p className={styles.paperDetails} role="status"><span>A4 · Potret</span><span>{pageEnds ? `${pageEnds.length} halaman` : "Menyiapkan lembar…"}</span></p>
          {pageEnds && (
            <div className={styles.sheetStack} style={{ "--preview-scale": scale || 1 } as CSSProperties}>
              {pageEnds.map((end, index) => (
                <ReportSheet key={index} report={report} printedAt={printedAt} number={index + 1} total={pageEnds.length}
                  products={report.products.slice(pageEnds[index - 1] ?? 0, end)} />
              ))}
            </div>
          )}
        </div>
        <aside className={styles.paginationNote}>
          <p className={styles.noteKicker}>Aturan paginasi</p>
          <h2>Jika tabel berlanjut</h2>
          <p>Judul kolom yang sama diulang di bagian atas setiap halaman lanjutan.</p>
          <div className={styles.paginationExample} aria-hidden="true">
            <p>Halaman 2 · Ilustrasi</p>
            <div>{columns.map(label => <span key={label}>{label}</span>)}</div>
            <p>Baris produk berikutnya…</p>
          </div>
        </aside>
      </main>

      <div className={styles.measurement} ref={measure} aria-hidden="true">
        <ReportSheet report={report} printedAt={printedAt} products={report.products} number={1} total={2} />
        <ReportSheet report={report} printedAt={printedAt} products={[]} number={2} total={2} />
      </div>
    </div>
  );
}
