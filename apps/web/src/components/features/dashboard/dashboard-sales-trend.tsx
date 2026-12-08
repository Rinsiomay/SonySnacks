import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { analyticsHref } from "@/components/features/navigation/navigation-link";
import { buttonClassName } from "@/components/shared/button";
import { revenueBarHeight, revenueChartScale } from "@/components/shared/revenue-chart-scale";
import { formatCompactRevenue, formatRevenue, formatRevenueAxisPeriod, formatRevenuePeriod } from "@/components/shared/revenue-format";
import { RevenueSimulationLabel } from "@/components/shared/revenue-simulation-label";
import type { AnalyticsResult, RevenuePoint } from "@/lib/analytics";

const zero = BigInt(0);
const two = BigInt(2);
const plotHeight = "h-[5.5rem] min-[810px]:h-28";

function SalesChart({ series, groupBy }: { series: readonly RevenuePoint[]; groupBy: AnalyticsResult["group_by"] }) {
  const { ceiling } = revenueChartScale(series, false);
  const ticks = [ceiling, ceiling / two, zero];

  return (
    <figure aria-label="Grafik pendapatan mingguan" className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-asah-8 pt-asah-20 text-[11px]/3 text-asah-text-secondary">
      <div aria-hidden="true" className={`relative ${plotHeight} text-right tabular-nums`}>
        {ticks.map((tick, index) => (
          <span key={index} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${index * 50}%` }}>
            {formatCompactRevenue(tick)}
          </span>
        ))}
        <span className="invisible">{formatCompactRevenue(ceiling)}</span>
      </div>
      <div className="relative min-w-0">
        <div aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 grid ${plotHeight} grid-rows-2 border-y border-t-asah-line border-b-asah-muted`}>
          <div className="border-b border-asah-line" />
        </div>
        <ul role="list" className="relative flex">
          {series.map(point => {
            const value = point.revenue === null ? null : BigInt(point.revenue);
            const detail = `${formatRevenuePeriod(point)} · ${formatRevenue(point.revenue)}`;
            const height = value === null || value === zero ? "0%" : `${revenueBarHeight(value, ceiling)}%`;
            return (
              <li key={point.from} className="min-w-0 flex-1 text-center" data-chart-revenue={point.revenue ?? "missing"} title={detail}>
                <span className="sr-only">{detail}</span>
                <div aria-hidden="true" className={`relative flex ${plotHeight} items-end justify-center`}>
                  {value === null ? (
                    <span className="absolute inset-x-0 top-[62%] wrap-anywhere px-0.5">Belum tersedia</span>
                  ) : (
                    <>
                      <div className="min-h-0.5 w-[42%] max-w-14 rounded-t-sm bg-asah-action-strong" style={{ height }} />
                      <span className="absolute inset-x-0 wrap-anywhere pb-1 font-semibold text-asah-ink tabular-nums" style={{ bottom: height }}>
                        {formatCompactRevenue(value)}
                      </span>
                    </>
                  )}
                </div>
                <p aria-hidden="true" className="px-0.5 pt-asah-8 pb-asah-4">{formatRevenueAxisPeriod(point, groupBy)}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </figure>
  );
}

export function DashboardSalesTrend({ analytics }: { analytics: AnalyticsResult }) {
  const { period, group_by: groupBy, series, data_mode: dataMode } = analytics;
  const hasRevenue = series.some(point => point.revenue !== null);

  return (
    <section aria-labelledby="dashboard-sales-trend" className="min-w-0 space-y-asah-8 rounded-2xl bg-asah-white px-asah-16 pt-asah-16 pb-asah-10 inset-ring inset-ring-asah-line min-[810px]:px-asah-20 min-[810px]:pt-asah-20">
      <div className="space-y-asah-4">
        <h2 id="dashboard-sales-trend" className="text-xl/6 font-bold">Tren Penjualan</h2>
        <p className="text-xs/4 text-asah-text-secondary">{formatRevenuePeriod(period, "long")} (WIB)</p>
      </div>
      {dataMode === "dummy" && <RevenueSimulationLabel />}
      {hasRevenue ? (
        <SalesChart series={series} groupBy={groupBy} />
      ) : (
        <div className="space-y-asah-4 pt-asah-12 pb-asah-8">
          <p className="text-sm/5 font-bold">Belum tersedia</p>
          <p className="text-xs/4 text-asah-text-secondary">Catatan penjualan untuk rentang ini belum lengkap.</p>
        </div>
      )}
      <Link
        href={{ pathname: analyticsHref, query: { ...period, group_by: groupBy } }}
        className={buttonClassName({ variant: "ghost", className: "px-0! text-asah-action-strong!" })}
      >
        Lihat Analitik <ArrowRight aria-hidden="true" size={16} />
      </Link>
    </section>
  );
}
