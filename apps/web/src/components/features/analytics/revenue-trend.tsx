import { formatRevenue, formatRevenuePeriod } from "@/components/shared/revenue-format";
import type { AnalyticsGroup, RevenuePoint } from "@/lib/analytics";

const shortDate = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" });
const shortMonth = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", month: "short", year: "2-digit" });
const axisNumber = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const groupUnits: Record<AnalyticsGroup, string> = { day: "hari", week: "minggu", month: "bulan" };
const zero = BigInt(0);
const million = 1_000_000;

function axisLabel({ from, to }: RevenuePoint, group: AnalyticsGroup) {
  const start = new Date(from);
  if (group === "month") return shortMonth.format(start);
  return shortDate.formatRange(start, new Date(to));
}

export function RevenueChart({ series, groupBy, revenue }: { series: RevenuePoint[]; groupBy: AnalyticsGroup; revenue: string | null }) {
  let max = zero;
  let lastKnown = -1;
  for (const [index, point] of series.entries()) {
    if (point.revenue === null) continue;
    lastKnown = index;
    const value = BigInt(point.revenue);
    if (value > max) max = value;
  }

  const step = max > zero ? BigInt(10) ** BigInt(max.toString().length - 1) : BigInt(million);
  const ceiling = max > zero ? (max / step + BigInt(1)) * step : BigInt(5) * step;
  const unit = ceiling >= BigInt(million) ? million : 1;
  const ticks = [ceiling, ceiling / BigInt(2), zero];
  const hasGap = revenue === null;

  return (
    <figure aria-labelledby="trend-total-label" className="min-w-0 space-y-asah-12 rounded-xl border border-asah-line px-asah-10 py-asah-12 min-[810px]:p-asah-14">
      <figcaption className="space-y-asah-4">
        <p id="trend-total-label" className="text-xs/4 text-asah-text-secondary">Pendapatan dalam rentang</p>
        <p className="text-2xl/7 font-bold wrap-anywhere tabular-nums" data-period-revenue={revenue ?? "missing"}>{formatRevenue(revenue)}</p>
        {hasGap && (
          <p className="text-xs/4 text-asah-text-secondary">
            {lastKnown === -1 ? "Belum ada catatan pendapatan pada rentang ini." : `Batang kosong menandai ${groupUnits[groupBy]} tanpa data.`}
          </p>
        )}
      </figcaption>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-asah-6 text-[11px]/3 text-asah-text-secondary">
        <p aria-hidden="true" className="col-span-2 pb-asah-8">{unit === 1 ? "Rp" : "Rp juta"}</p>
        <div aria-hidden="true" className="flex h-36 flex-col justify-between text-right tabular-nums min-[810px]:h-40">
          {ticks.map((tick, index) => <span key={index}>{axisNumber.format(Number(tick) / unit)}</span>)}
        </div>
        <div
          role="region"
          aria-label="Grafik pendapatan. Rincian angka tersedia pada tabel di bawah grafik."
          tabIndex={0}
          className="min-w-0 overflow-x-auto rounded-sm pb-asah-4 focus-visible:outline-2 focus-visible:outline-asah-blue"
        >
          <div aria-hidden="true" className="relative flex" style={{ minWidth: `${series.length * 50}px` }}>
            <div className="pointer-events-none absolute inset-x-0 top-0 grid h-36 grid-rows-2 border-t border-asah-line min-[810px]:h-40">
              <div className="border-b border-asah-line" />
              <div className="border-b border-asah-line" />
            </div>
            {series.map((point, index) => (
              <div key={point.from} className="relative flex min-w-0 flex-1 flex-col items-center" data-chart-revenue={point.revenue ?? "missing"}>
                <div className="flex h-36 w-full items-end justify-center min-[810px]:h-40" title={`${formatRevenuePeriod(point)} · ${formatRevenue(point.revenue)}`}>
                  {point.revenue === "0" && <span className="mb-asah-4 font-semibold text-asah-ink">Rp0</span>}
                  {point.revenue !== null && point.revenue !== "0" && (
                    <div
                      className={`w-[48%] min-w-1 max-w-12 rounded-t-sm ${index === lastKnown ? "bg-asah-action-strong" : "bg-asah-action-strong/45"}`}
                      style={{ height: `${Math.max(0.1, Number(BigInt(point.revenue) * BigInt(1000) / ceiling) / 10)}%` }}
                    />
                  )}
                </div>
                <p className="px-asah-4 pt-asah-6 pb-asah-4 text-center">{axisLabel(point, groupBy)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}

export function RevenueTable({ series }: { series: RevenuePoint[] }) {
  return (
    <section aria-labelledby="revenue-details" className="min-w-0 space-y-asah-8">
      <h3 id="revenue-details" className="text-sm/5 font-bold">Rincian pendapatan</h3>
      <div className="overflow-hidden rounded-xl border border-asah-line">
        <table aria-labelledby="revenue-details" className="w-full table-fixed border-collapse text-xs/4">
          <thead className="bg-asah-cream text-left">
            <tr>
              <th scope="col" className="px-asah-10 py-asah-8 min-[810px]:px-asah-12">Periode</th>
              <th scope="col" className="w-[46%] px-asah-10 py-asah-8 text-right min-[810px]:w-[31%] min-[810px]:px-asah-12">Pendapatan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-asah-line">
            {series.map(point => (
              <tr key={point.from}>
                <th scope="row" className="px-asah-10 py-asah-10 text-left font-medium min-[810px]:px-asah-12">{formatRevenuePeriod(point)}</th>
                <td className="px-asah-10 py-asah-10 text-right wrap-anywhere tabular-nums min-[810px]:px-asah-12" data-table-revenue={point.revenue ?? "missing"}>
                  {formatRevenue(point.revenue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
