"use client";

import { ArrowLeft, ArrowRight, Check, CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";

import { Button, buttonClassName } from "@/components/shared/button";
import { SelectField, TextAreaField, TextField } from "@/components/shared/field";
import { WizardSteps } from "@/components/shared/wizard-steps";
import type { Product, StockAdjustmentDetail, StockAdjustmentInput, StockAdjustmentReason } from "@/lib/products";

import { submitStockAdjustment } from "./stock-adjustment-action";

const steps = ["Isi", "Periksa", "Berhasil"];
const reasons: Record<StockAdjustmentReason, string> = {
  selisih_hitung_fisik: "Selisih hitung fisik",
  pecah_kemasan: "Pecah kemasan",
  rusak: "Rusak",
  kedaluwarsa: "Kedaluwarsa",
};

const quantityFormat = new Intl.NumberFormat("id-ID");
const deltaFormat = new Intl.NumberFormat("id-ID", { signDisplay: "exceptZero" });
const flatField = "border-0! bg-transparent p-0!";
const actionRow = "grid grid-cols-2 items-start gap-asah-8 min-[810px]:flex min-[810px]:justify-between";
const unchanged = "Hasil hitung sama dengan stok tercatat.";

type Screen = { step: "input" }
  | { step: "review"; input: StockAdjustmentInput; key: string }
  | { step: "saved"; detail: StockAdjustmentDetail };

function stockText(stock: number, unit: string) {
  return `${quantityFormat.format(stock)} ${unit}`;
}

function deltaText(before: number, after: number, unit: string) {
  return `${deltaFormat.format(after - before).replace("-", "−")} ${unit}`;
}

function StockMetrics({ items }: { items: { label: string; value: string; emphasis?: boolean }[] }) {
  return (
    <dl className={`grid gap-asah-12 rounded-lg bg-asah-surface p-asah-14 ${items.length > 1 ? "grid-cols-2 min-[810px]:flex" : ""}`}>
      {items.map(({ label, value, emphasis }) => (
        <div key={label} className="min-w-0 flex-1">
          <dt className="text-[13px] text-asah-text-secondary">{label}</dt>
          <dd className={`text-[17px] font-bold wrap-anywhere ${emphasis ? "text-asah-action-strong" : ""}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StockAdjustmentWizard({
  product: { id, name, sku, stock, unit },
  backHref,
}: {
  product: Pick<Product, "id" | "name" | "sku" | "stock" | "unit">;
  backHref: string;
}) {
  const [screen, setScreen] = useState<Screen>({ step: "input" });
  const [currentStock, setCurrentStock] = useState(stock);
  const [count, setCount] = useState("");
  const [reason, setReason] = useState<StockAdjustmentReason | "">("");
  const [note, setNote] = useState("");
  const [countTouched, setCountTouched] = useState(false);
  const [reasonTouched, setReasonTouched] = useState(false);
  const [changed, setChanged] = useState<{ before: number; counted: number }>();
  const [saveError, setSaveError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const countField = useRef<HTMLInputElement>(null);
  const reasonField = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (screen.step !== "input") heading.current?.focus();
    else if (changed) countField.current?.focus();
  }, [screen.step, changed]);

  const counted = Number(count.trim());
  const countError = !/^[0-9]+$/.test(count.trim()) || !Number.isInteger(counted) || counted > 2147483647
    ? "Masukkan bilangan bulat minimal 0."
    : counted === currentStock ? unchanged : undefined;

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCountTouched(true);
    setReasonTouched(true);
    if (countError) {
      countField.current?.focus();
      return;
    }
    if (!reason) {
      reasonField.current?.focus();
      return;
    }
    setSaveError(undefined);
    setScreen({
      step: "review",
      input: { counted_stock: counted, reason, expected_stock_before: currentStock, note: note.trim() || undefined },
      key: crypto.randomUUID(),
    });
  }

  function save(reviewed: Extract<Screen, { step: "review" }>) {
    setSaveError(undefined);
    startTransition(async () => {
      try {
        const result = await submitStockAdjustment(id, reviewed.input, reviewed.key);
        if (!("code" in result)) {
          setScreen({ step: "saved", detail: result });
        } else if (result.code === "PREVIEW_CHANGED") {
          setCurrentStock(result.stock);
          setChanged({ before: reviewed.input.expected_stock_before, counted: reviewed.input.counted_stock });
          setCount("");
          setCountTouched(false);
          setScreen({ step: "input" });
        } else {
          setSaveError(result.code === "NOT_FOUND"
            ? "Produk sudah tidak tersedia."
            : "Penyesuaian belum tersimpan. Kembali dan periksa isian sebelum mencoba lagi.");
        }
      } catch {
        setSaveError("Konfirmasi simpan belum diterima. Coba simpan lagi dengan isian yang sama.");
      }
    });
  }

  return (
    <>
      {screen.step !== "saved" && (
        <Link href={backHref} className={buttonClassName({ variant: "ghost", size: "sm", className: "justify-self-start px-0! text-asah-action-strong!" })}>
          <ArrowLeft aria-hidden="true" size={16} /> Detail Produk
        </Link>
      )}
      <div className="grid gap-asah-5">
        <h1 className="text-[28px] leading-tight font-bold tracking-tight min-[810px]:text-[34px]">Penyesuaian Stok</h1>
        <p className="text-sm wrap-anywhere text-asah-text-secondary">{name} · SKU {sku}</p>
      </div>
      <WizardSteps label="Langkah penyesuaian stok" steps={steps} current={screen.step === "input" ? 0 : screen.step === "review" ? 1 : 3} />
      <section aria-labelledby="adjustment-step-heading" className="grid min-w-0 gap-asah-16 rounded-2xl border border-asah-line bg-asah-white p-asah-16 min-[810px]:p-asah-24">
        {screen.step === "input" && (
          <form noValidate onSubmit={review} className="grid gap-asah-16">
            <div className="grid gap-asah-4">
              <h2 id="adjustment-step-heading" className="text-xl font-bold tracking-tight">{changed ? "Periksa ulang hasil hitung" : "Isi hasil hitung"}</h2>
              {!changed && <p className="text-[13px] text-asah-text-secondary">Masukkan jumlah yang kamu hitung untuk produk ini.</p>}
            </div>
            {changed && (
              <div role="alert" className="flex items-start gap-asah-10 rounded-lg bg-asah-warning-bg p-asah-12 text-asah-warning">
                <TriangleAlert aria-hidden="true" size={18} className="shrink-0" />
                <div className="grid gap-asah-4">
                  <p className="text-sm font-bold">Stok tercatat berubah menjadi {stockText(currentStock, unit)}.</p>
                  <p className="text-[13px]">Saat diperiksa, stok tercatat {stockText(changed.before, unit)}. Penyesuaian belum disimpan. Hitung ulang stok fisik sebelum melanjutkan.</p>
                </div>
              </div>
            )}
            <StockMetrics items={[{ label: "Stok tercatat", value: stockText(currentStock, unit) }]} />
            <div className="grid items-start gap-asah-12 min-[810px]:grid-cols-2">
              <TextField
                ref={countField}
                label="Hasil hitung fisik"
                name="counted_stock"
                inputMode="numeric"
                autoComplete="off"
                required
                value={count}
                placeholder="Contoh: 33"
                trailing={unit}
                hint={changed ? `Hasil hitung sebelumnya ${stockText(changed.counted, unit)}.` : "Masukkan bilangan bulat, mulai dari 0."}
                error={countTouched ? countError : undefined}
                fieldClassName={flatField}
                onBlur={() => { if (count) setCountTouched(true); }}
                onChange={event => setCount(event.currentTarget.value)}
              />
              <SelectField
                ref={reasonField}
                label="Alasan"
                name="reason"
                required
                value={reason}
                error={reasonTouched && !reason ? "Pilih alasan penyesuaian." : undefined}
                hint={reason === "pecah_kemasan" ? "Sesuaikan stok masing-masing produk." : undefined}
                fieldClassName={flatField}
                onBlur={() => { if (count) setReasonTouched(true); }}
                onChange={event => setReason(event.currentTarget.value as StockAdjustmentReason | "")}
              >
                <option value="">Pilih alasan</option>
                {Object.entries(reasons).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </SelectField>
            </div>
            <TextAreaField
              label="Catatan (opsional)"
              name="note"
              value={note}
              placeholder="Tambahkan catatan jika perlu"
              fieldClassName={`${flatField} [&>div]:min-h-[68px]`}
              className="min-h-[68px]!"
              onChange={event => setNote(event.currentTarget.value)}
            />
            <div className={actionRow}>
              <Link href={backHref} className={buttonClassName({ variant: "secondary", size: "sm" })}>Batal</Link>
              <Button type="submit" size="sm" disabled={!count.trim() || (countTouched && !!countError) || (reasonTouched && !reason)}>
                <ArrowRight aria-hidden="true" size={15} /> {changed ? "Periksa ulang" : "Periksa"}
              </Button>
            </div>
          </form>
        )}
        {screen.step === "review" && (
          <>
            <div className="grid gap-asah-4">
              <h2 id="adjustment-step-heading" ref={heading} tabIndex={-1} className="text-xl font-bold tracking-tight">Periksa penyesuaian</h2>
              <p className="text-[13px] text-asah-text-secondary">Pastikan hasil hitung dan selisih sudah sesuai sebelum menyimpan.</p>
            </div>
            <StockMetrics items={[
              { label: "Stok tercatat", value: stockText(screen.input.expected_stock_before, unit) },
              { label: "Hasil hitung", value: stockText(screen.input.counted_stock, unit) },
              { label: "Selisih", value: deltaText(screen.input.expected_stock_before, screen.input.counted_stock, unit), emphasis: true },
              { label: "Stok sesudah", value: stockText(screen.input.counted_stock, unit) },
            ]} />
            <dl className="grid gap-asah-12 text-[13px] min-[810px]:grid-cols-2">
              <div>
                <dt className="text-asah-text-secondary">Alasan</dt>
                <dd className="font-semibold">{reasons[screen.input.reason]}</dd>
              </div>
              {screen.input.note && (
                <div>
                  <dt className="text-asah-text-secondary">Catatan</dt>
                  <dd className="font-semibold wrap-anywhere">{screen.input.note}</dd>
                </div>
              )}
            </dl>
            {saveError && <p role="alert" className="rounded-lg bg-asah-error-bg p-asah-12 text-sm text-asah-error">{saveError}</p>}
            <div className={`${actionRow} grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]`}>
              <Button variant="secondary" size="sm" disabled={pending} onClick={() => setScreen({ step: "input" })}>
                <ArrowLeft aria-hidden="true" size={15} /> Kembali
              </Button>
              <Button size="sm" disabled={pending} onClick={() => save(screen)}>
                <Check aria-hidden="true" size={15} /> {pending ? "Menyimpan…" : "Simpan penyesuaian"}
              </Button>
            </div>
          </>
        )}
        {screen.step === "saved" && (
          <>
            <div className="flex items-start gap-asah-10 rounded-lg bg-asah-success-bg p-asah-12 text-asah-success">
              <CircleCheck aria-hidden="true" size={18} className="shrink-0" />
              <div className="grid gap-asah-4">
                <h2 id="adjustment-step-heading" ref={heading} tabIndex={-1} className="text-sm font-bold">Penyesuaian stok berhasil disimpan.</h2>
                <p className="text-[13px]">Transaksi {screen.detail.number} tercatat di riwayat produk.</p>
              </div>
            </div>
            <StockMetrics items={[
              { label: "Stok sebelum", value: stockText(screen.detail.items[0].stock_change.before, unit) },
              { label: "Selisih", value: deltaText(screen.detail.items[0].stock_change.before, screen.detail.items[0].stock_change.after, unit) },
              { label: "Stok sekarang", value: stockText(screen.detail.items[0].stock_change.after, unit), emphasis: true },
            ]} />
            <Link href={backHref} className={buttonClassName({ className: "min-[810px]:justify-self-end" })}>
              <ArrowLeft aria-hidden="true" size={16} /> Kembali ke Detail Produk
            </Link>
          </>
        )}
      </section>
    </>
  );
}
