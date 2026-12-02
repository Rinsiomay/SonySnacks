-- CreateEnum
CREATE TYPE "partner_type" AS ENUM ('toko', 'sales');

-- CreateEnum
CREATE TYPE "revenue_definition" AS ENUM ('setelah_diskon', 'kotor', 'belum_diketahui');

-- CreateEnum
CREATE TYPE "forecast_horizon" AS ENUM ('week', 'month');

-- CreateEnum
CREATE TYPE "forecast_status" AS ENUM ('available', 'insufficient_data', 'not_configured');

-- CreateEnum
CREATE TYPE "transaction_type" AS ENUM ('penjualan', 'barang_masuk');

-- CreateEnum
CREATE TYPE "stock_in_source" AS ENUM ('pabrik', 'opening_stock');

-- CreateEnum
CREATE TYPE "transaction_channel" AS ENUM ('dashboard', 'whatsapp');

-- CreateEnum
CREATE TYPE "discount_type" AS ENUM ('rp', 'persen');

-- CreateEnum
CREATE TYPE "price_source" AS ENUM ('mitra', 'normal', 'manual');

-- CreateEnum
CREATE TYPE "movement_direction" AS ENUM ('in', 'out');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "username" VARCHAR(50) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "role" VARCHAR(20) NOT NULL DEFAULT 'admin',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "operation" VARCHAR(200) NOT NULL,
    "request_key" VARCHAR(100) NOT NULL,
    "request_hash" VARCHAR(128) NOT NULL,
    "response_status" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "idempotency_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sku" VARCHAR(32) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "category" VARCHAR(50) NOT NULL,
    "description" TEXT,
    "photo_url" VARCHAR(500),
    "unit" VARCHAR(10) NOT NULL,
    "purchase_price" BIGINT NOT NULL,
    "normal_sale_price" BIGINT,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "minimum_stock" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partners" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "type" "partner_type" NOT NULL,
    "contact" VARCHAR(150),
    "terms_note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_prices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sale_price" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_prices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "historical_daily_revenue" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "date" DATE NOT NULL,
    "revenue" BIGINT NOT NULL,
    "source" VARCHAR(100) NOT NULL,
    "revenue_definition" "revenue_definition" NOT NULL,
    "is_dummy" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historical_daily_revenue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revenue_forecasts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "horizon" "forecast_horizon" NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "revenue" BIGINT,
    "status" "forecast_status" NOT NULL,
    "method" VARCHAR(100),
    "reason" VARCHAR(255),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revenue_forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "number" VARCHAR(20) NOT NULL,
    "type" "transaction_type" NOT NULL,
    "date" DATE NOT NULL,
    "stock_in_source" "stock_in_source",
    "partner_id" UUID,
    "partner_name" VARCHAR(150),
    "buyer_name" VARCHAR(150),
    "note" TEXT,
    "channel" "transaction_channel" NOT NULL,
    "discount_type" "discount_type",
    "discount_value" DECIMAL(14,2),
    "discount_amount" BIGINT NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "recorded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "transaction_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_name" VARCHAR(150) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit" VARCHAR(10) NOT NULL,
    "sale_price" BIGINT,
    "purchase_price" BIGINT NOT NULL,
    "price_source" "price_source",
    "discount_type" "discount_type",
    "discount_value" DECIMAL(14,2),
    "discount_amount" BIGINT NOT NULL DEFAULT 0,
    "allocated_transaction_discount" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "transaction_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "correction_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "transaction_id" UUID NOT NULL,
    "revision_before" INTEGER NOT NULL,
    "revision_after" INTEGER NOT NULL,
    "data_before" JSONB NOT NULL,
    "data_after" JSONB NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "correction_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sequence" BIGSERIAL NOT NULL,
    "transaction_id" UUID NOT NULL,
    "transaction_item_id" UUID NOT NULL,
    "correction_log_id" UUID,
    "direction" "movement_direction" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "stock_before" INTEGER NOT NULL,
    "stock_after" INTEGER NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_token_hash_key" ON "auth_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions"("user_id");

-- CreateIndex
CREATE INDEX "idempotency_requests_expires_at_idx" ON "idempotency_requests"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_requests_user_id_operation_request_key_key" ON "idempotency_requests"("user_id", "operation", "request_key");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "products_name_key" ON "products"("name");

-- CreateIndex
CREATE INDEX "products_category_idx" ON "products"("category");

-- CreateIndex
CREATE UNIQUE INDEX "partners_code_key" ON "partners"("code");

-- CreateIndex
CREATE UNIQUE INDEX "partners_name_key" ON "partners"("name");

-- CreateIndex
CREATE INDEX "partner_prices_product_id_idx" ON "partner_prices"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "partner_prices_partner_id_product_id_key" ON "partner_prices"("partner_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "historical_daily_revenue_date_source_key" ON "historical_daily_revenue"("date", "source");

-- CreateIndex
CREATE INDEX "revenue_forecasts_horizon_period_from_idx" ON "revenue_forecasts"("horizon", "period_from");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_number_key" ON "transactions"("number");

-- CreateIndex
CREATE INDEX "transactions_date_idx" ON "transactions"("date");

-- CreateIndex
CREATE INDEX "transactions_created_at_idx" ON "transactions"("created_at");

-- CreateIndex
CREATE INDEX "transactions_partner_id_idx" ON "transactions"("partner_id");

-- CreateIndex
CREATE INDEX "transaction_items_product_id_idx" ON "transaction_items"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_items_transaction_id_product_id_key" ON "transaction_items"("transaction_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_items_transaction_id_id_key" ON "transaction_items"("transaction_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "correction_logs_transaction_id_revision_after_key" ON "correction_logs"("transaction_id", "revision_after");

-- CreateIndex
CREATE UNIQUE INDEX "correction_logs_transaction_id_id_key" ON "correction_logs"("transaction_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_sequence_key" ON "stock_movements"("sequence");

-- CreateIndex
CREATE INDEX "stock_movements_transaction_item_id_idx" ON "stock_movements"("transaction_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_correction_log_id_transaction_item_id_key" ON "stock_movements"("correction_log_id", "transaction_item_id");

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_requests" ADD CONSTRAINT "idempotency_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_prices" ADD CONSTRAINT "partner_prices_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_prices" ADD CONSTRAINT "partner_prices_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "correction_logs" ADD CONSTRAINT "correction_logs_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "correction_logs" ADD CONSTRAINT "correction_logs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_transaction_id_transaction_item_id_fkey" FOREIGN KEY ("transaction_id", "transaction_item_id") REFERENCES "transaction_items"("transaction_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_transaction_id_correction_log_id_fkey" FOREIGN KEY ("transaction_id", "correction_log_id") REFERENCES "correction_logs"("transaction_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- =====================================================================
-- Aturan skema docs/kontrak-api.md §10 yang tidak bisa ditulis di schema.prisma.
-- Ditulis manual. Jangan dihapus saat membuat migrasi baru.
-- =====================================================================

-- users
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("role" = 'admin');

-- products: nilai tidak negatif, satuan tetap, nama unik ternormalisasi
ALTER TABLE "products"
  ADD CONSTRAINT "products_stock_check" CHECK ("stock" >= 0),
  ADD CONSTRAINT "products_unit_check" CHECK ("unit" IN ('pak', 'toples', 'bal')),
  ADD CONSTRAINT "products_purchase_price_check" CHECK ("purchase_price" >= 0),
  ADD CONSTRAINT "products_normal_sale_price_check" CHECK ("normal_sale_price" >= 0),
  ADD CONSTRAINT "products_minimum_stock_check" CHECK ("minimum_stock" >= 0),
  ADD CONSTRAINT "products_name_not_blank_check" CHECK (btrim("name") <> '');
CREATE UNIQUE INDEX "products_name_normalized_key" ON "products" (lower(btrim("name")));

-- partners
ALTER TABLE "partners" ADD CONSTRAINT "partners_name_not_blank_check" CHECK (btrim("name") <> '');
CREATE UNIQUE INDEX "partners_name_normalized_key" ON "partners" (lower(btrim("name")));

-- partner_prices
ALTER TABLE "partner_prices" ADD CONSTRAINT "partner_prices_sale_price_check" CHECK ("sale_price" >= 0);

-- historical_daily_revenue
ALTER TABLE "historical_daily_revenue" ADD CONSTRAINT "historical_daily_revenue_revenue_check" CHECK ("revenue" >= 0);

-- revenue_forecasts: nilai hanya ada bila available, alasan wajib bila tidak
ALTER TABLE "revenue_forecasts"
  ADD CONSTRAINT "revenue_forecasts_period_check" CHECK ("period_to" >= "period_from"),
  ADD CONSTRAINT "revenue_forecasts_status_check" CHECK (
    ("status" = 'available' AND "revenue" IS NOT NULL AND "revenue" >= 0)
    OR ("status" <> 'available' AND "revenue" IS NULL AND "reason" IS NOT NULL)
  );

-- transactions: field per jenis transaksi, nomor sesuai jenis, diskon valid
ALTER TABLE "transactions"
  ADD CONSTRAINT "transactions_revision_check" CHECK ("revision" >= 1),
  ADD CONSTRAINT "transactions_number_check" CHECK (
    ("type" = 'penjualan' AND "number" ~ '^TRX-[0-9]{3,}$')
    OR ("type" = 'barang_masuk' AND "number" ~ '^BM-[0-9]{3,}$')
  ),
  ADD CONSTRAINT "transactions_type_fields_check" CHECK (
    (
      "type" = 'barang_masuk'
      AND "stock_in_source" IS NOT NULL
      AND "partner_id" IS NULL AND "partner_name" IS NULL AND "buyer_name" IS NULL
      AND "discount_type" IS NULL AND "discount_value" IS NULL AND "discount_amount" = 0
    )
    OR (
      "type" = 'penjualan'
      AND "stock_in_source" IS NULL
      AND (
        ("partner_id" IS NOT NULL AND "partner_name" IS NOT NULL AND "buyer_name" IS NULL)
        OR ("partner_id" IS NULL AND "partner_name" IS NULL)
      )
    )
  ),
  ADD CONSTRAINT "transactions_discount_check" CHECK (
    "discount_amount" >= 0
    AND (("discount_type" IS NULL) = ("discount_value" IS NULL))
    AND ("discount_value" IS NULL OR "discount_value" >= 0)
    AND ("discount_type" IS DISTINCT FROM 'persen' OR "discount_value" <= 100)
    AND ("discount_type" IS DISTINCT FROM 'rp' OR "discount_value" = trunc("discount_value"))
  );

-- transaction_items
ALTER TABLE "transaction_items"
  ADD CONSTRAINT "transaction_items_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "transaction_items_unit_check" CHECK ("unit" IN ('pak', 'toples', 'bal')),
  ADD CONSTRAINT "transaction_items_price_check" CHECK (
    "purchase_price" >= 0
    AND ("sale_price" IS NULL OR "sale_price" >= 0)
    AND (("sale_price" IS NULL) = ("price_source" IS NULL))
  ),
  ADD CONSTRAINT "transaction_items_discount_check" CHECK (
    "discount_amount" >= 0
    AND "allocated_transaction_discount" >= 0
    AND (("discount_type" IS NULL) = ("discount_value" IS NULL))
    AND ("discount_value" IS NULL OR "discount_value" >= 0)
    AND ("discount_type" IS DISTINCT FROM 'persen' OR "discount_value" <= 100)
    AND ("discount_type" IS DISTINCT FROM 'rp' OR "discount_value" = trunc("discount_value"))
  );

-- correction_logs: tiap koreksi menaikkan revisi tepat satu
ALTER TABLE "correction_logs" ADD CONSTRAINT "correction_logs_revision_check"
  CHECK ("revision_before" >= 1 AND "revision_after" = "revision_before" + 1);

-- stock_movements
ALTER TABLE "stock_movements"
  ADD CONSTRAINT "stock_movements_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "stock_movements_stock_check" CHECK ("stock_before" >= 0 AND "stock_after" >= 0),
  ADD CONSTRAINT "stock_movements_balance_check" CHECK (
    ("direction" = 'in' AND "stock_after" = "stock_before" + "quantity")
    OR ("direction" = 'out' AND "stock_after" = "stock_before" - "quantity")
  );

-- Paling banyak satu mutasi awal per item.
CREATE UNIQUE INDEX "stock_movements_initial_item_key" ON "stock_movements" ("transaction_item_id")
  WHERE "correction_log_id" IS NULL;

-- Mutasi hanya ditambahkan: UPDATE dan DELETE ditolak.
CREATE FUNCTION "stock_movements_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'stock_movements hanya boleh ditambahkan, tidak boleh diubah atau dihapus';
END;
$$;
CREATE TRIGGER "stock_movements_append_only"
  BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION "stock_movements_append_only"();
