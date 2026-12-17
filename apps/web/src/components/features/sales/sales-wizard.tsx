"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { loadSaleProducts, refreshSaleViews } from "@/app/dashboard/catat-penjualan/actions";
import { Button, buttonClassName } from "@/components/shared/button";
import { ProductPicker } from "@/components/shared/entity-picker";
import { FeedbackState } from "@/components/shared/feedback-state";
import { CenteredLoading } from "@/components/shared/page-data";
import { useSaleProductSnapshots } from "@/components/shared/page-data-cache";
import { WizardSteps } from "@/components/shared/wizard-steps";
import { discountAmount, isDiscountWithinBase } from "@/lib/sale-calculation";
import { previewSale, saveSale } from "@/lib/sale-writes";
import type { SaleBuyerDraft, SaleDraft, SalePreview, SaleProblem, SaleProductOption } from "@/lib/sales";
import { isReceiptDate } from "@/lib/stock-receipt-input";
import type { SaleDetail } from "@/lib/transactions";

import type { DiscountValue } from "./discount-editor";
import { emptyDiscount, newItem, readDiscount, readItem, saleMoney, type ItemInput } from "./sale-draft";
import { SaleBuyerFields, SaleConfirmation, SaleItemFields, SaleNotice, SaleReview, type BuyerFields, type BuyerOption } from "./sales-panels";

const steps = ["Mitra & tanggal", "Item penjualan", "Periksa & simpan"];
const titles = ["Pilih pembeli dan tanggal", "Item penjualan", "Periksa & simpan"];
const descriptions = [
  "Tentukan jenis pembeli, lalu isi tanggal transaksi.",
  "Masukkan jumlah dan harga jual untuk setiap produk.",
  "Periksa harga yang dipakai, perubahan stok, dan total transaksi.",
];

type ApprovedPreview = { preview: SalePreview; draft: SaleDraft };
type SaveAttempt = ApprovedPreview & { key: string };

type SaleSource = { href: string; label: string };

function SaleHeading({ saving, source }: { saving: boolean; source: SaleSource }) {
  const navigation = { variant: "ghost", size: "sm", className: "min-h-9! min-w-0 justify-self-start px-0! text-asah-action-strong!" } as const;
  const back = <><ArrowLeft size={16} aria-hidden="true" className="shrink-0" /> <span className="min-w-0 text-left wrap-anywhere">{source.label}</span></>;
  return (
    <>
      {saving ? <Button disabled {...navigation}>{back}</Button> : <Link href={source.href} className={buttonClassName(navigation)}>{back}</Link>}
      <div className="grid gap-asah-5">
        <p className="text-asah-dashboard-kicker font-bold text-asah-action-strong uppercase">Workspace inventori</p>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight min-[810px]:text-[34px]">Catat Penjualan</h1>
        <p className="text-[13px] text-asah-text-secondary">Catat penjualan untuk toko atau sales.</p>
      </div>
    </>
  );
}

function makeDraft(buyer: SaleBuyerDraft, date: string, rows: ItemInput[], products: SaleProductOption[], value: DiscountValue): SaleDraft | null {
  const discount = readDiscount(value);
  if (!rows.length || discount === undefined) return null;
  const items: SaleDraft["items"] = [];
  for (const row of rows) {
    const product = products.find(({ id }) => id === row.id);
    if (!product) return null;
    const item = readItem(row, product);
    if (item.price === null || item.quantityError || item.discountError) return null;
    items.push({ product_id: row.id, quantity: item.quantity, price_mode: row.mode, discount: item.discount,
      ...(row.mode === "manual" ? { sale_price: item.price } : {}) });
  }
  return { buyer, transaction_date: date, items, discount };
}

export function SalesWizard({ buyers, today, initialDate, cacheKey, initialProductId, source }: {
  buyers: BuyerOption[];
  today: string;
  initialDate: string;
  cacheKey: string;
  initialProductId?: string;
  source: SaleSource;
}) {
  const productSnapshots = useSaleProductSnapshots();
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState<BuyerFields>({ kind: "partner", partnerId: "", name: "", date: initialDate });
  const [products, setProducts] = useState<SaleProductOption[]>([]);
  const [items, setItems] = useState<ItemInput[]>(() => initialProductId ? [newItem(initialProductId)] : []);
  const [discount, setDiscount] = useState<DiscountValue>(emptyDiscount);
  const [base, setBase] = useState<SalePreview | null>(null);
  const [approved, setApproved] = useState<ApprovedPreview | null>(null);
  const [pendingSave, setPendingSave] = useState<SaveAttempt | null>(null);
  const [sale, setSale] = useState<SaleDetail | null>(null);
  const [busy, setBusy] = useState<"products" | "review" | "save" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [problem, setProblem] = useState<SaleProblem | null>(null);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const requestId = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const submitting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const buyer: SaleBuyerDraft = fields.kind === "partner" ? { type: "partner", partner_id: fields.partnerId }
    : { type: "direct", name: fields.name.trim() };
  const buyerName = buyer.type === "partner" ? buyers.find(({ id }) => id === buyer.partner_id)?.name : buyer.name || "Pembeli langsung";

  const basis = BigInt(base?.totals.after_item_discounts ?? 0);
  function transactionDiscountError(value: DiscountValue) {
    const entered = readDiscount(value);
    if (entered === undefined) return "Isi potongan Rp atau persen yang valid.";
    if (base && !isDiscountWithinBase(entered, discountAmount(entered, basis), basis)) {
      return `Diskon tidak boleh melebihi subtotal ${saleMoney(basis)}.`;
    }
    return undefined;
  }

  useEffect(() => {
    if (step || sale) (heading.current ?? document.getElementById("sale-step-title"))?.focus();
  }, [step, sale]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function cancelRefresh() {
    requestId.current += 1;
    clearTimeout(timer.current);
    setRefreshing(false);
  }

  function clearMessages() {
    setFailure("");
    setNotice("");
    setProblem(null);
  }

  function showInvalidField() {
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  }

  function showProblem(result: SaleProblem) {
    const fields = result.errors?.map(({ path }) => path) ?? [];
    if (fields.some(path => path === "/transaction_date" || path.startsWith("/buyer/"))) {
      setStep(0);
    } else if (fields.some(path => path.startsWith("/items/") && !path.endsWith("/quantity"))) {
      setStep(1);
    }
    setProblem(result);
  }

  async function goToItems(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !isReceiptDate(fields.date, today)) return;
    clearMessages();
    await loadItems();
  }

  async function loadItems() {
    const productKey = JSON.stringify([cacheKey, buyer]);
    const cached = productSnapshots?.get(productKey);
    // Produk yang baru dibuat atau baru aktif lagi belum ada di daftar lama. Tunggu daftar terbaru supaya tidak disebut tidak aktif.
    const previous = items.every((row) => cached?.some(({ id }) => id === row.id)) ? cached : undefined;
    if (previous) {
      setProducts(previous);
      setStep(1);
    }
    setBusy("products");
    try {
      const latest = await loadSaleProducts(buyer);
      productSnapshots?.set(productKey, latest);
      setProducts(latest);
      setStep(1);
    } catch {
      setFailure(previous ? "Daftar produk belum dapat diperbarui." : "Daftar produk belum dapat dimuat. Coba lagi.");
    } finally {
      setBusy(null);
    }
  }

  async function getPreview(draft: SaleDraft, id: number, approve = true): Promise<SalePreview | SaleProblem | null> {
    try {
      const result = await previewSale(draft);
      if (id !== requestId.current) return null;
      if ("code" in result) {
        showProblem(result);
        return result;
      }
      setBase(result);
      if (approve) setApproved({ preview: result, draft });
      return result;
    } catch {
      if (id === requestId.current) setFailure("Pratinjau belum dapat dimuat. Coba periksa ulang.");
      return null;
    }
  }

  async function getReview(draft: SaleDraft, id: number, approve = true) {
    const result = await getPreview(draft, id, approve);
    if (id !== requestId.current) return false;
    if (result && "code" in result && result.code === "DISCOUNT_EXCEEDS_BASE" && result.errors?.some(({ path }) => path === "/discount")) {
      const latestBase = await getPreview({ ...draft, discount: null }, id, false);
      return latestBase !== null && "preview_token" in latestBase;
    }
    return result !== null && "preview_token" in result;
  }

  async function openReview() {
    if (busy) return;
    clearMessages();
    setApproved(null);
    if (!items.length) {
      setFailure("Tambahkan minimal satu produk.");
      return;
    }
    // Check the items even if a previously edited transaction discount is now too large.
    const draft = makeDraft(buyer, fields.date, items, products, emptyDiscount);
    if (!draft) {
      showInvalidField();
      return;
    }
    setBusy("review");
    const id = ++requestId.current;
    const selected = readDiscount(discount);
    const valid = await getReview({ ...draft, discount: selected ?? null }, id, selected !== undefined);
    if (valid) setStep(2);
    setBusy(null);
    if (id === requestId.current && !valid) showInvalidField();
  }

  function changeDiscount(value: DiscountValue) {
    cancelRefresh();
    clearMessages();
    setDiscount(value);
    setApproved(null);
    if (transactionDiscountError(value)) return;
    const draft = makeDraft(buyer, fields.date, items, products, value);
    if (!draft) return;
    setRefreshing(true);
    const id = requestId.current;
    timer.current = setTimeout(async () => {
      await getReview(draft, id);
      if (id === requestId.current) setRefreshing(false);
    }, 300);
  }

  async function editItems() {
    cancelRefresh();
    setApproved(null);
    await loadItems();
  }

  async function save() {
    if (submitting.current || refreshing || busy) return;
    const attempt = pendingSave ?? (approved && { ...approved, key: crypto.randomUUID() });
    if (!attempt) return;
    submitting.current = true;
    setBusy("save");
    clearMessages();
    try {
      const result = await saveSale({ ...attempt.draft, preview_token: attempt.preview.preview_token }, attempt.key);
      if (!("code" in result)) {
        setPendingSave(null);
        setSale(result);
        void refreshSaleViews().catch(() => undefined);
        return;
      }
      if (result.code === "IDEMPOTENCY_IN_PROGRESS") {
        setPendingSave(attempt);
        setFailure("Penyimpanan masih diproses. Coba simpan ulang untuk melihat hasilnya.");
        return;
      }
      setPendingSave(null);
      setApproved(null);
      if (result.code === "PREVIEW_EXPIRED" || result.code === "PREVIEW_CHANGED") {
        setNotice(result.code === "PREVIEW_EXPIRED"
          ? "Pratinjau kedaluwarsa. Periksa lagi isian dan angka terbaru sebelum menyimpan."
          : "Harga atau proyeksi stok berubah. Periksa lagi angka terbaru sebelum menyimpan.");
        await getReview(attempt.draft, ++requestId.current);
      } else {
        showProblem(result);
      }
    } catch {
      setPendingSave(attempt);
      setFailure("Hasil penyimpanan belum diterima. Coba simpan ulang untuk melihat hasilnya.");
    } finally {
      submitting.current = false;
      setBusy(null);
    }
  }

  function updateItem(id: string, patch: Partial<ItemInput>) {
    clearMessages();
    setItems((current) => current.map((row) => row.id === id ? { ...row, ...patch } : row));
  }

  const disabled = busy !== null || pendingSave !== null;
  const panelStyle = "grid min-w-0 gap-asah-16 rounded-2xl border border-asah-line bg-asah-white p-asah-16 min-[810px]:p-asah-24";
  const actionsStyle = "flex flex-wrap items-center justify-between gap-asah-8 border-t border-asah-line pt-asah-12";
  const fieldProblem = problem?.errors?.length && problem.code !== "VALIDATION_ERROR" ? undefined : problem?.detail;
  if (sale) return (
    <>
      <SaleHeading saving={false} source={source} />
      <WizardSteps label="Langkah penjualan" steps={steps} current={steps.length} />
      <section aria-labelledby="sale-step-title" className={panelStyle}><SaleConfirmation sale={sale} /></section>
    </>
  );

  if (busy === "products" && step !== 1) return (
    <>
      <SaleHeading saving={false} source={source} />
      <WizardSteps label="Langkah penjualan" steps={steps} current={1} />
      <CenteredLoading title="Memuat daftar produk" className="min-h-[max(14rem,calc(100dvh-20rem))]" />
    </>
  );

  return (
    <>
      <SaleHeading saving={busy === "save" || pendingSave !== null} source={source} />
      <WizardSteps label="Langkah penjualan" steps={steps} current={step} />
      <section aria-labelledby="sale-step-title" className={panelStyle}>
        <header className="grid gap-asah-5">
          <h2 id="sale-step-title" ref={heading} tabIndex={-1} className="text-2xl font-bold">{titles[step]}</h2>
          <p className="text-[13px] text-asah-text-secondary">{descriptions[step]}</p>
        </header>
        {notice && <SaleNotice tone="warning">{notice}</SaleNotice>}
        {(failure || fieldProblem) && <SaleNotice tone="error">{failure || fieldProblem}</SaleNotice>}
        {step === 0 && (
          <form onSubmit={goToItems} className="grid gap-asah-16">
            <SaleBuyerFields buyers={buyers} value={fields} today={today} disabled={disabled} error={problem ?? undefined}
              onChange={(patch) => { clearMessages(); setFields((current) => ({ ...current, ...patch })); }} />
            <div className={actionsStyle}>
              <Link href={source.href} className={buttonClassName({ variant: "secondary" })}><ArrowLeft size={16} aria-hidden="true" /> Kembali</Link>
              <Button type="submit" disabled={disabled}>Lanjut <ArrowRight size={16} aria-hidden="true" /></Button>
            </div>
          </form>
        )}
        {step === 1 && (
          <>
            <p className="text-sm font-semibold">{buyerName} · {items.length} produk</p>
            {!items.length && <FeedbackState state="empty" variant="embedded" title="Belum ada item" description="Pilih produk untuk dicatat pada penjualan ini." />}
            <div className="grid items-start gap-asah-12 min-[810px]:grid-cols-2">
              {items.map((row, index) => {
                const product = products.find(({ id }) => id === row.id);
                const remove = () => { clearMessages(); setItems((current) => current.filter(({ id }) => id !== row.id)); };
                return product ? <SaleItemFields key={row.id} row={row} product={product} index={index} problem={problem}
                  disabled={disabled} onChange={(patch) => updateItem(row.id, patch)} onRemove={remove} /> : (
                  <div key={row.id} className="grid justify-items-start gap-asah-8">
                    <SaleNotice tone="error">Produk ini sudah tidak aktif. Hapus dan pilih produk lain.</SaleNotice>
                    <Button size="sm" variant="secondary" disabled={disabled} onClick={remove}>Hapus produk</Button>
                  </div>
                );
              })}
            </div>
            <ProductPicker label={items.length ? "Pilih produk lain" : "Pilih produk"} required={false} value="" disabled={disabled}
              options={products.filter(({ id }) => !items.some((row) => row.id === id))
                .map(({ id, name, sku }) => ({ value: id, label: `${name} · ${sku}` }))}
              onChange={(event) => {
                const id = event.target.value;
                if (!id) return;
                clearMessages();
                setItems((current) => [...current, newItem(id)]);
              }} />
            <div className={actionsStyle}>
              <Button variant="secondary" disabled={disabled} onClick={() => { clearMessages(); setStep(0); }}>
                <ArrowLeft size={16} aria-hidden="true" /> Kembali
              </Button>
              <Button disabled={disabled || !makeDraft(buyer, fields.date, items, products, emptyDiscount)} onClick={openReview}>
                {busy ? "Memeriksa…" : "Lanjut"} <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </div>
          </>
        )}
        {step === 2 && base && (
          <>
            <SaleReview current={approved?.preview ?? null} base={base} discount={discount} problem={problem}
              discountError={problem?.errors?.find(({ path }) => path === "/discount" || path.startsWith("/discount/"))?.message
                ?? transactionDiscountError(discount)}
              disabled={disabled} onEdit={editItems} onDiscount={changeDiscount} />
            {refreshing && <p role="status" className="text-sm text-asah-text-secondary">Memperbarui pratinjau…</p>}
            {problem && !fieldProblem && !problem.errors?.some(({ path }) => path === "/discount" || path.endsWith("/quantity")) && (
              <SaleNotice tone="error">{problem.detail}</SaleNotice>
            )}
            <div className={actionsStyle}>
              <Button variant="secondary" disabled={disabled} onClick={editItems}><ArrowLeft size={16} aria-hidden="true" /> Kembali</Button>
              {failure && !pendingSave && <Button variant="secondary" disabled={disabled || refreshing} onClick={() => changeDiscount(discount)}>Periksa ulang</Button>}
              <Button disabled={busy !== null || refreshing || (!approved && !pendingSave)} onClick={save}>
                <Check size={16} aria-hidden="true" /> {busy === "save" ? "Menyimpan…" : pendingSave ? "Coba simpan ulang" : "Simpan penjualan"}
              </Button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
