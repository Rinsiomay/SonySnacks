# Aturan git dan Pull Request

## Branch

- Tidak ada push langsung ke `main`. Semua perubahan lewat Pull Request.
- Satu branch untuk satu kode tugas dari papan tugas di PRD §14.
- Nama branch: `divisi/kode-tugas-ringkasannya`, huruf kecil semua, kata dipisah strip.
  Contoh: `web/FS-01-katalog-produk`, `api/FS-04-webhook-whatsapp`, `ai/AI-02-intent-classifier`.
- Branch dihapus setelah PR-nya di-merge.

## Commit

Format: `jenis(bagian): KODE pesan singkat`

Contoh: `feat(web): FS-01 halaman katalog produk`

Jenis yang dipakai: `feat` (fitur), `fix` (perbaikan), `docs` (dokumen), `refactor` (merapikan kode tanpa mengubah perilaku), `test` (pengujian), `chore` (urusan teknis kecil).

## Pull Request

- Judul PR mengikuti format commit dan menyebut kode tugasnya.
- Isi template PR lengkap, termasuk cara ngetes yang bisa diulang reviewer dan checklist-nya.
- Satu PR hanya mengerjakan satu kode tugas.
- Kalau PR mengubah kontrak API atau ERD, dokumennya wajib diperbarui di PR yang sama dan perubahannya harus sudah disetujui ketua tim sebelum PR dibuka.
- PR direview ketat sebelum merge. Putusannya hanya dua: approve atau minta perbaikan, dengan alasan tertulis.
- Yang merge ke `main` hanya ketua tim, dan hanya setelah PR di-approve.
- Merge memakai squash, supaya riwayat `main` bersih dan bisa dilacak per tugas.
