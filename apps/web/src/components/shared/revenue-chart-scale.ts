import type { RevenuePoint } from "@/lib/analytics";

const zero = BigInt(0);
const one = BigInt(1);
const two = BigInt(2);

export function revenueChartScale(series: readonly RevenuePoint[], headroom: boolean) {
  let max = zero;
  let lastKnown = -1;
  for (const [index, point] of series.entries()) {
    if (point.revenue === null) continue;
    lastKnown = index;
    const value = BigInt(point.revenue);
    if (value > max) max = value;
  }

  const step = BigInt(10) ** BigInt(max.toString().length - 1);
  if (headroom) {
    const ceiling = max > zero ? (max / step + one) * step : BigInt(5_000_000);
    return { ceiling, lastKnown };
  }

  const rounded = ((max + step - one) / step) * step;
  return { ceiling: rounded === zero ? two : rounded + rounded % two, lastKnown };
}

export function revenueBarHeight(revenue: bigint, ceiling: bigint) {
  return Math.max(0.1, Number(revenue * BigInt(1000) / ceiling) / 10);
}
