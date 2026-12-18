"use client";

import { ArrowLeft, ArrowRight, Check, CircleCheck, Info } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";

import { Button, buttonClassName } from "@/components/shared/button";
import { TextField } from "@/components/shared/field";
import { WizardSteps } from "@/components/shared/wizard-steps";
import { isReceiptQuantity } from "@/lib/stock-receipt-input";
import {
  commitTransactionCorrection, correctionDiscountFields, correctionItemId, previewTransactionCorrection,
  transactionDiscountKey, type CorrectableTransaction, type CorrectionDiscountField, type CorrectionDraft,
  type CorrectionError, type CorrectionPreview, type CorrectionResult,
} from "@/lib/transaction-corrections";

import { loadCorrectionStocks, loadCorrectionTransaction, refreshCorrectionViews } from "./transaction-correction-action";
import { CorrectionMetric, CorrectionReview, CorrectionTotals, quantityText, SnapshotPrices } from "./transaction-correction-review";
import { longDate, rupiah, transactionLabels } from "./transaction-display";

const steps = ["Ubah data", "Periksa dampak", "Selesai"];
const card = "grid min-w-0 gap-asah-14 rounded-2xl border border-asah-line bg-asah-white p-asah-16 min-[810px]:p-asah-24";
const footer = "flex flex-wrap items-center justify-between gap-asah-8 border-t border-asah-line pt-asah-12";
const field = "border-0 bg-transparent p-0!";
const secondary = "border-asah-line!";

type Values = Record<string, string>;
type DiscountFields = Record<string, CorrectionDiscountField>;
type Review = { draft: CorrectionDraft; preview: CorrectionPreview; key?: string };
type Notice = { title: string; body: string; tone: "error" | "warning" | "info" };
const notices = {
  NO_CHANGES: { title: "Belum ada perubahan", body: "Ubah jumlah minimal satu item sebelum memeriksa dampak.", tone: "warning" },
  PREVIEW_CHANGED: { title: "Periksa dampak terbaru", body: "Stok atau nilai transaksi berubah. Periksa ulang sebelum menyimpan.", tone: "warning" },
  PREVIEW_EXPIRED: { title: "Periksa dampak terbaru", body: "Pratinjau ini sudah tidak berlaku. Periksa ulang stok dan nilai sebelum menyimpan.", tone: "warning" },
  VALIDATION_ERROR: { title: "Periksa jumlah baru", body: "Masukkan bilangan bulat lebih dari 0 untuk jumlah yang akan diubah.", tone: "error" },
  NOT_FOUND: { title: "Transaksi tidak tersedia", body: "Buka kembali transaksi dari Riwayat.", tone: "error" },
  DISCOUNT_EXCEEDS_BASE: { title: "Sesuaikan potongan nominal", body: "Periksa potongan yang ditandai dan masukkan nominal baru.", tone: "warning" },
  DISCOUNT_NOT_ALLOWED: { title: "Periksa potongan nominal", body: "Dasar potongan sudah berubah. Penyesuaian lama dilepas. Periksa kembali perubahan.", tone: "warning" },
  STOCK_INSUFFICIENT: { title: "Stok tidak cukup", body: "Ubah jumlah, lalu periksa lagi.", tone: "error" },
  IDEMPOTENCY_KEY_REUSED: { title: "Periksa dampak terbaru", body: "Permintaan simpan sudah dipakai untuk perubahan lain. Periksa ulang sebelum menyimpan.", tone: "warning" },
  IDEMPOTENCY_IN_PROGRESS: { title: "Koreksi sedang diproses", body: "Tekan Simpan koreksi untuk memeriksa hasil permintaan yang sama.", tone: "info" },
  REVISION_CONFLICT: { title: "Transaksi sudah diperbarui", body: "Bandingkan draf dengan jumlah terbaru, lalu periksa dampaknya lagi.", tone: "warning" },
} satisfies Record<string, Notice>;

function initialQuantities(transaction: CorrectableTransaction): Values {
  return Object.fromEntries(transaction.items.map(item => [item.id, String(item.quantity)]));
}

function validQuantity(value: string) {
  return /^\d+$/.test(value) && isReceiptQuantity(Number(value));
}

function nominal(value: string) {
  const digits = value.trim().replaceAll(".", "");
  return /^\d{1,19}$/.test(digits) && /^(\d+|\d{1,3}(\.\d{3})+)$/.test(value.trim()) ? digits : undefined;
}

function without<T>(values: Record<string, T>, ...keys: string[]) {
  return Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)));
}

function DiscountField({ label, details, value, onChange }: {
  label: string; details: DiscountFields[string]; value: string; onChange: (value: string) => void;
}) {
  const hint = useId();
  const digits = nominal(value);
  const error = !digits ? "Masukkan nominal rupiah berupa bilangan bulat mulai dari 0."
    : details.max !== undefined && BigInt(digits) > BigInt(details.max) ? `Potongan melebihi ${rupiah(details.max)}.` : undefined;
  return <div className="grid gap-asah-4">
    <TextField label={`Potongan Rp baru · ${label}`} inputMode="numeric" autoComplete="off" leading="Rp" required
      value={value} onChange={event => onChange(event.target.value)} error={error} aria-describedby={hint} fieldClassName={field} />
    <p id={hint} className="text-xs text-asah-text-secondary">
      Potongan lama {rupiah(details.original)} · {details.max === undefined ? details.message : `Maksimal ${rupiah(details.max)}`}
    </p>
  </div>;
}

export function TransactionCorrectionWizard({ initialTransaction, backHref }: {
  initialTransaction: CorrectableTransaction; backHref: string;
}) {
  const [transaction, setTransaction] = useState(initialTransaction);
  const [quantities, setQuantities] = useState(() => initialQuantities(initialTransaction));
  const [fields, setFields] = useState<DiscountFields>({});
  const [discounts, setDiscounts] = useState<Values>({});
  const [touched, setTouched] = useState(false);
  const [quantityErrors, setQuantityErrors] = useState<Values>({});
  const [review, setReview] = useState<Review>();
  const [saved, setSaved] = useState<CorrectionResult>();
  const [notice, setNotice] = useState<Notice>();
  const [recovery, setRecovery] = useState<"recheck" | "edit">();
  const [currentStocks, setCurrentStocks] = useState<Record<string, number>>();
  const [pending, setPending] = useState(false);
  const [awaitingSave, setAwaitingSave] = useState(false);
  const busy = useRef(false);
  const region = useRef<HTMLElement>(null);
  const sale = transaction.type === "penjualan";

  function focus(selector: string) {
    requestAnimationFrame(() => region.current?.querySelector<HTMLElement>(selector)?.focus());
  }

  function show(message: Notice) {
    setNotice(message);
    focus("[role=alert]");
  }

  function changeQuantity(id: string, value: string) {
    setQuantities(values => ({ ...values, [id]: value }));
    setFields(current => without(current, id, transactionDiscountKey));
    setDiscounts(current => without(current, id, transactionDiscountKey));
    setQuantityErrors(current => without(current, id));
    setNotice(undefined);
  }

  function changeItemDiscount(id: string, value: string) {
    setFields(current => without(current, transactionDiscountKey));
    setDiscounts(current => ({ ...without(current, transactionDiscountKey), [id]: value }));
  }

  async function handleError(error: CorrectionError, draft: CorrectionDraft) {
    const latest = error.code === "REVISION_CONFLICT" ? await loadCorrectionTransaction(transaction.id).catch(() => null) : null;
    if (latest) {
      setQuantities(Object.fromEntries(latest.items.map(item => {
        const old = transaction.items.find(previous => previous.id === item.id);
        const attempted = draft.items.find(entry => entry.item_id === item.id);
        return [item.id, attempted && old && attempted.quantity !== old.quantity ? quantities[item.id] : String(item.quantity)];
      })));
      setTransaction(latest);
      setReview(undefined);
      setFields({});
      setDiscounts({});
      setQuantityErrors({});
      const items = latest.items.map(item => `${quantityText(item.quantity, item.unit)} ${item.name}`).join(", ");
      show({ title: "Transaksi sudah diperbarui", body: `Revisi ${latest.revision} memuat ${items}. Bandingkan jumlah lalu periksa lagi.`, tone: "warning" });
      return;
    }

    if (error.code === "DISCOUNT_EXCEEDS_BASE" && transaction.type === "penjualan") {
      const additions = correctionDiscountFields(transaction, draft, error);
      const initial = Object.fromEntries(Object.entries(additions).map(([key, entry]) => [key, entry.original]));
      setFields(current => ({ ...current, ...additions }));
      setDiscounts(current => ({ ...initial, ...current }));
    }
    if (error.code === "DISCOUNT_NOT_ALLOWED") {
      setFields({});
      setDiscounts({});
    }
    setQuantityErrors(Object.fromEntries((error.errors ?? []).flatMap(({ path, message }) => {
      const id = /^\/items\/\d+\/quantity$/.test(path) ? correctionItemId(path, draft) : undefined;
      return id ? [[id, message]] : [];
    })));
    const notice = Object.hasOwn(notices, error.code) ? notices[error.code as keyof typeof notices] : undefined;
    if (notice) {
      show(error.code === "STOCK_INSUFFICIENT" && error.detail ? { ...notice, body: `${error.detail} ${notice.body}` } : notice);
    } else {
      show({ title: "Koreksi belum dapat diproses", body: error.detail ?? "Periksa kembali perubahan Anda.", tone: "error" });
    }
  }

  function edit() {
    setReview(undefined);
    setRecovery(undefined);
    setCurrentStocks(undefined);
    setNotice(undefined);
    focus("h2");
  }

  async function prepareReview(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy.current) return;
    setTouched(true);
    const invalid = transaction.items.find(item => !validQuantity(quantities[item.id] ?? ""));
    if (invalid) {
      show({ ...notices.VALIDATION_ERROR, body: `Masukkan bilangan bulat lebih dari 0 untuk ${invalid.name}.` });
      return;
    }
    const nominalDiscounts: Record<string, { type: "rp"; value: string }> = {};
    for (const [key, { max }] of Object.entries(fields)) {
      const value = nominal(discounts[key] ?? "");
      if (!value || (max !== undefined && BigInt(value) > BigInt(max))) {
        show(notices.DISCOUNT_EXCEEDS_BASE);
        return;
      }
      nominalDiscounts[key] = { type: "rp", value };
    }
    const draft = review?.draft ?? {
      revision: transaction.revision,
      items: transaction.items.flatMap(item => {
        const quantity = Number(quantities[item.id]);
        const discount = nominalDiscounts[item.id];
        return quantity !== item.quantity || discount ? [{ item_id: item.id, quantity, discount }] : [];
      }),
      discount: nominalDiscounts[transactionDiscountKey],
    };
    if (!draft.items.length) {
      show(notices.NO_CHANGES);
      return;
    }
    busy.current = true;
    setPending(true);
    setQuantityErrors({});
    try {
      const result = await previewTransactionCorrection(transaction.id, draft);
      if ("code" in result) {
        if (review) setReview(undefined);
        setRecovery(undefined);
        setCurrentStocks(undefined);
        await handleError(result, draft);
      } else {
        setReview({ draft, preview: result });
        setRecovery(undefined);
        setCurrentStocks(undefined);
        setNotice(undefined);
        focus("h2");
      }
    } catch {
      show({ title: "Dampak belum dapat diperiksa", body: "Coba periksa lagi.", tone: "error" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function save() {
    if (!review || busy.current || recovery) return;
    const key = review.key ?? crypto.randomUUID();
    setReview({ ...review, key });
    busy.current = true;
    setPending(true);
    try {
      const result = await commitTransactionCorrection(transaction.id, { ...review.draft, preview_token: review.preview.preview_token }, key);
      setAwaitingSave("code" in result && result.code === "IDEMPOTENCY_IN_PROGRESS");
      if (!("code" in result)) {
        setSaved(result);
        setNotice(undefined);
        void refreshCorrectionViews().catch(() => undefined);
        focus("h2");
        return;
      }
      if (result.code === "PREVIEW_CHANGED" || result.code === "PREVIEW_EXPIRED" || result.code === "IDEMPOTENCY_KEY_REUSED") {
        setRecovery("recheck");
      } else if (result.code === "STOCK_INSUFFICIENT") {
        const stocks = await loadCorrectionStocks(transaction.items.map(item => item.product_id)).catch(() => undefined);
        if (stocks) {
          setRecovery("edit");
          setCurrentStocks(stocks);
        } else {
          setReview(undefined);
        }
      } else if (result.code !== "IDEMPOTENCY_IN_PROGRESS") {
        setReview(undefined);
      }
      await handleError(result, review.draft);
    } catch {
      setAwaitingSave(true);
      show({ title: "Simpanan belum dapat dikonfirmasi", body: "Tekan Simpan koreksi untuk mencoba lagi dengan perubahan yang sama.", tone: "error" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const banner = notice && <div role="alert" tabIndex={-1} className={`flex items-start gap-asah-8 rounded-lg p-asah-10 ${
    notice.tone === "error" ? "bg-asah-error-bg text-asah-error" : notice.tone === "warning" ? "bg-asah-warning-bg text-asah-warning" : "bg-asah-info-bg text-asah-info"
  }`}>
    <Info aria-hidden="true" size={16} className="shrink-0" />
    <div className="grid gap-asah-4 text-xs"><p className="text-sm font-bold">{notice.title}</p><p>{notice.body}</p></div>
  </div>;

  return <>
    <div className="grid gap-asah-5">
      <p className="text-asah-dashboard-kicker font-bold text-asah-action-strong uppercase">Workspace inventori</p>
      <h1 className="text-[28px] leading-tight font-bold tracking-tight min-[810px]:text-[34px]">Koreksi Transaksi</h1>
      <p className="text-[13px] wrap-anywhere text-asah-text-secondary">
        {transactionLabels[transaction.type]} · {transaction.number}{transaction.buyer && ` · ${transaction.buyer.name}`}
      </p>
    </div>
    <WizardSteps label="Langkah koreksi transaksi" steps={steps} current={saved ? steps.length : review ? 1 : 0} />
    <section ref={region} className={card} aria-labelledby="correction-step" aria-busy={pending}>
      {saved ? <>
        <div className="grid justify-items-start gap-asah-10 rounded-xl bg-asah-success-bg p-asah-14 text-asah-success">
          <CircleCheck aria-hidden="true" size={24} />
          <h2 id="correction-step" tabIndex={-1} className="text-xl font-bold">Koreksi berhasil disimpan</h2>
          <p className="text-sm wrap-anywhere">{saved.transaction.number} · {saved.transaction.items.map(item => `${item.name} ${quantityText(item.quantity, item.unit)}`).join(", ")}.</p>
          {!saved.transaction.totals && <p className="text-sm">Stok setelah koreksi {saved.changes.map(change => {
            const item = saved.transaction.items.find(entry => entry.id === change.item_id);
            return (saved.transaction.items.length > 1 ? `${item?.name} ` : "") + quantityText(change.stock_after, item?.unit ?? "");
          }).join(", ")}.</p>}
          <Link href={backHref} className={buttonClassName()}>Lihat transaksi <ArrowRight aria-hidden="true" size={16} /></Link>
        </div>
        {saved.transaction.totals && <CorrectionTotals label="Sesudah koreksi" totals={saved.transaction.totals} after />}
      </> : review ? <>
        <div className="space-y-asah-5">
          <h2 id="correction-step" tabIndex={-1} className="text-xl font-bold">Periksa dampak koreksi</h2>
          <p className="text-[13px] text-asah-text-secondary">Bandingkan data sebelum dan sesudah. Simpan hanya jika perubahan sudah benar.</p>
        </div>
        {banner}
        <CorrectionReview transaction={transaction} preview={review.preview} currentStocks={currentStocks} />
        <div className={footer}>
          <Button variant="secondary" className={secondary} onClick={edit} disabled={pending || awaitingSave}><ArrowLeft aria-hidden="true" size={16} /> Kembali</Button>
          {recovery === "recheck"
            ? <Button onClick={() => prepareReview()} disabled={pending}>{pending ? "Memeriksa…" : "Periksa ulang"}</Button>
            : <Button onClick={save} disabled={pending || recovery === "edit"}><Check aria-hidden="true" size={16} /> {pending ? "Menyimpan…" : "Simpan koreksi"}</Button>}
        </div>
      </> : <form noValidate onSubmit={prepareReview} className="grid min-w-0 gap-asah-14">
        <div className="space-y-asah-5">
          <h2 id="correction-step" tabIndex={-1} className="text-xl font-bold">Ubah jumlah transaksi</h2>
          <p className="text-[13px] text-asah-text-secondary">Data awal ditampilkan sebagai acuan. Harga yang tercatat tidak berubah.</p>
        </div>
        {banner}
        <dl className="grid grid-cols-2 gap-asah-8 rounded-lg bg-asah-surface p-asah-12 text-sm">
          <CorrectionMetric label="Tanggal">{longDate.format(new Date(transaction.transaction_date))}</CorrectionMetric>
          <CorrectionMetric label={sale ? transaction.buyer.type === "partner" ? "Mitra" : "Penerima" : "Produk"}>
            {transaction.buyer?.name ?? transaction.items.map(item => item.name).join(", ")}
          </CorrectionMetric>
        </dl>
        <div className="grid min-w-0 gap-asah-10 min-[810px]:grid-cols-2">
          {transaction.items.map(item => {
            const value = quantities[item.id] ?? "";
            const error = quantityErrors[item.id] ?? ((touched || value !== "") && !validQuantity(value) ? "Jumlah harus berupa bilangan bulat lebih dari 0." : undefined);
            return <fieldset key={item.id} disabled={pending} className="grid min-w-0 content-start gap-asah-8 rounded-xl border border-asah-line bg-asah-surface p-asah-12">
              <div className="space-y-asah-4">
                <p className="text-sm font-bold wrap-anywhere">{item.name} · {item.sku}</p>
                <p className="text-xs text-asah-text-secondary">Jumlah tercatat: {quantityText(item.quantity, item.unit)}</p>
              </div>
              <TextField label="Jumlah baru" aria-label={`Jumlah baru ${item.name}`} inputMode="numeric" autoComplete="off" required
                value={value} onChange={event => changeQuantity(item.id, event.target.value)} trailing={item.unit}
                hint={Number(value) === item.quantity && sale && item !== transaction.items[0] ? "Tidak diubah." : "Bilangan bulat lebih dari 0."}
                error={error} fieldClassName={field} />
              {"sale_price" in item && <SnapshotPrices item={item} />}
              {fields[item.id] && <DiscountField label={item.name} details={fields[item.id]} value={discounts[item.id] ?? ""}
                onChange={value => changeItemDiscount(item.id, value)} />}
            </fieldset>;
          })}
        </div>
        {fields[transactionDiscountKey] && <fieldset disabled={pending} className="min-w-0 rounded-xl border border-asah-line bg-asah-surface p-asah-12">
          <DiscountField label="Transaksi" details={fields[transactionDiscountKey]} value={discounts[transactionDiscountKey] ?? ""}
            onChange={value => setDiscounts(current => ({ ...current, [transactionDiscountKey]: value }))} />
        </fieldset>}
        <div className={footer}>
          <Link href={backHref} className={buttonClassName({ variant: "secondary", className: secondary })}>Batal</Link>
          <Button type="submit" disabled={pending}>{pending ? "Memeriksa…" : "Periksa perubahan"} <ArrowRight aria-hidden="true" size={16} /></Button>
        </div>
      </form>}
    </section>
  </>;
}
