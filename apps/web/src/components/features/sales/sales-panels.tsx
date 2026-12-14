import { ArrowRight, CircleAlert, CircleCheck, Info, Pencil } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { transactionsUrl } from "@/components/features/transactions/transaction-url";
import { Button, buttonClassName } from "@/components/shared/button";
import { PartnerPicker } from "@/components/shared/entity-picker";
import { TextField } from "@/components/shared/field";
import type { SalePreview, SaleProblem, SaleProductOption } from "@/lib/sales";
import type { SaleDetail } from "@/lib/transactions";

import { DiscountEditor, type DiscountValue } from "./discount-editor";
import { priceSources, readItem, saleDate, saleMoney, type ItemInput } from "./sale-draft";
import { SaleItem } from "./sale-item";
import { TransactionSummary } from "./transaction-summary";

const fieldStyle = "border-0! p-0!";
const description = "text-[13px] leading-relaxed text-asah-text-secondary";
const choiceStyle = "min-h-11 rounded-lg border px-asah-10 py-asah-6 text-left text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-blue disabled:opacity-60";
const stockText = (unit: string, { before, after }: { before: number; after: number }) => `${before} ${unit} → ${after} ${unit}`;
const deductionText = (value: string | undefined) => value && value !== "0" ? `−${saleMoney(value)}` : saleMoney(value);

function saleFieldError(problem: SaleProblem | null | undefined, pointer: string) {
  return problem?.errors?.find(({ path }) => path === pointer || path.startsWith(pointer + "/"))?.message;
}

export type BuyerOption = { id: string; name: string; code: string };
export type BuyerFields = { kind: "partner" | "direct"; partnerId: string; name: string; date: string };

export function SaleNotice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warning" | "error" }) {
  const Icon = tone === "info" ? Info : CircleAlert;
  const color = tone === "error" ? "bg-asah-error-bg text-asah-error"
    : tone === "warning" ? "bg-asah-cream text-asah-action-strong" : "bg-asah-info-bg text-asah-info";
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-asah-8 rounded-lg p-asah-10 text-[13px] leading-relaxed ${color}`}>
      <Icon size={17} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </div>
  );
}

export function SaleBuyerFields({ buyers, value, today, disabled, error, onChange }: {
  buyers: BuyerOption[];
  value: BuyerFields;
  today: string;
  disabled: boolean;
  error?: SaleProblem;
  onChange: (patch: Partial<BuyerFields>) => void;
}) {
  return (
    <div className="grid gap-asah-16">
      <fieldset disabled={disabled} className="grid gap-asah-6">
        <legend className="mb-asah-6 text-[13px] font-semibold">Jenis pembeli</legend>
        <div className="grid grid-cols-2 gap-asah-8">
          {([{ id: "partner", label: "Mitra terdaftar" }, { id: "direct", label: "Tanpa mitra" }] as const).map(({ id, label }) => (
            <label key={id} className={`flex min-w-0 cursor-pointer items-center gap-asah-6 ${choiceStyle} ${value.kind === id ? "border-asah-action-strong bg-asah-cream" : "border-asah-line"}`}>
              <input type="radio" name="buyer-type" checked={value.kind === id} onChange={() => onChange({ kind: id })} className="accent-asah-action-strong" />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-asah-16 min-[810px]:grid-cols-2">
        {value.kind === "partner" ? (
          <PartnerPicker label="Toko atau sales" fieldClassName={fieldStyle} disabled={disabled}
            options={buyers.map(({ id, name, code }) => ({ value: id, label: `${name} · ${code}` }))}
            placeholder="Pilih toko atau sales" value={value.partnerId}
            error={saleFieldError(error, "/buyer/partner_id")}
            onChange={(event) => onChange({ partnerId: event.target.value })} />
        ) : (
          <TextField label="Nama pembeli (opsional)" fieldClassName={fieldStyle} disabled={disabled}
            error={saleFieldError(error, "/buyer/name")}
            placeholder="Masukkan nama pembeli" value={value.name} onChange={(event) => onChange({ name: event.target.value })} />
        )}
        <TextField label="Tanggal penjualan" type="date" max={today} required disabled={disabled}
          error={saleFieldError(error, "/transaction_date")}
          fieldClassName={fieldStyle} value={value.date} onChange={(event) => onChange({ date: event.target.value })} />
      </div>
      <SaleNotice>{value.kind === "partner" ? "Untuk mitra terdaftar, harga otomatis memakai harga acuan jika tersedia. Jika belum ada, gunakan harga normal produk atau isi harga manual."
        : "Tanpa mitra, harga otomatis memakai harga normal produk. Jika belum tersedia, isi harga manual. Nama kosong dicatat sebagai Pembeli langsung."}</SaleNotice>
    </div>
  );
}

const modes = [
  { id: "auto", label: "Otomatis" },
  { id: "normal", label: "Pakai harga normal" },
  { id: "manual", label: "Harga manual" },
] as const;

export function SaleItemFields({ row, product, index, problem, disabled, onChange, onRemove }: {
  row: ItemInput;
  product: SaleProductOption;
  index: number;
  problem: SaleProblem | null;
  disabled: boolean;
  onChange: (patch: Partial<ItemInput>) => void;
  onRemove: () => void;
}) {
  const { quantity, price, source, line, quantityError, priceError, discountError } = readItem(row, product);
  const error = (field: string) => saleFieldError(problem, `/items/${index}/${field}`);
  const productError = error("product_id") ?? error("price_mode");
  return (
    <SaleItem mode="edit" productName={product.name} unit={product.unit} quantity={quantity} quantityText={row.quantity}
      unitPrice={row.mode === "manual" ? row.price : price} subtotal={line ? String(line.gross) : null}
      onQuantityTextChange={(quantity) => onChange({ quantity })}
      onUnitPriceChange={row.mode === "manual" ? (price) => onChange({ price }) : undefined}
      quantityError={error("quantity") ?? quantityError} priceError={error("sale_price") ?? priceError}
      disabled={disabled} onRemove={onRemove}
      discount={<DiscountEditor scope="item" value={row.discount} onChange={(discount) => onChange({ discount })} disabled={disabled}
        basis={line ? `Berlaku untuk subtotal item ini ${saleMoney(line.gross)}.` : undefined}
        deduction={line && line.itemDiscount > BigInt(0) ? (
          <>{deductionText(String(line.itemDiscount))}<span className="block">Subtotal setelah diskon {saleMoney(line.base)}</span></>
        ) : undefined} error={error("discount") ?? discountError} />}
    >
      {productError && <SaleNotice tone="error">{productError}</SaleNotice>}
      <div className={`${description} space-y-asah-5`}>
        <p>Stok <strong>{product.stock} {product.unit}</strong> · Satuan {product.unit}</p>
        <p>Harga beli tetap <strong>{saleMoney(product.purchase_price)}/{product.unit}</strong></p>
        {price !== null && <p>Sumber harga <strong className="text-asah-action-strong">{priceSources[source]}</strong></p>}
      </div>
      <div role="group" aria-label={`Pilihan harga ${product.name}`} className="flex flex-wrap gap-asah-6">
        {modes.filter(({ id }) => id !== "normal" || product.normal_sale_price !== null || row.mode === id).map(({ id, label }) => (
          <Button key={id} variant={row.mode === id ? "subtle" : "secondary"} size="sm"
            aria-pressed={row.mode === id} disabled={disabled} onClick={() => onChange({ mode: id })}>{label}</Button>
        ))}
      </div>
    </SaleItem>
  );
}

export function SaleReview({ current, base, discount, discountError, disabled, problem, onDiscount, onEdit }: {
  current: SalePreview | null;
  base: SalePreview;
  discount: DiscountValue;
  discountError?: string;
  disabled: boolean;
  problem: SaleProblem | null;
  onDiscount: (discount: DiscountValue) => void;
  onEdit: () => void;
}) {
  const totals = current?.totals;
  return (
    <>
      <div className="grid items-start gap-asah-14 min-[810px]:grid-cols-[minmax(0,1fr)_270px]">
        <div className="grid gap-asah-10">
          <div className="flex items-center justify-between gap-asah-8">
            <h3 className="text-[15px] font-semibold">Item penjualan</h3>
            <Button size="sm" variant="secondary" disabled={disabled} onClick={onEdit}><Pencil size={16} aria-hidden="true" /> Ubah</Button>
          </div>
          {(current ?? base).items.map((item, index) => {
            const stockError = problem?.errors?.find(({ path }) => path === `/items/${index}/quantity`);
            return (
              <SaleItem key={item.product_id} mode="read" productName={item.name} sku={item.sku} unit={item.unit}
                quantity={item.quantity} unitPrice={item.sale_price} subtotal={item.gross_sales}>
                <div className={description}>
                  {current && !stockError && <p>Stok sebelum → sesudah <strong>{stockText(item.unit, item.stock_change)}</strong></p>}
                  <p>{priceSources[item.price_source]} · Harga beli tetap {saleMoney(item.purchase_price)}/{item.unit}</p>
                  {item.discount && <p>Diskon item {deductionText(item.item_discount)} · Setelah diskon {saleMoney(BigInt(item.gross_sales) - BigInt(item.item_discount))}</p>}
                </div>
                {stockError && <SaleNotice tone="error">{stockError.message}</SaleNotice>}
              </SaleItem>
            );
          })}
        </div>
        <div className="grid gap-asah-10">
          <DiscountEditor scope="transaction" value={discount} onChange={onDiscount} disabled={disabled}
            basis={`Dihitung dari subtotal setelah diskon item ${saleMoney(base.totals.after_item_discounts)}.`}
            deduction={totals?.transaction_discount !== "0" ? deductionText(totals?.transaction_discount) : undefined}
            error={discountError} />
          <TransactionSummary title="Ringkasan penjualan" totalLabel="Total setelah diskon"
            buyer={`${base.buyer.name} · ${saleDate(base.transaction_date)}`}
            total={saleMoney(totals?.net_sales)} profit={saleMoney(totals?.profit) ?? null}
            rows={[
              { id: "gross", label: "Subtotal awal", value: saleMoney(base.totals.gross_sales) },
              { id: "item", label: "Diskon item", value: deductionText(base.totals.item_discount) },
              { id: "base", label: "Setelah diskon item", value: saleMoney(base.totals.after_item_discounts) },
              { id: "discount", label: current && discount.type === "persen" && discount.value.trim() ? `Diskon transaksi (${discount.value.trim()}%)` : "Diskon transaksi", value: deductionText(totals?.transaction_discount) },
              { id: "cost", label: "Modal", value: saleMoney(base.totals.cost_of_goods) },
            ]} />
        </div>
      </div>
      {current?.warnings.map((warning) => <SaleNotice key={warning.code} tone="warning">{warning.message}</SaleNotice>)}
      {current && <SaleNotice>Stok baru berkurang setelah Simpan penjualan berhasil. Angka sesudah di atas masih berupa proyeksi.</SaleNotice>}
    </>
  );
}

export function SaleConfirmation({ sale }: { sale: SaleDetail }) {
  return (
    <div className="grid gap-asah-16">
      <header className="grid justify-items-start gap-asah-10 rounded-2xl bg-asah-success-bg p-asah-18">
        <span className="grid size-asah-36 place-items-center rounded-lg bg-asah-white text-asah-success"><CircleCheck size={22} aria-hidden="true" /></span>
        <h2 id="sale-step-title" tabIndex={-1} className="text-[17px] font-bold min-[810px]:text-[21px]">Penjualan berhasil dicatat</h2>
        <p className={`${description} wrap-anywhere`}>
          <strong>{sale.number}</strong> · {sale.buyer.name} · {saleDate(sale.transaction_date)}.
          {" "}Total setelah diskon <strong>{saleMoney(sale.totals.net_sales)}</strong>. Stok sudah diperbarui.
        </p>
        <Link href={transactionsUrl({ from: sale.transaction_date, to: sale.transaction_date, type: "penjualan" }, sale.id) + "&receipt=1"} className={buttonClassName()}>
          Lihat transaksi <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>
      <section className="rounded-xl border border-asah-line bg-asah-surface p-asah-12" aria-label="Stok aktual">
        <h3 className="font-bold">Stok setelah transaksi</h3>
        <ul className="mt-asah-8 grid gap-asah-6">
          {sale.items.map((item) => (
            <li key={item.id} className="flex flex-wrap justify-between gap-asah-8 text-sm">
              <span>{item.name}</span><strong>{stockText(item.unit, item.stock_change)}</strong>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
