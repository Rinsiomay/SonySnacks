"use client";

import { ArrowLeft, ArrowRight, Check, CircleCheck, Info, PackageOpen, Pencil, Plus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { Button, buttonClassName } from "@/components/shared/button";
import { ProductPicker } from "@/components/shared/entity-picker";
import { TextAreaField, TextField } from "@/components/shared/field";
import { WizardSteps } from "@/components/shared/wizard-steps";
import type { Product, ProductQuery, StockReceiptDetail, StockReceiptInput } from "@/lib/products";
import { isReceiptDate, isReceiptQuantity, maxStock } from "@/lib/stock-receipt-input";

import { formatInventoryPrice, InventoryPhotoPlaceholder } from "./inventory-product";
import { productsUrl } from "./product-url";
import { submitStockReceipt } from "./stock-receipt-action";

type ReceiptProduct = Pick<Product, "id" | "name" | "sku" | "category" | "photo_url" | "stock" | "unit" | "purchase_price">;
type Review = { input: StockReceiptInput; key: string };

const steps = ["Pilih produk", "Jumlah & tanggal", "Periksa & simpan"];
const card = "grid min-w-0 gap-asah-14 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-20";
const field = "border-0 p-0!";
const secondary = "border-asah-line!";
const footer = "flex flex-wrap items-center justify-between gap-asah-8 border-t border-asah-line pt-asah-12";
const info = "flex min-w-0 items-start gap-asah-8 rounded-lg bg-asah-info-bg px-asah-12 py-asah-8 text-xs text-asah-ink";
const number = new Intl.NumberFormat("id-ID");
const date = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" });

function stock(value: number, unit: string) {
  return `${number.format(value)} ${unit}`;
}

function ProductIdentity({ product }: { product: ReceiptProduct }) {
  return (
    <div className="flex min-w-0 items-center gap-asah-10">
      {product.photo_url
        ? <Image src={product.photo_url} alt="" unoptimized width={48} height={48} className="size-12 shrink-0 rounded-lg object-cover" />
        : <InventoryPhotoPlaceholder className="size-12!" />}
      <div className="min-w-0 wrap-anywhere">
        <p className="text-sm font-bold">{product.name}</p>
        <p className="mt-asah-4 text-xs text-asah-text-secondary">{product.sku} · {product.category}</p>
      </div>
    </div>
  );
}

function FixedPurchasePrice({ product }: { product: ReceiptProduct }) {
  return <>{formatInventoryPrice(product.purchase_price)}/<wbr />{product.unit}</>;
}

function StockMetrics({ entries }: { entries: { label: string; value: ReactNode; positive?: boolean }[] }) {
  return (
    <dl className="grid grid-flow-col auto-cols-fr gap-asah-8 rounded-lg bg-asah-surface p-asah-10 min-[810px]:px-asah-12">
      {entries.map(({ label, value, positive }) => (
        <div key={label} className="min-w-0 wrap-anywhere">
          <dt className="text-xs text-asah-text-secondary">{label}</dt>
          <dd className={`mt-asah-4 text-sm font-bold tabular-nums min-[810px]:text-base ${positive ? "text-asah-success" : ""}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const saveErrors = {
  INVALID_KEY: "Permintaan tidak valid. Kembali ke langkah sebelumnya, lalu periksa lagi.",
  VALIDATION_ERROR: "Periksa kembali produk, jumlah, dan tanggal penerimaan.",
  IDEMPOTENCY_KEY_REUSED: "Permintaan ini sudah dipakai. Kembali ke langkah sebelumnya, lalu periksa lagi.",
};

export function StockReceiptWizard({ products, initialProductId, today, backHref, addHref, listQuery }: {
  products: ReceiptProduct[];
  initialProductId?: string;
  today: string;
  backHref: string;
  addHref: string;
  listQuery: ProductQuery;
}) {
  const [step, setStep] = useState(initialProductId ? 1 : 0);
  const [productId, setProductId] = useState(initialProductId ?? "");
  const [quantity, setQuantity] = useState("");
  const [receivedOn, setReceivedOn] = useState(today);
  const [note, setNote] = useState("");
  const [touchedQuantity, setTouchedQuantity] = useState(false);
  const [touchedDate, setTouchedDate] = useState(false);
  const [review, setReview] = useState<Review>();
  const [saved, setSaved] = useState<StockReceiptDetail>();
  const [saveError, setSaveError] = useState("");
  const [serverFieldError, setServerFieldError] = useState<{ field: "quantity" | "transaction_date"; message: string }>();
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const stepRegion = useRef<HTMLElement>(null);
  const product = products.find(item => item.id === productId);
  const amount = Number(quantity);
  const validAmount = /^[0-9]+$/.test(quantity) && isReceiptQuantity(amount);
  const overCapacity = validAmount && !!product && product.stock + amount > maxStock;
  const validDate = isReceiptDate(receivedOn, today);
  const quantityError = serverFieldError?.field === "quantity" ? serverFieldError.message
    : overCapacity ? "Jumlah penerimaan melebihi kapasitas stok."
    : (quantity !== "" || touchedQuantity) && !validAmount ? "Masukkan bilangan bulat lebih dari 0." : undefined;
  const dateError = serverFieldError?.field === "transaction_date" ? serverFieldError.message
    : touchedDate && !validDate ? "Pilih tanggal yang valid hingga hari ini." : undefined;

  function move(next: number) {
    setSaveError("");
    setStep(next);
    requestAnimationFrame(() => stepRegion.current?.querySelector<HTMLElement>("h2")?.focus());
  }

  function prepareReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouchedQuantity(true);
    setTouchedDate(true);
    if (!product || !validAmount || overCapacity || !validDate) return;
    setServerFieldError(undefined);
    setReview({
      input: { items: [{ product_id: product.id, quantity: amount }], transaction_date: receivedOn, note: note.trim() || undefined },
      key: crypto.randomUUID(),
    });
    move(2);
  }

  async function save() {
    if (!review || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const result = await submitStockReceipt(review.input, review.key);
      if ("errors" in result && result.errors) {
        // Wizard ini masih satu baris, jadi galat item selalu milik baris pertama.
        const problem = result.errors[0];
        if (problem && problem.field !== "product_id") {
          setServerFieldError({ field: problem.field, message: problem.message });
          move(1);
        } else {
          setSaveError(problem?.message ?? saveErrors.VALIDATION_ERROR);
        }
      } else if ("code" in result) {
        setSaveError(saveErrors[result.code]);
      } else {
        setSaved(result);
        move(3);
      }
    } catch {
      setSaveError("Simpanan belum dapat dikonfirmasi. Tekan Simpan barang masuk untuk mencoba lagi.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  if (!products.length) {
    return (
      <>
        <WizardSteps label="Langkah barang masuk" steps={steps} current={0} />
        <section className={card} aria-labelledby="receipt-empty">
          <span className="grid size-asah-36 place-items-center rounded-lg bg-asah-cream text-asah-action-strong">
            <PackageOpen aria-hidden="true" size={20} />
          </span>
          <div className="space-y-asah-5">
            <h2 id="receipt-empty" className="text-xl font-bold">Belum ada produk aktif</h2>
            <p className="text-[13px] text-asah-text-secondary">Tambahkan produk untuk mulai mencatat barang masuk.</p>
          </div>
          <div className="flex flex-wrap gap-asah-8">
            <Link href={addHref} className={buttonClassName()}><Plus aria-hidden="true" size={16} /> Tambah produk</Link>
            <Link href={backHref} className={buttonClassName({ variant: "secondary", className: secondary })}>Batal</Link>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <WizardSteps label="Langkah barang masuk" steps={steps} current={saved ? steps.length : step} />
      <section ref={stepRegion} className={card} aria-labelledby="receipt-step-heading">
        {step === 0 && (
          <>
            <div className="space-y-asah-5">
              <h2 id="receipt-step-heading" tabIndex={-1} className="text-xl font-bold">Pilih produk</h2>
              <p className="text-[13px] text-asah-text-secondary">Pilih produk yang diterima dari pabrik.</p>
            </div>
            <ProductPicker
              id="receipt-product" value={productId} options={products.map(item => ({ value: item.id, label: item.name }))}
              fieldClassName={field}
              onChange={event => {
                setProductId(event.target.value);
                setQuantity("");
                setTouchedQuantity(false);
                setServerFieldError(undefined);
              }}
            />
            {product && (
              <>
                <ProductIdentity product={product} />
                <StockMetrics entries={[
                  { label: "Stok saat ini", value: stock(product.stock, product.unit) },
                  { label: "Satuan", value: product.unit },
                  { label: "Harga beli tetap", value: <FixedPurchasePrice product={product} /> },
                ]} />
              </>
            )}
            <p className={info}>
              <Info aria-hidden="true" size={16} className="shrink-0 text-asah-info" />
              Jika dibuka dari Detail Produk, produk sudah terpilih dan formulir langsung ke langkah 2.
            </p>
            <div className={footer}>
              <Link href={backHref} className={buttonClassName({ variant: "secondary", className: secondary })}>
                <ArrowLeft aria-hidden="true" size={16} /> Kembali
              </Link>
              <Button onClick={() => move(1)} disabled={!product}>Lanjut <ArrowRight aria-hidden="true" size={16} /></Button>
            </div>
          </>
        )}

        {step === 1 && product && (
          <form noValidate onSubmit={prepareReview} className="grid min-w-0 gap-asah-14">
            <div className="space-y-asah-5">
              <h2 id="receipt-step-heading" tabIndex={-1} className="text-xl font-bold">Isi jumlah dan tanggal</h2>
              <p className="text-[13px] text-asah-text-secondary">Masukkan jumlah fisik yang diterima dan tanggal penerimaan.</p>
            </div>
            {initialProductId === product.id && (
              <p className={info}>
                <Info aria-hidden="true" size={16} className="shrink-0 text-asah-info" />
                Produk sudah terpilih dari Detail Produk. Bisa diganti lewat langkah Pilih produk.
              </p>
            )}
            <ProductIdentity product={product} />
            <div className="grid min-w-0 gap-asah-12 min-[810px]:grid-cols-2">
              <TextField
                id="receipt-quantity" label="Jumlah diterima" inputMode="numeric" autoComplete="off" required
                value={quantity} onChange={event => {
                  setQuantity(event.target.value);
                  if (serverFieldError?.field === "quantity") setServerFieldError(undefined);
                }} onBlur={() => setTouchedQuantity(true)}
                placeholder="0" trailing={product.unit} hint="Masukkan bilangan bulat lebih dari 0." error={quantityError} fieldClassName={field}
              />
              <TextField
                id="receipt-date" label="Tanggal penerimaan" type="date" max={today} required
                value={receivedOn} onChange={event => {
                  setReceivedOn(event.target.value);
                  setTouchedDate(true);
                  if (serverFieldError?.field === "transaction_date") setServerFieldError(undefined);
                }}
                onBlur={() => setTouchedDate(true)} error={dateError} fieldClassName={field} className="w-full"
              />
            </div>
            <TextAreaField
              id="receipt-note" label="Catatan (opsional)" value={note} onChange={event => setNote(event.target.value)}
              placeholder="Contoh: Batch pabrik, kemasan utuh" fieldClassName={field}
            />
            <StockMetrics entries={[
              { label: "Stok sebelum", value: stock(product.stock, product.unit) },
              { label: "Stok sesudah", value: validAmount && !overCapacity ? stock(product.stock + amount, product.unit) : "—" },
              { label: "Harga beli tetap", value: <FixedPurchasePrice product={product} /> },
            ]} />
            <div className={footer}>
              <Button variant="secondary" className={secondary} onClick={() => move(0)}><ArrowLeft aria-hidden="true" size={16} /> Kembali</Button>
              <Button type="submit" disabled={!validAmount || overCapacity || !validDate}>Lanjut <ArrowRight aria-hidden="true" size={16} /></Button>
            </div>
          </form>
        )}

        {step === 2 && review && product && (
          <>
            <div className="space-y-asah-5">
              <h2 id="receipt-step-heading" tabIndex={-1} className="text-xl font-bold">Periksa &amp; simpan</h2>
              <p className="text-[13px] text-asah-text-secondary">Pastikan jumlah dan tanggal penerimaan sudah benar.</p>
            </div>
            <div className="grid min-w-0 gap-asah-10 min-[810px]:grid-cols-2">
              <div className="grid min-w-0 content-start gap-asah-8 rounded-xl bg-asah-surface p-asah-12">
                <div className="flex items-center justify-between gap-asah-8">
                  <h3 className="text-sm font-bold">Produk</h3>
                  <Button variant="secondary" size="sm" className={secondary} aria-label="Ubah produk" disabled={saving} onClick={() => move(0)}>
                    <Pencil aria-hidden="true" size={14} /> Ubah
                  </Button>
                </div>
                <ProductIdentity product={product} />
                <p className="text-xs wrap-anywhere text-asah-text-secondary">Harga beli tetap: {formatInventoryPrice(product.purchase_price)} per {product.unit}.</p>
              </div>
              <div className="grid min-w-0 content-start gap-asah-8 rounded-xl bg-asah-surface p-asah-12">
                <div className="flex items-center justify-between gap-asah-8">
                  <h3 className="text-sm font-bold">Penerimaan</h3>
                  <Button variant="secondary" size="sm" className={secondary} aria-label="Ubah penerimaan" disabled={saving} onClick={() => move(1)}>
                    <Pencil aria-hidden="true" size={14} /> Ubah
                  </Button>
                </div>
                <p className="text-sm font-bold wrap-anywhere">{stock(review.input.items[0].quantity, product.unit)} · {date.format(new Date(review.input.transaction_date))}</p>
                {review.input.note && <p className="text-xs whitespace-pre-wrap wrap-anywhere text-asah-text-secondary">Catatan: {review.input.note}</p>}
              </div>
            </div>
            <StockMetrics entries={[
              { label: "Stok sebelum", value: stock(product.stock, product.unit) },
              { label: "Barang masuk", value: `+${stock(review.input.items[0].quantity, product.unit)}`, positive: true },
              { label: "Stok sesudah", value: stock(product.stock + review.input.items[0].quantity, product.unit) },
            ]} />
            {saveError && <p role="alert" className="rounded-lg bg-asah-error-bg p-asah-10 text-sm text-asah-error">{saveError}</p>}
            <div className={footer}>
              <Button variant="secondary" className={secondary} disabled={saving} onClick={() => move(1)}><ArrowLeft aria-hidden="true" size={16} /> Kembali</Button>
              <Button onClick={save} disabled={saving}><Check aria-hidden="true" size={16} />{saving ? "Menyimpan…" : "Simpan barang masuk"}</Button>
            </div>
          </>
        )}

        {saved && (
          <>
            <div className="grid gap-asah-10 rounded-xl bg-asah-success-bg p-asah-14">
              <CircleCheck aria-hidden="true" size={24} className="text-asah-success" />
              <div className="space-y-asah-5">
                <h2 id="receipt-step-heading" tabIndex={-1} className="text-xl font-bold">Barang masuk berhasil dicatat</h2>
                <p className="text-[13px] text-asah-text-secondary">Nomor transaksi {saved.number}</p>
                <p className="text-[13px] wrap-anywhere text-asah-text-secondary">
                  {stock(saved.items[0].quantity, saved.items[0].unit)} {saved.items[0].name} diterima pada {date.format(new Date(saved.transaction_date))}.
                </p>
              </div>
              <Link href={productsUrl({ ...listQuery, product: saved.items[0].product_id })} prefetch={false} className={buttonClassName({ className: "justify-self-start" })}>
                <ArrowRight aria-hidden="true" size={16} /> Lihat produk
              </Link>
            </div>
            <StockMetrics entries={[
              { label: "Stok terbaru", value: stock(saved.items[0].stock_change.after, saved.items[0].unit), positive: true },
              { label: "Stok sebelumnya", value: stock(saved.items[0].stock_change.before, saved.items[0].unit) },
            ]} />
          </>
        )}
      </section>
    </>
  );
}
