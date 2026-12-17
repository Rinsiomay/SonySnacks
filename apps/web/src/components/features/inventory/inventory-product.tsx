import { ArrowRight, Ellipsis, Package, Pencil } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { buttonClassName } from "@/components/shared/button";
import type { Product } from "@/lib/products";

export interface InventoryProduct {
  name: string;
  sku: string;
  packageLabel?: string;
  stock: number;
  unit: string;
  salePrice?: string | null;
  lowStock?: boolean;
}

interface InventoryAction {
  href: string;
  label: string;
}

export interface InventoryTableRowProps {
  product: InventoryProduct;
  actions?: readonly InventoryAction[];
}

export interface InventoryCardProps {
  product: InventoryProduct;
  editHref?: string;
}

const numberFormat = new Intl.NumberFormat("id-ID");

export function formatInventoryPrice(price: string) {
  return `Rp${numberFormat.format(BigInt(price))}`;
}

export function InventoryPhotoPlaceholder({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`flex size-asah-40 shrink-0 items-center justify-center rounded-lg bg-asah-cream text-asah-action-strong ${className ?? ""}`}>
      <Package size={20} />
    </span>
  );
}

const stockStates = {
  available: { label: "Tersedia", description: "Stok tersedia", color: "text-asah-success", badge: "bg-asah-success-bg" },
  low: { label: "Stok rendah", description: "Stok rendah", color: "text-asah-warning", badge: "bg-asah-warning-bg" },
  out: { label: "Habis", description: "Stok habis", color: "text-asah-error", badge: "bg-asah-error-bg" },
};

const focus = "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-asah-action-strong";
const cell = "border-y border-asah-line bg-asah-white px-asah-12 py-asah-8";
const iconButton = `flex size-[44px] items-center justify-center rounded-lg text-asah-text-secondary hover:bg-asah-surface ${focus}`;

function productDisplay(product: InventoryProduct) {
  const { sku, packageLabel, stock, unit, salePrice, lowStock } = product;
  return {
    subtitle: packageLabel ? `${sku} · ${packageLabel}` : sku,
    stockLabel: `${numberFormat.format(stock)} ${unit}`,
    price: salePrice == null || !/^[0-9]+$/.test(salePrice) ? null : formatInventoryPrice(salePrice),
    status: stockStates[stock === 0 ? "out" : lowStock ? "low" : "available"],
  };
}

export function InventoryTableRow({ product, actions = [] }: InventoryTableRowProps) {
  const { subtitle, stockLabel, price, status } = productDisplay(product);
  return (
    <tr className="font-asah-sans text-sm text-asah-ink">
      <th scope="row" className={`${cell} rounded-l-2xl border-l text-left`}>
        <span className="block font-[650] [overflow-wrap:anywhere]">{product.name}</span>
        <span className="mt-asah-4 block text-xs font-normal text-asah-text-secondary [overflow-wrap:anywhere]">{subtitle}</span>
      </th>
      <td className={`${cell} font-[550]`}>{stockLabel}</td>
      <td className={`${cell} font-[550]`}>{price ?? "—"}</td>
      <td className={cell}>
        <span className={`inline-flex rounded-full px-[9px] py-[5px] text-xs font-[650] ${status.color} ${status.badge}`}>
          {status.label}
        </span>
      </td>
      <td className={`${cell} rounded-r-2xl border-r`}>
        {actions.length > 0 && (
          <details className="relative">
            <summary aria-label={`Aksi untuk ${product.name}`} className={`${iconButton} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
              <Ellipsis aria-hidden="true" size={20} />
            </summary>
            <ul className="absolute right-0 z-10 mt-asah-4 w-max min-w-32 max-w-64 rounded-2xl border border-asah-line bg-asah-white p-asah-4 shadow-sm">
              {actions.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} className={`flex min-h-[44px] items-center rounded-lg px-asah-12 [overflow-wrap:anywhere] hover:bg-asah-cream ${focus}`}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </td>
    </tr>
  );
}

export function InventoryCard({ product, editHref }: InventoryCardProps) {
  const { subtitle, stockLabel, price, status } = productDisplay(product);
  return (
    <article className="flex flex-col gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-16 font-asah-sans text-asah-ink">
      <div className="flex flex-wrap items-center justify-between gap-asah-12">
        <div className="flex min-w-0 items-center gap-asah-12">
          <InventoryPhotoPlaceholder />
          <div className="min-w-0">
            <h3 className="text-base font-bold [overflow-wrap:anywhere]">{product.name}</h3>
            <p className="text-xs text-asah-text-secondary [overflow-wrap:anywhere]">{subtitle}</p>
          </div>
        </div>
        {editHref && (
          <Link
            href={editHref}
            aria-label={`Ubah ${product.name}`}
            className={`ml-auto inline-flex min-h-[44px] shrink-0 items-center gap-asah-8 rounded-lg bg-asah-surface px-asah-16 py-asah-8 text-[13px] font-semibold hover:bg-asah-cream ${focus}`}
          >
            <Pencil aria-hidden="true" size={20} />
            Ubah
          </Link>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-asah-12 rounded-lg bg-asah-surface px-asah-12 py-asah-10 text-[13px] font-[650]">
        <span className={status.color}>{status.description}: {stockLabel}</span>
        {price && <span>{price} / {product.unit}</span>}
      </div>
    </article>
  );
}

const stockCell = "border-b border-asah-line px-asah-10 py-asah-12";
const rowActionClass = "border-asah-line! px-asah-8! text-xs! whitespace-nowrap";

type StockProductProps = { product: Product; detailHref: string; editHref: string };

function StockProductIdentity({ product, mobile = false }: { product: Product; mobile?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-asah-12">
      {product.active && product.photo_url ? (
        <Image src={product.photo_url} alt="" unoptimized width={40} height={40} className="size-asah-40 shrink-0 rounded-lg object-cover" />
      ) : <InventoryPhotoPlaceholder />}
      <div className="min-w-0">
        <p className="font-bold wrap-break-word">{product.name}</p>
        <p className="text-xs font-normal wrap-break-word text-asah-text-secondary">
          {mobile ? `${product.category} · ${product.sku}` : product.sku}
        </p>
      </div>
    </div>
  );
}

function StockProductActions({ product, detailHref, editHref }: StockProductProps) {
  return (
    <div className="grid grid-cols-2 gap-asah-6 min-[810px]:flex min-[810px]:flex-wrap min-[810px]:justify-end min-[1050px]:grid">
      <Link
        href={detailHref}
        aria-label={`Lihat detail ${product.name}`}
        className={buttonClassName({ variant: "secondary", size: "sm", className: rowActionClass })}
      >
        <ArrowRight aria-hidden="true" size={14} className="text-asah-action-strong" />
        Lihat detail
      </Link>
      <Link
        href={editHref}
        aria-label={`Edit produk ${product.name}`}
        className={buttonClassName({ variant: "secondary", size: "sm", className: rowActionClass })}
      >
        <Pencil aria-hidden="true" size={14} className="text-asah-action-strong" />
        Edit produk
      </Link>
    </div>
  );
}

function StockQuantity({ product }: { product: Product }) {
  return <span className={product.stock === 0 ? "text-asah-error" : undefined}>{numberFormat.format(product.stock)} {product.unit}</span>;
}

export function StockProductRow({ product, detailHref, editHref }: StockProductProps) {
  return (
    <tr className="text-[13px] last:[&>*]:border-b-0">
      <th scope="row" className={`${stockCell} text-left`}><StockProductIdentity product={product} /></th>
      <td className={stockCell}>{product.category}</td>
      <td className={`${stockCell} font-semibold`}><StockQuantity product={product} /></td>
      <td className={`${stockCell} font-semibold`}>{formatInventoryPrice(product.purchase_price)} / {product.unit}</td>
      <td className={stockCell}><StockProductActions product={product} detailHref={detailHref} editHref={editHref} /></td>
    </tr>
  );
}

export function StockProductCard({ product, detailHref, editHref }: StockProductProps) {
  return (
    <article className="grid min-w-0 gap-asah-10 rounded-2xl border border-asah-line bg-asah-white p-asah-12 text-[13px]">
      <StockProductIdentity product={product} mobile />
      <dl className="grid grid-cols-2 gap-asah-8">
        <div>
          <dt className="text-xs text-asah-text-secondary">Stok</dt>
          <dd className="font-semibold"><StockQuantity product={product} /></dd>
        </div>
        <div>
          <dt className="text-xs text-asah-text-secondary">Harga beli / satuan</dt>
          <dd className="font-semibold">{formatInventoryPrice(product.purchase_price)} / {product.unit}</dd>
        </div>
      </dl>
      <StockProductActions product={product} detailHref={detailHref} editHref={editHref} />
    </article>
  );
}
