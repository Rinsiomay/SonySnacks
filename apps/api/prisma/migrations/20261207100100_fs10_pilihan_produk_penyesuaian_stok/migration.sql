-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "adjustment_reason" "adjustment_reason";

-- CreateTable
CREATE TABLE "product_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_units" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(10) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_units_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_categories_name_key" ON "product_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "product_units_name_key" ON "product_units"("name");

-- =====================================================================
-- Aturan FS-10 (PRD FR-19, docs/erd.md, docs/kontrak-api.md §3/§10) yang tidak bisa ditulis di schema.prisma.
-- Ditulis manual. Jangan dihapus saat membuat migrasi baru.
-- =====================================================================
-- Satuan dan kategori kini daftar tersimpan yang divalidasi API (tanpa FK),
-- jadi CHECK satuan tetap dari migrasi awal dilepas.
ALTER TABLE "products" DROP CONSTRAINT "products_unit_check";
ALTER TABLE "transaction_items" DROP CONSTRAINT "transaction_items_unit_check";
-- product_categories dan product_units: nama tidak kosong, unik ternormalisasi
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_name_not_blank_check" CHECK (btrim("name") <> '');
CREATE UNIQUE INDEX "product_categories_name_normalized_key" ON "product_categories" (lower(btrim("name")));
ALTER TABLE "product_units" ADD CONSTRAINT "product_units_name_not_blank_check" CHECK (btrim("name") <> '');
CREATE UNIQUE INDEX "product_units_name_normalized_key" ON "product_units" (lower(btrim("name")));
-- transactions: jenis penyesuaian_stok (nomor PS-###, alasan wajib hanya untuk jenis ini)
ALTER TABLE "transactions"
  DROP CONSTRAINT "transactions_number_check",
  DROP CONSTRAINT "transactions_type_fields_check",
  ADD CONSTRAINT "transactions_number_check" CHECK (
    ("type" = 'penjualan' AND "number" ~ '^TRX-[0-9]{3,}$')
    OR ("type" = 'barang_masuk' AND "number" ~ '^BM-[0-9]{3,}$')
    OR ("type" = 'penyesuaian_stok' AND "number" ~ '^PS-[0-9]{3,}$')
  ),
  ADD CONSTRAINT "transactions_type_fields_check" CHECK (
    (
      "type" = 'barang_masuk'
      AND "adjustment_reason" IS NULL
      AND "stock_in_source" IS NOT NULL
      AND "partner_id" IS NULL AND "partner_name" IS NULL AND "buyer_name" IS NULL
      AND "discount_type" IS NULL AND "discount_value" IS NULL AND "discount_amount" = 0
    )
    OR (
      "type" = 'penjualan'
      AND "adjustment_reason" IS NULL
      AND "stock_in_source" IS NULL
      AND (
        ("partner_id" IS NOT NULL AND "partner_name" IS NOT NULL AND "buyer_name" IS NULL)
        OR ("partner_id" IS NULL AND "partner_name" IS NULL)
      )
    )
    OR (
      "type" = 'penyesuaian_stok'
      AND "adjustment_reason" IS NOT NULL
      AND "stock_in_source" IS NULL
      AND "partner_id" IS NULL AND "partner_name" IS NULL AND "buyer_name" IS NULL
      AND "discount_type" IS NULL AND "discount_value" IS NULL AND "discount_amount" = 0
    )
  );
-- Isi awal: satuan pak/toples/bal, ditambah satuan dan kategori yang sudah dipakai
-- produk saat migrasi berjalan, supaya semua produk lama tetap valid.
INSERT INTO "product_units" ("name") VALUES ('pak'), ('toples'), ('bal') ON CONFLICT DO NOTHING;
INSERT INTO "product_units" ("name")
  SELECT DISTINCT ON (lower(btrim("unit"))) btrim("unit") FROM "products"
  WHERE btrim("unit") <> ''
  ORDER BY lower(btrim("unit")), btrim("unit")
  ON CONFLICT DO NOTHING;
INSERT INTO "product_categories" ("name")
  SELECT DISTINCT ON (lower(btrim("category"))) btrim("category") FROM "products"
  WHERE btrim("category") <> ''
  ORDER BY lower(btrim("category")), btrim("category")
  ON CONFLICT DO NOTHING;
