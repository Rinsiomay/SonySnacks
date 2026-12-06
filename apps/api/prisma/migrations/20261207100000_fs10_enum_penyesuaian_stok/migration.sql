-- FS-10 bagian 1: nilai enum baru.
-- Dipisah dari migrasi berikutnya karena PostgreSQL menolak memakai nilai enum
-- yang baru ditambahkan di transaksi yang sama (SQLSTATE 55P04).

-- CreateEnum
CREATE TYPE "adjustment_reason" AS ENUM ('selisih_hitung_fisik', 'pecah_kemasan', 'rusak', 'kedaluwarsa');

-- AlterEnum
ALTER TYPE "transaction_type" ADD VALUE 'penyesuaian_stok';
