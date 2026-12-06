import type { CreateProductInput, ProductList } from "@/lib/products";

export interface ProductDraft {
  name: string;
  category: string;
  description: string;
  unit: string;
  opening_stock: string;
  purchase_price: string;
  normal_sale_price: string;
}

export const initialProductDraft: ProductDraft = {
  name: "", category: "", description: "", unit: "", opening_stock: "0", purchase_price: "", normal_sale_price: "",
};

export const informationFields = ["name", "category", "description", "photo"] as const;
export const stockFields = ["unit", "opening_stock", "purchase_price", "normal_sale_price"] as const;
export type ProductField = (typeof informationFields)[number] | (typeof stockFields)[number];
export type ProductErrors = Partial<Record<ProductField, string>>;

export const photoMimeTypes = ["image/jpeg", "image/png", "image/webp"];
const maxPhotoBytes = 5 * 1024 * 1024;

export function validateProductPhoto(file: File) {
  if (!photoMimeTypes.includes(file.type) || file.size === 0) return "Pilih foto berformat JPEG, PNG, atau WebP.";
  if (file.size > maxPhotoBytes) return "Ukuran foto maksimal 5 MiB.";
}

function rupiah(value: string) {
  if (!/^(?:[0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+)$/.test(value)) return null;
  const digits = value.replaceAll(".", "").replace(/^0+(?=[0-9])/, "");
  if (digits.length > 19 || (digits.length === 19 && digits > "9223372036854775807")) return null;
  return digits;
}

export function validateProductDraft(draft: ProductDraft, options: ProductList["options"]) {
  const errors: ProductErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = "Masukkan nama produk.";
  if (!options.categories.includes(draft.category)) errors.category = "Pilih kategori produk.";
  const unit = options.units.find(value => value === draft.unit);
  if (!unit) errors.unit = "Pilih satuan utama.";

  const stock = Number(draft.opening_stock);
  if (!/^[0-9]+$/.test(draft.opening_stock) || !Number.isInteger(stock) || stock > 2147483647) {
    errors.opening_stock = "Masukkan bilangan bulat, minimal 0.";
  }
  const purchase_price = rupiah(draft.purchase_price.trim());
  const normalPrice = draft.normal_sale_price.trim();
  const normal_sale_price = normalPrice ? rupiah(normalPrice) : null;
  if (purchase_price === null) errors.purchase_price = "Masukkan harga beli dalam rupiah, minimal Rp0.";
  if (normalPrice && normal_sale_price === null) errors.normal_sale_price = "Masukkan harga jual dalam rupiah, minimal Rp0.";

  const data: CreateProductInput | null = Object.keys(errors).length || !unit || purchase_price === null ? null : {
    name,
    category: draft.category,
    unit,
    opening_stock: stock,
    purchase_price,
    normal_sale_price: normal_sale_price ?? undefined,
    description: draft.description.trim() || undefined,
  };
  return { data, errors };
}
