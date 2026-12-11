import { saveKeyPattern } from "@/lib/product-paths";
import { saveStockAdjustment } from "@/lib/product-writes";
import { refreshInventory } from "@/lib/refresh-inventory";
import type { StockAdjustmentInput } from "@/lib/products";

export async function submitStockAdjustment(productId: string, input: StockAdjustmentInput, key: string) {
  if (!saveKeyPattern.test(key)) {
    return { code: "INVALID_KEY" as const };
  }
  const result = await saveStockAdjustment(productId, input, key);
  if (!("code" in result)) await refreshInventory().catch(() => undefined);
  return result;
}
