"use client";

import { ArrowLeft, ArrowRight, Check, CircleCheck, Info, PackageOpen, Pencil, Plus, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { transactionsUrl } from "@/components/features/transactions/transaction-url";
import { Button, buttonClassName } from "@/components/shared/button";
import { ProductPicker } from "@/components/shared/entity-picker";
import { TextAreaField, TextField } from "@/components/shared/field";
import { WizardSteps } from "@/components/shared/wizard-steps";
import type { Product, ProductQuery, StockReceiptDetail, StockReceiptInput } from "@/lib/products";
import { isReceiptDate } from "@/lib/stock-receipt-input";
import { receiptItems, receiptQuantity, receiptRowProblem, rowErrors, rowOptions, type ReceiptRow, type ReceiptRowErrors } from "@/lib/stock-receipt-rows";

import { formatInventoryPrice, InventoryPhotoPlaceholder } from "./inventory-product";
import { productsUrl } from "./product-url";
import { submitStockReceipt } from "./stock-receipt-action";

type ReceiptProduct = Pick<Product, "id" | "name" | "sku" | "category" | "photo_url" | "stock" | "unit" | "purchase_price">;
type Review = { input: StockReceiptInput; key: string };

const steps = ["Produk & jumlah", "Tanggal & catatan", "Periksa & simpan"];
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

function ReceiptRowFields({ row, position, options, errors, removable, onChange, onBlur, onRemove }: {
  row: ReceiptRow;
  position: number;
  options: ReceiptProduct[];
  errors: ReceiptRowErrors;
  removable: boolean;
  onChange: (patch: Partial<ReceiptRow>) => void;
  onBlur: () => void;
  onRemove: () => void;
}) {
  const product = options.find(({ id }) => id === row.productId);
  const amount = receiptQuantity(row.quantity);
  return (
    <div role="group" aria-label={`Produk ${position}`} data-row={row.key} className="grid min-w-0 gap-asah-10 rounded-xl border border-asah-line p-asah-12">
      <div className="flex items-center justify-between gap-asah-8">
        <h3 className="text-sm font-bold">Produk {position}</h3>
        <Button variant="ghost" size="sm" className="text-asah-error!" disabled={!removable} onClick={onRemove}
          aria-label={`Hapus produk ${position}${product ? `, ${product.name}` : ""}`}>
          <Trash2 aria-hidden="true" size={16} /> Hapus
        </Button>
      </div>
      <div className="grid min-w-0 items-start gap-asah-12 min-[810px]:grid-cols-2">
        <ProductPicker
          id={`receipt-product-${row.key}`} value={product ? row.productId : ""} error={errors.product_id} fieldClassName={field}
          options={options.map(({ id, name, sku }) => ({ value: id, label: `${name} · ${sku}` }))}
          onChange={event => onChange({ productId: event.target.value, quantity: "" })}
        />
        <TextField
          id={`receipt-quantity-${row.key}`} label="Jumlah diterima" inputMode="numeric" autoComplete="off" required
          value={row.quantity} onChange={event => onChange({ quantity: event.target.value })} onBlur={onBlur}
          placeholder="0" trailing={product?.unit} hint="Masukkan bilangan bulat lebih dari 0." error={errors.quantity} fieldClassName={field}
        />
      </div>
      {product && (
        <StockMetrics entries={[
          { label: "Stok sebelum", value: stock(product.stock, product.unit) },
          { label: "Stok sesudah", value: amount !== null && !errors.quantity ? stock(product.stock + amount, product.unit) : "—" },
          { label: "Harga beli tetap", value: <FixedPurchasePrice product={product} /> },
        ]} />
      )}
    </div>
  );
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
  const [step, setStep] = useState(0);
  const [rows, setRows] = useState<ReceiptRow[]>([{ key: 1, productId: initialProductId ?? "", quantity: "" }]);
  const [touched, setTouched] = useState<ReadonlySet<number>>(new Set());
  const [serverErrors, setServerErrors] = useState<Record<number, ReceiptRowErrors>>({});
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set());
  const [receivedOn, setReceivedOn] = useState(today);
  const [touchedDate, setTouchedDate] = useState(false);
  const [serverDateError, setServerDateError] = useState("");
  const [note, setNote] = useState("");
  const [review, setReview] = useState<Review>();
  const [saved, setSaved] = useState<StockReceiptDetail>();
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const inFlight = useRef(false);
  const nextKey = useRef(2);
  const stepRegion = useRef<HTMLElement>(null);
  const items = receiptItems(rows, products);
  const validDate = isReceiptDate(receivedOn, today);
  const dateError = serverDateError || (touchedDate && !validDate ? "Pilih tanggal yang valid hingga hari ini." : undefined);
  // Hasil simpan yang belum pasti hanya boleh diulang dengan isi dan kunci yang sama, supaya stok tidak masuk dua kali.
  const locked = saving || unconfirmed;

  function focus(selector: string) {
    requestAnimationFrame(() => stepRegion.current?.querySelector<HTMLElement>(selector)?.focus());
  }

  function move(next: number, selector = "h2") {
    setSaveError("");
    setStep(next);
    focus(selector);
  }

  function errorsFor(row: ReceiptRow): ReceiptRowErrors {
    const problem = receiptRowProblem(row, products);
    const shown = touched.has(row.key);
    return {
      product_id: shown ? problem.product_id : undefined,
      quantity: shown || row.quantity !== "" ? problem.quantity : undefined,
      ...serverErrors[row.key],
    };
  }

  function clearServerErrors(key: number, keepProduct = false) {
    setServerErrors(current => {
      const next = { ...current };
      const product = next[key]?.product_id;
      delete next[key];
      if (keepProduct && product) next[key] = { product_id: product };
      return next;
    });
  }

  function changeRow(key: number, patch: Partial<ReceiptRow>) {
    setRows(current => current.map(row => row.key === key ? { ...row, ...patch } : row));
    clearServerErrors(key, patch.productId === undefined);
    // Ganti produk mengosongkan jumlah, jadi galat jumlah baru muncul lagi setelah diisi.
    if (patch.productId !== undefined) setTouched(current => new Set([...current].filter(entry => entry !== key)));
  }

  function addRow() {
    const key = nextKey.current;
    nextKey.current += 1;
    setRows(current => [...current, { key, productId: "", quantity: "" }]);
    focus(`#receipt-product-${key}`);
  }

  function removeRow(key: number) {
    if (rows.length === 1) return;
    const index = rows.findIndex(row => row.key === key);
    const rest = rows.filter(row => row.key !== key);
    setRows(rest);
    clearServerErrors(key);
    focus(`#receipt-product-${rest[Math.min(index, rest.length - 1)].key}`);
  }

  function submitRows(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(new Set(rows.map(({ key }) => key)));
    if (!items || Object.keys(serverErrors).length) {
      focus('[aria-invalid="true"]');
      return;
    }
    move(1);
  }

  function prepareReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouchedDate(true);
    if (!items || !validDate || serverDateError) {
      focus('[aria-invalid="true"]');
      return;
    }
    setReview({ input: { items, transaction_date: receivedOn, note: note.trim() || undefined }, key: crypto.randomUUID() });
    move(2);
  }

  async function save() {
    if (!review || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const result = await submitStockReceipt(review.input, review.key);
      setUnconfirmed(false);
      if ("errors" in result && result.errors) {
        const byRow = rowErrors(rows, result.errors);
        const date = result.errors.find(error => error.field === "transaction_date");
        setServerErrors(byRow);
        setServerDateError(date?.message ?? "");
        setRejected(current => new Set([...current, ...rows.filter(({ key }) => byRow[key]?.product_id).map(({ productId }) => productId)]));
        if (Object.keys(byRow).length) move(0, '[aria-invalid="true"]');
        else if (date) move(1, '[aria-invalid="true"]');
        else setSaveError(saveErrors.VALIDATION_ERROR);
      } else if ("code" in result) {
        setSaveError(saveErrors[result.code]);
      } else {
        setSaved(result);
        move(3);
      }
    } catch {
      setUnconfirmed(true);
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
          <form noValidate onSubmit={submitRows} className="grid min-w-0 gap-asah-14">
            <div className="space-y-asah-5">
              <h2 id="receipt-step-heading" tabIndex={-1} className="text-xl font-bold">Isi produk dan jumlah</h2>
              <p className="text-[13px] text-asah-text-secondary">Masukkan semua produk yang datang dalam satu kiriman pabrik.</p>
            </div>
            {initialProductId && (
              <p className={info}>
                <Info aria-hidden="true" size={16} className="shrink-0 text-asah-info" />
                Produk sudah terpilih dari Detail Produk. Bisa diganti atau ditambah produk lain.
              </p>
            )}
            {rows.map((row, index) => (
              <ReceiptRowFields
                key={row.key} row={row} position={index + 1} options={rowOptions(row, rows, products, rejected)} errors={errorsFor(row)}
                removable={rows.length > 1} onChange={patch => changeRow(row.key, patch)} onRemove={() => removeRow(row.key)}
                onBlur={() => { if (row.productId) setTouched(current => new Set([...current, row.key])); }}
              />
            ))}
            <Button variant="secondary" className={`w-fit ${secondary} text-asah-action-strong!`} onClick={addRow}
              disabled={rows.length >= products.length}>
              <Plus aria-hidden="true" size={16} /> Tambah produk lain
            </Button>
            <div className={footer}>
              <Link href={backHref} className={buttonClassName({ variant: "secondary", className: secondary })}>
                <ArrowLeft aria-hidden="true" size={16} /> Kembali
              </Link>
              <Button type="submit">Lanjut <ArrowRight aria-hidden="true" size={16} /></Button>
            </div>
          </form>
        )}

        {step === 1 && (
          <form noValidate onSubmit={prepareReview} className="grid min-w-0 gap-asah-14">
            <div className="space-y-asah-5">
              <h2 id="receipt-step-heading" tabIndex={-1} className="text-xl font-bold">Isi tanggal dan catatan</h2>
              <p className="text-[13px] text-asah-text-secondary">Tanggal dan catatan berlaku untuk {number.format(rows.length)} produk di penerimaan ini.</p>
            </div>
            <TextField
              id="receipt-date" label="Tanggal penerimaan" type="date" max={today} required
              value={receivedOn} onChange={event => {
                setReceivedOn(event.target.value);
                setTouchedDate(true);
                setServerDateError("");
              }}
              onBlur={() => setTouchedDate(true)} error={dateError} fieldClassName={field} className="w-full"
            />
            <TextAreaField
              id="receipt-note" label="Catatan (opsional)" value={note} onChange={event => setNote(event.target.value)}
              placeholder="Contoh: Batch pabrik, kemasan utuh" fieldClassName={field}
            />
            <div className={footer}>
              <Button variant="secondary" className={secondary} onClick={() => move(0)}><ArrowLeft aria-hidden="true" size={16} /> Kembali</Button>
              <Button type="submit">Lanjut <ArrowRight aria-hidden="true" size={16} /></Button>
            </div>
          </form>
        )}

        {step === 2 && review && (
          <>
            <div className="space-y-asah-5">
              <h2 id="receipt-step-heading" tabIndex={-1} className="text-xl font-bold">Periksa &amp; simpan</h2>
              <p className="text-[13px] text-asah-text-secondary">Pastikan produk, jumlah, dan tanggal penerimaan sudah benar. Semua produk disimpan sebagai satu transaksi.</p>
            </div>
            <div className="grid min-w-0 content-start gap-asah-8 rounded-xl bg-asah-surface p-asah-12">
              <div className="flex items-center justify-between gap-asah-8">
                <h3 className="text-sm font-bold">Penerimaan</h3>
                <Button variant="secondary" size="sm" className={secondary} aria-label="Ubah penerimaan" disabled={locked} onClick={() => move(1)}>
                  <Pencil aria-hidden="true" size={14} /> Ubah
                </Button>
              </div>
              <p className="text-sm font-bold wrap-anywhere">{number.format(review.input.items.length)} produk · {date.format(new Date(review.input.transaction_date))}</p>
              {review.input.note && <p className="text-xs whitespace-pre-wrap wrap-anywhere text-asah-text-secondary">Catatan: {review.input.note}</p>}
            </div>
            <div className="flex items-center justify-between gap-asah-8">
              <h3 className="text-sm font-bold">Produk</h3>
              <Button variant="secondary" size="sm" className={secondary} aria-label="Ubah produk" disabled={locked} onClick={() => move(0)}>
                <Pencil aria-hidden="true" size={14} /> Ubah
              </Button>
            </div>
            <ul className="grid min-w-0 gap-asah-10">
              {review.input.items.map(({ product_id, quantity }) => {
                const product = products.find(({ id }) => id === product_id);
                return product && (
                  <li key={product_id} className="grid min-w-0 gap-asah-10 rounded-xl border border-asah-line p-asah-12">
                    <ProductIdentity product={product} />
                    <StockMetrics entries={[
                      { label: "Stok sebelum", value: stock(product.stock, product.unit) },
                      { label: "Barang masuk", value: `+${stock(quantity, product.unit)}`, positive: true },
                      { label: "Stok sesudah", value: stock(product.stock + quantity, product.unit) },
                    ]} />
                  </li>
                );
              })}
            </ul>
            {saveError && <p role="alert" className="rounded-lg bg-asah-error-bg p-asah-10 text-sm text-asah-error">{saveError}</p>}
            <div className={footer}>
              <Button variant="secondary" className={secondary} disabled={locked} onClick={() => move(1)}><ArrowLeft aria-hidden="true" size={16} /> Kembali</Button>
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
                  {saved.items.length === 1
                    ? `${stock(saved.items[0].quantity, saved.items[0].unit)} ${saved.items[0].name}`
                    : `${number.format(saved.items.length)} produk`} diterima pada {date.format(new Date(saved.transaction_date))}.
                </p>
              </div>
              <div className="flex flex-wrap gap-asah-8">
                <Link href={transactionsUrl({}, saved.id)} prefetch={false} className={buttonClassName()}>
                  <ArrowRight aria-hidden="true" size={16} /> Lihat transaksi
                </Link>
                {saved.items.length === 1 && (
                  <Link href={productsUrl({ ...listQuery, product: saved.items[0].product_id })} prefetch={false}
                    className={buttonClassName({ variant: "secondary", className: secondary })}>
                    Lihat produk
                  </Link>
                )}
              </div>
            </div>
            <ul className="grid min-w-0 gap-asah-10">
              {saved.items.map(item => (
                <li key={item.id} className="grid min-w-0 gap-asah-8">
                  {saved.items.length > 1 && <h3 className="text-sm font-bold wrap-anywhere">{item.name}</h3>}
                  <StockMetrics entries={[
                    { label: "Stok terbaru", value: stock(item.stock_change.after, item.unit), positive: true },
                    { label: "Stok sebelumnya", value: stock(item.stock_change.before, item.unit) },
                  ]} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
