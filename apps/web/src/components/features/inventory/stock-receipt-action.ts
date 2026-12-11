import { saveKeyPattern } from "@/lib/product-paths";
import { saveStockReceipt } from "@/lib/product-writes";
import { refreshInventory } from "@/lib/refresh-inventory";
import type { StockReceiptInput } from "@/lib/products";

export async function submitStockReceipt(input: StockReceiptInput, key: string) {
  if (!saveKeyPattern.test(key)) {
    return { code: "INVALID_KEY" as const };
  }
  const result = await saveStockReceipt(input, key);
  if (!("code" in result)) await refreshInventory().catch(() => undefined);
  return result;
}
