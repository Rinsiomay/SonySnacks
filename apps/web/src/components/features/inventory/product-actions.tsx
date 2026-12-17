"use client";

import { Archive, ArchiveRestore, CircleAlert, PackagePlus, Pencil, Receipt, SlidersHorizontal, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button, buttonClassName } from "@/components/shared/button";

import { saveProductArchived } from "./product-archive-action";

const row = "grid grid-cols-2 gap-asah-8 min-[810px]:flex min-[810px]:flex-wrap";
const context = "text-xs leading-[1.45] wrap-break-word text-asah-text-secondary";

function secondary(className = "") {
  return buttonClassName({ variant: "secondary", className: `border-asah-line! ${className}` });
}

function useProductArchive(id: string, archived: boolean, nextHref: string) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function submit() {
    setPending(true);
    setError(undefined);
    const failed = await saveProductArchived(id, archived);
    if (failed) {
      setError(failed);
      setPending(false);
      return;
    }
    router.replace(nextHref);
  }

  return { pending, error, submit, clearError: () => setError(undefined) };
}

function ActionError({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-asah-8 rounded-lg bg-asah-error-bg p-asah-12 text-[13px] text-asah-error">
      <CircleAlert aria-hidden="true" size={18} className="shrink-0" /> {message}
    </p>
  );
}

export function ActiveProductActions({ product, remainingStock, receiptHref, saleHref, editHref, adjustHref, archivedListHref }: {
  product: { id: string; name: string };
  remainingStock?: string;
  receiptHref: string;
  saleHref: string;
  editHref: string;
  adjustHref: string;
  archivedListHref: string;
}) {
  const { pending, error, submit, clearError } = useProductArchive(product.id, true, archivedListHref);
  const [confirming, setConfirming] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) cancel.current?.focus();
  }, [confirming]);

  function close() {
    setConfirming(false);
    clearError();
    opener.current?.focus();
  }

  return (
    <div className="grid gap-asah-12">
      <div className="grid gap-asah-8">
        <div inert={pending} className={`${row} ${pending ? "opacity-50" : ""}`}>
          <Link href={receiptHref} className={buttonClassName({ className: "col-span-2" })}>
            <PackagePlus aria-hidden="true" size={18} /> Barang masuk
          </Link>
          <Link href={saleHref} className={secondary()}>
            <Receipt aria-hidden="true" size={18} /> Catat penjualan
          </Link>
          <Link href={editHref} className={secondary()}>
            <Pencil aria-hidden="true" size={16} /> Edit produk
          </Link>
          <Link href={adjustHref} className={secondary("col-span-2")}>
            <SlidersHorizontal aria-hidden="true" size={16} /> Sesuaikan stok
          </Link>
          <Button ref={opener} variant="secondary" className="col-span-2 border-asah-line!" aria-expanded={confirming}
            onClick={() => confirming ? close() : setConfirming(true)}>
            <Archive aria-hidden="true" size={18} /> Arsipkan produk
          </Button>
        </div>
        {!confirming && <p className={context}>{product.name} otomatis terpilih saat mencatat barang masuk atau penjualan.</p>}
      </div>
      {confirming && (
        <section aria-labelledby="archive-product-title" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-16">
          <div className="flex items-start gap-asah-10 rounded-lg bg-asah-warning-bg p-asah-12 text-[13px] leading-[1.45] text-asah-warning">
            <TriangleAlert aria-hidden="true" className="shrink-0" size={18} />
            <div className="grid min-w-0 gap-asah-8 wrap-anywhere">
              <h2 id="archive-product-title" className="text-sm font-bold">Arsipkan {product.name}?</h2>
              <p>{product.name} akan hilang dari katalog publik, daftar produk aktif, bot, serta pilihan penjualan dan barang masuk baru.</p>
              {remainingStock && <p>Sisa stok {remainingStock} ikut tersembunyi, tetapi tidak dihapus atau diubah.</p>}
              <p>Riwayat transaksi dan mutasi tetap tersimpan. Produk bisa diaktifkan kembali kapan saja.</p>
            </div>
          </div>
          {error && <ActionError message={error} />}
          <div className="grid grid-cols-2 gap-asah-8 min-[810px]:flex min-[810px]:justify-end">
            <Button ref={cancel} variant="secondary" size="sm" className="border-asah-line!" disabled={pending} onClick={close}>Batal</Button>
            <Button size="sm" disabled={pending} onClick={submit}>{pending ? "Mengarsipkan…" : "Arsipkan produk"}</Button>
          </div>
        </section>
      )}
    </div>
  );
}

export function ArchivedProductActions({ productId, editHref, activeHref }: { productId: string; editHref: string; activeHref: string }) {
  const { pending, error, submit } = useProductArchive(productId, false, activeHref);

  return (
    <div className="grid gap-asah-8">
      <div className="grid gap-asah-8 min-[810px]:flex min-[810px]:flex-wrap">
        <Button disabled={pending} onClick={submit}>
          <ArchiveRestore aria-hidden="true" size={18} /> {pending ? "Mengaktifkan…" : "Aktifkan kembali"}
        </Button>
        <Link href={editHref} inert={pending} className={secondary(pending ? "opacity-50" : "")}>
          <Pencil aria-hidden="true" size={16} /> Edit produk
        </Link>
      </div>
      {error && <ActionError message={error} />}
      <p className={context}>Produk ini diarsipkan, jadi barang masuk, penjualan, dan penyesuaian stok tidak tersedia. Stok dan riwayatnya tetap tersimpan.</p>
    </div>
  );
}
