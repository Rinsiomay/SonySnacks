import type { SaleDetail } from "./transactions";

type Discount = SaleDetail["discount"];
const zero = BigInt(0);
const pointsPerPercent = BigInt(100);
const pointsPerBase = BigInt(10000);

export function discountAmount(discount: Discount, base: bigint) {
  if (!discount) return zero;
  if (discount.type === "rp") return BigInt(discount.value);
  const [whole, fraction = ""] = discount.value.split(".");
  const points = BigInt(whole) * pointsPerPercent + BigInt(fraction.padEnd(2, "0"));
  return (base * points + BigInt(5000)) / pointsPerBase;
}

export function isDiscountWithinBase(discount: Discount, amount: bigint, base: bigint) {
  return amount <= base && (discount?.type !== "persen" || discountAmount(discount, pointsPerBase) <= pointsPerBase);
}

export function calculateSaleLine(quantity: number, salePrice: string, purchasePrice: string, discount: Discount) {
  const gross = BigInt(quantity) * BigInt(salePrice);
  const cost = BigInt(quantity) * BigInt(purchasePrice);
  const itemDiscount = discountAmount(discount, gross);
  return { gross, cost, itemDiscount, base: gross - itemDiscount };
}

type SaleLine = ReturnType<typeof calculateSaleLine> & { product_id: string };

export function summarizeSale(lines: readonly SaleLine[]) {
  return lines.reduce((total, line) => ({
    gross: total.gross + line.gross, itemDiscount: total.itemDiscount + line.itemDiscount,
    cost: total.cost + line.cost, base: total.base + line.base,
  }), { gross: zero, itemDiscount: zero, cost: zero, base: zero });
}

function allocateDiscount(lines: readonly SaleLine[], basis: bigint, discount: bigint) {
  if (!basis || !discount) return lines.map(() => zero);
  const shares = lines.map(({ base }) => discount * base / basis);
  const order = lines.map(({ base, product_id }, index) => ({ product_id, index, remainder: discount * base % basis }));
  order.sort((a, b) => a.remainder === b.remainder
    ? a.product_id.localeCompare(b.product_id) : a.remainder > b.remainder ? -1 : 1);
  const remaining = Number(discount - shares.reduce((sum, share) => sum + share, zero));
  for (const { index } of order.slice(0, remaining)) shares[index] += BigInt(1);
  return shares;
}

export function calculateSaleAmounts(lines: readonly SaleLine[], discount: bigint, total = summarizeSale(lines)) {
  const allocations = allocateDiscount(lines, total.base, discount);
  const net = total.base - discount;
  const totals: SaleDetail["totals"] = {
    gross_sales: String(total.gross), item_discount: String(total.itemDiscount), after_item_discounts: String(total.base),
    transaction_discount: String(discount), net_sales: String(net), cost_of_goods: String(total.cost), profit: String(net - total.cost),
  };
  return {
    totals,
    items: lines.map(({ gross, itemDiscount, cost, base }, index) => {
      const itemNet = base - allocations[index];
      return { gross_sales: String(gross), item_discount: String(itemDiscount), cost_of_goods: String(cost),
        allocated_transaction_discount: String(allocations[index]), net_sales: String(itemNet), profit: String(itemNet - cost) };
    }),
  };
}
