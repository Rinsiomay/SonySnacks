import { Ellipsis, Package, Pencil } from "lucide-react";
import Link from "next/link";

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
    price: salePrice == null || !/^[0-9]+$/.test(salePrice) ? null : `Rp${numberFormat.format(BigInt(salePrice))}`,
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
          <span aria-hidden="true" className="flex size-asah-40 shrink-0 items-center justify-center rounded-lg bg-asah-cream text-asah-action-strong">
            <Package size={20} />
          </span>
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
