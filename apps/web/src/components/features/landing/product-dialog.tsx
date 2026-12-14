"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";

import styles from "./landing.module.css";

export function ProductDialog({ children }: { children: ReactNode }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.detail}
      aria-labelledby="detail-produk-judul"
      onClose={() => router.back()}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className={styles.detailInner}>
        <button type="button" className={styles.backButton} onClick={() => dialogRef.current?.close()}>
          <ArrowLeft size={18} aria-hidden="true" /> Kembali ke katalog
        </button>
        {children}
      </div>
    </dialog>
  );
}
