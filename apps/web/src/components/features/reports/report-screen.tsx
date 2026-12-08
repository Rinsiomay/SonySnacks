"use client";

import { ArrowRight, CalendarCheck, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useRef, useState, useTransition } from "react";

import { AdminShell } from "@/components/features/navigation/admin-shell";
import { reportsHref } from "@/components/features/navigation/navigation-link";
import { transactionsUrl } from "@/components/features/transactions/transaction-url";
import { Button, buttonClassName } from "@/components/shared/button";
import { TextField } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { readReportPeriod, type ReportPeriod } from "@/lib/report-period";
import type { SalesSummary } from "@/lib/reports";

import { reportCard, reportPeriodLabel } from "./report-display";
import { ReportPrintPreview } from "./report-print-preview";
import { ReportResults } from "./report-results";

const secondary = "border-asah-line!";

export function ReportScreen({ name, dates, report }: {
  name: string;
  dates: ReportPeriod;
  report: SalesSummary | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [optimisticDates, setOptimisticDates] = useOptimistic(dates);
  const [invalidDates, setInvalidDates] = useState<ReportPeriod | null>(null);
  const [preview, setPreview] = useState<{ report: SalesSummary; printedAt: Date } | null>(null);
  const printButton = useRef<HTMLButtonElement>(null);
  const dateErrorId = useId();
  const draft = invalidDates ?? optimisticDates;
  const validPeriod = readReportPeriod(draft.from, draft.to);
  const canUseReport = report && !pending && validPeriod?.from === report.period.from && validPeriod.to === report.period.to;

  function changeDate(key: keyof ReportPeriod, value: string) {
    const next = { ...draft, [key]: value };
    const period = readReportPeriod(next.from, next.to);
    if (!period) {
      setInvalidDates(next);
      return;
    }

    setInvalidDates(null);
    if (!pending && dates.from === period.from && dates.to === period.to) return;
    startTransition(() => {
      setOptimisticDates(period);
      router.replace(`${reportsHref}?${new URLSearchParams({ ...period })}`, { scroll: false });
    });
  }

  if (preview) {
    return <ReportPrintPreview {...preview} onBack={() => {
      setPreview(null);
      requestAnimationFrame(() => printButton.current?.focus());
    }} />;
  }

  return (
    <AdminShell name={name} currentHref={reportsHref} mainClassName="gap-asah-14 py-asah-24 min-[810px]:gap-asah-20">
      <PageHeader variant="plain" breadcrumb="WORKSPACE INVENTORI" title="Rekap Penjualan"
        description="Tinjau hasil penjualan, modal, dan laba untuk rentang tanggal pilihan Anda." />

      <section className={reportCard} aria-labelledby="report-period">
        <div className="mb-asah-10 flex flex-wrap items-center justify-between gap-x-asah-8">
          <h2 id="report-period" className="text-asah-card font-bold">Periode rekap</h2>
          <span className="text-xs font-semibold text-asah-action-strong">Rentang bebas</span>
        </div>
        <div className="grid grid-cols-2 gap-asah-8 min-[810px]:gap-asah-12">
          {([ ["from", "Tanggal awal"], ["to", "Tanggal akhir"] ] as const).map(([key, label]) => (
            <TextField key={key} name={key} label={label} type="date" value={draft[key]} lang="id-ID"
              aria-invalid={!validPeriod} aria-describedby={!validPeriod ? dateErrorId : undefined}
              fieldClassName="border-0! p-0!" controlClassName="min-h-11! bg-asah-surface! border-asah-line!"
              className="w-full px-asah-8 text-[13px]!" onChange={event => changeDate(key, event.currentTarget.value)} />
          ))}
        </div>
        {!validPeriod && <p id={dateErrorId} role="alert" className="mt-asah-10 text-[13px] text-asah-error">
          Isi kedua tanggal yang sah. Tanggal akhir harus sama dengan atau setelah tanggal awal.
        </p>}
        <p role="status" className="mt-asah-10 flex items-center gap-asah-6 rounded-lg bg-asah-cream px-asah-10 py-asah-8 text-[13px]">
          <CalendarCheck aria-hidden="true" size={16} className="shrink-0 text-asah-action-strong" />
          {pending && validPeriod ? "Memuat rekap…" : report ? `Periode terpilih: ${reportPeriodLabel(report.period)}` : "Pilih tanggal awal dan akhir untuk melihat rekap."}
        </p>
        <div className="mt-asah-12 flex flex-wrap items-center gap-asah-8">
          {canUseReport ? (
            <Link href={transactionsUrl({ ...report.period, type: "penjualan" })}
              className={buttonClassName({ variant: "secondary", size: "sm", className: secondary })}>
              <ArrowRight aria-hidden="true" size={16} className="text-asah-action-strong" />Lihat transaksi
            </Link>
          ) : <Button variant="secondary" size="sm" className={secondary} disabled><ArrowRight aria-hidden="true" size={16} />Lihat transaksi</Button>}
          <Button ref={printButton} size="sm" variant={report?.transaction_count ? "primary" : "secondary"}
            className={report?.transaction_count ? undefined : "border-asah-line! bg-asah-surface! text-asah-text-secondary!"}
            disabled={!canUseReport} onClick={() => report && setPreview({ report, printedAt: new Date() })}>
            <Printer aria-hidden="true" size={16} />Cetak rekap
          </Button>
        </div>
      </section>
      {report && <ReportResults report={report} />}
    </AdminShell>
  );
}
