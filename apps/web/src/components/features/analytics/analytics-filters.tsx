import { CalendarDays, ChevronDown } from "lucide-react";

import { analyticsHref } from "@/components/features/navigation/navigation-link";
import { Button } from "@/components/shared/button";
import { TextField } from "@/components/shared/field";
import { formatRevenuePeriod } from "@/components/shared/revenue-format";
import type { AnalyticsGroup } from "@/lib/analytics";
import type { ReportPeriod } from "@/lib/report-period";

const groups: Record<AnalyticsGroup, string> = { day: "Harian", week: "Mingguan", month: "Bulanan" };
const groupOptions = Object.keys(groups) as AnalyticsGroup[];

export function AnalyticsFilters({ dates, groupBy, valid }: { dates: ReportPeriod; groupBy: AnalyticsGroup; valid: boolean }) {
  return (
    <form action={analyticsHref} aria-label="Filter pendapatan" className="grid items-start gap-asah-8 min-[640px]:grid-cols-[minmax(0,1fr)_auto]">
      <details open={!valid || undefined} className="min-w-0 rounded-lg border border-asah-line">
        <summary className="flex min-h-asah-44 cursor-pointer list-none items-center gap-asah-8 rounded-lg px-asah-10 text-xs/4 font-semibold focus-visible:outline-2 focus-visible:outline-asah-blue [&::-webkit-details-marker]:hidden">
          <CalendarDays aria-hidden="true" size={16} className="shrink-0 text-asah-action-strong" />
          <span className="flex-1">{valid ? formatRevenuePeriod(dates) : "Pilih rentang tanggal"}</span>
          <ChevronDown aria-hidden="true" size={14} className="shrink-0 text-asah-text-secondary" />
        </summary>
        <div className="grid gap-asah-10 border-t border-asah-line p-asah-12 sm:grid-cols-2 min-[1100px]:grid-cols-1 min-[1280px]:grid-cols-2">
          <TextField label="Tanggal mulai" type="date" name="from" defaultValue={dates.from} required />
          <TextField label="Tanggal akhir" type="date" name="to" defaultValue={dates.to} required />
          <Button type="submit" name="group_by" value={groupBy} size="sm" className="justify-self-start sm:col-span-full">Terapkan</Button>
        </div>
      </details>
      <div role="group" aria-label="Pengelompokan pendapatan" className="grid grid-cols-3 gap-asah-4 rounded-lg border border-asah-line p-[2px]">
        {groupOptions.map(group => (
          <Button
            key={group}
            type="submit"
            name="group_by"
            value={group}
            variant="ghost"
            size="sm"
            aria-pressed={group === groupBy}
            className="min-h-10! px-asah-8! text-xs! aria-pressed:bg-asah-cream aria-pressed:text-asah-action-strong"
          >
            {groups[group]}
          </Button>
        ))}
      </div>
    </form>
  );
}
