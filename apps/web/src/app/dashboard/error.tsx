"use client";

import { FeedbackState } from "@/components/shared/feedback-state";

// Penangkap galat untuk semua halaman dashboard yang belum punya error.tsx sendiri (Dashboard, Riwayat, Rekap,
// Catat Penjualan, Koreksi Transaksi). Tanpa ini, backend yang mati atau lambat membuat halaman jatuh ke
// layar galat bawaan Next. Pola dan komponen sama dengan produk/mitra/analitik.
export default function DashboardError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto max-w-[944px] p-asah-20">
      <FeedbackState state="error" title="Data belum bisa dimuat" action={{ label: "Coba lagi", onClick: retry }} />
    </main>
  );
}
