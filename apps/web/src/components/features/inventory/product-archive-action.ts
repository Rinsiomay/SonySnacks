import { setProductArchived } from "@/lib/product-writes";
import { refreshInventory } from "@/lib/refresh-inventory";

export async function saveProductArchived(id: string, archived: boolean): Promise<string | undefined> {
  const failed = archived ? "Produk belum diarsipkan. Coba lagi." : "Produk belum diaktifkan. Coba lagi.";
  try {
    const result = await setProductArchived(id, archived);
    if ("code" in result) return result.code === "NOT_FOUND" ? "Produk tidak ditemukan. Buka kembali Produk & Stok." : failed;
  } catch {
    return failed;
  }
  await refreshInventory().catch(() => undefined);
}
