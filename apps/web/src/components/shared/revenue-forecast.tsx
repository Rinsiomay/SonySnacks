import { BASELINE_FORECAST_METHOD, HYBRID_FORECAST_METHOD, type RevenueForecast } from "@/lib/analytics";

import { formatRevenue, formatRevenuePeriod, formatRevenueUpdate } from "./revenue-format";

export function DummyRevenueLabel() {
  return (
    <p className="flex flex-wrap items-center gap-x-asah-8 gap-y-asah-4 text-xs/4 text-asah-text-secondary">
      <strong className="rounded-md bg-asah-cream px-asah-8 py-asah-4 text-[11px] leading-3 text-asah-action-strong">DUMMY</strong>
      Angka simulasi untuk demonstrasi.
    </p>
  );
}

function ForecastCard({ forecast }: { forecast: RevenueForecast }) {
  const { horizon, status, revenue, method, updated_at: updatedAt, reason } = forecast;
  const source = method === BASELINE_FORECAST_METHOD ? "Perkiraan Awal" : method === HYBRID_FORECAST_METHOD ? "Model Hybrid" : method;

  return (
    <article className="min-w-0 space-y-asah-6 rounded-xl bg-asah-surface p-asah-12 min-[810px]:p-asah-14">
      <div className="flex flex-wrap items-center justify-between gap-asah-4">
        <h3 className="text-sm/5 font-bold">{horizon === "week" ? "Mingguan" : "Bulanan"}</h3>
        <span className="rounded-full bg-asah-cream px-asah-8 py-asah-4 text-[11px]/3 font-semibold text-asah-action-strong">Perkiraan</span>
      </div>
      <p className="text-xs/4 text-asah-text-secondary">{formatRevenuePeriod(forecast)}</p>
      {status === "available" ? (
        <>
          <p className="text-2xl/7 font-bold wrap-anywhere tabular-nums">{formatRevenue(revenue)}</p>
          {source && <p className="text-xs/4 font-semibold wrap-anywhere">{source}</p>}
          {updatedAt && <p className="text-xs/4 text-asah-text-secondary">Diperbarui <time dateTime={updatedAt}>{formatRevenueUpdate(updatedAt)}</time></p>}
        </>
      ) : (
        <>
          <p className="text-sm/5 font-bold">{status === "insufficient_data" ? "Data belum cukup" : "Belum dikonfigurasi"}</p>
          <p className="text-xs/4 text-asah-text-secondary">{reason}</p>
        </>
      )}
    </article>
  );
}

export function RevenueForecastPanel({ forecasts, dummy = false, wide = false }: {
  forecasts: readonly RevenueForecast[];
  dummy?: boolean;
  wide?: boolean;
}) {
  return (
    <section aria-labelledby="revenue-forecast" className="min-w-0 space-y-asah-12 rounded-2xl bg-asah-white p-asah-16 inset-ring inset-ring-asah-line min-[810px]:p-asah-20">
      <div className="space-y-asah-6">
        <h2 id="revenue-forecast" className="text-xl/6 font-bold">Perkiraan pendapatan</h2>
        <p className="text-xs/4 text-asah-text-secondary">Total pendapatan yang diproyeksikan untuk setiap periode.</p>
      </div>
      {dummy && <DummyRevenueLabel />}
      <div className={`grid gap-asah-10 ${wide ? "min-[810px]:grid-cols-2" : "min-[640px]:grid-cols-2 min-[1100px]:grid-cols-1"}`}>
        {forecasts.map(forecast => <ForecastCard key={forecast.horizon} forecast={forecast} />)}
      </div>
    </section>
  );
}
