import { ArrowLeft, Package, PackagePlus, Pencil, Receipt, SlidersHorizontal } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { Button, buttonClassName } from "@/components/shared/button";
import { PageHeader } from "@/components/shared/page-header";
import type { TransactionRow } from "@/lib/dashboard";
import type { Product } from "@/lib/products";

import { formatInventoryPrice } from "./inventory-product";
import { ProductEditNotice } from "./product-edit-notice";
import { ProductHistory, type StockChanges } from "./product-history";

const stockFormat = new Intl.NumberFormat("id-ID");

export function ProductDetail({
  product, transactions, stockChanges, backHref, editHref, edited, adjustHref, receiptHref, saleHref,
}: {
  product: Product;
  transactions: TransactionRow[];
  stockChanges: StockChanges;
  backHref: string;
  editHref: string;
  edited: boolean;
  adjustHref: string;
  receiptHref: string;
  saleHref: string;
}) {
  const stats = [
    { label: "Stok saat ini", value: `${stockFormat.format(product.stock)} ${product.unit}` },
    { label: "Satuan", value: product.unit },
    { label: "Harga beli per satuan", value: `${formatInventoryPrice(product.purchase_price)} / ${product.unit}` },
  ];
  if (product.normal_sale_price !== null) {
    stats.push({ label: "Harga jual normal per satuan", value: `${formatInventoryPrice(product.normal_sale_price)} / ${product.unit}` });
  }

  return (
    <>
      <div className="grid">
        <Link href={backHref} className={buttonClassName({
          variant: "ghost", size: "sm", className: "justify-self-start px-0! text-asah-action-strong!",
        })}>
          <ArrowLeft aria-hidden="true" size={16} /> Produk &amp; Stok
        </Link>
        <PageHeader
          variant="plain"
          breadcrumb={<p className="font-bold uppercase">Detail produk</p>}
          title={product.name}
          description={`SKU ${product.sku}`}
        />
      </div>
      {edited && <ProductEditNotice />}
      <section aria-label="Informasi produk" className="grid min-w-0 gap-asah-16 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:grid-cols-[minmax(0,264px)_minmax(0,1fr)] min-[810px]:p-asah-16">
        {product.photo_url ? (
          <Image
            src={product.photo_url} alt={`Foto ${product.name}`} unoptimized width={528} height={428}
            className="h-44 w-full rounded-xl object-cover min-[810px]:h-[214px]"
          />
        ) : (
          <div role="img" aria-label="Slot foto produk" className="grid h-44 min-w-0 place-items-center rounded-xl bg-asah-cream text-asah-action-strong min-[810px]:h-[214px]">
            <Package aria-hidden="true" size={40} strokeWidth={1.5} />
          </div>
        )}
        <div className="grid min-w-0 content-start gap-asah-10">
          <p className="justify-self-start rounded-full bg-asah-cream px-asah-10 py-asah-4 text-xs font-semibold wrap-break-word text-asah-action-strong">Kategori: {product.category}</p>
          {product.description && (
            <div className="grid gap-asah-4 text-[13px] wrap-break-word">
              <h2 className="font-semibold">Deskripsi</h2>
              <p className="text-asah-text-secondary">{product.description}</p>
            </div>
          )}
          <dl className="grid grid-cols-2 gap-x-asah-12 gap-y-asah-8 rounded-lg bg-asah-surface p-asah-10 min-[1050px]:grid-cols-4">
            {stats.map(({ label, value }) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs wrap-break-word text-asah-text-secondary">{label}</dt>
                <dd className="text-[13px] font-semibold wrap-break-word">{value}</dd>
              </div>
            ))}
          </dl>
          {product.normal_sale_price !== null && (
            <p className="text-xs text-asah-text-secondary">Ubah harga jual normal lewat “Edit produk”.</p>
          )}
        </div>
      </section>
      <div className="grid gap-asah-8">
        <div className="grid grid-cols-2 gap-asah-8 min-[810px]:flex min-[810px]:flex-wrap">
          {product.active ? (
            <Link href={receiptHref} className={buttonClassName({ className: "col-span-2" })}>
              <PackagePlus aria-hidden="true" size={18} /> Barang masuk
            </Link>
          ) : (
            <Button disabled className="col-span-2">
              <PackagePlus aria-hidden="true" size={18} /> Barang masuk
            </Button>
          )}
          {product.active ? (
            <Link href={saleHref} className={buttonClassName({ variant: "secondary", className: "border-asah-line!" })}>
              <Receipt aria-hidden="true" size={18} /> Catat penjualan
            </Link>
          ) : (
            <Button disabled variant="secondary" className="border-asah-line!">
              <Receipt aria-hidden="true" size={18} /> Catat penjualan
            </Button>
          )}
          <Link href={editHref} className={buttonClassName({ variant: "secondary", className: "border-asah-line!" })}>
            <Pencil aria-hidden="true" size={16} /> Edit produk
          </Link>
          <Link href={adjustHref} className={buttonClassName({ variant: "secondary", className: "col-span-2 border-asah-line!" })}>
            <SlidersHorizontal aria-hidden="true" size={16} /> Sesuaikan stok
          </Link>
        </div>
        <p className="text-xs wrap-break-word text-asah-text-secondary">{product.name} otomatis terpilih saat mencatat barang masuk atau penjualan.</p>
      </div>
      <ProductHistory product={product} transactions={transactions} stockChanges={stockChanges} />
    </>
  );
}
