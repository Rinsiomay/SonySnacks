# ERD Sony Snack

Diagram relasi tabel database PostgreSQL. Nama tabel dan kolom mengikuti kontrak API (`docs/kontrak-api.md`). Tabel dan kolom bertanda CADANGAN belum aktif dan menunggu keputusan yang tertulis di PRD.

```mermaid
erDiagram
    users {
        uuid id PK
        varchar username UK
        varchar password_hash
        varchar name
        varchar role "admin"
        timestamptz created_at
    }

    auth_sessions {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK
        timestamptz created_at
        timestamptz expires_at
        timestamptz revoked_at "nullable"
    }

    products {
        uuid id PK
        varchar sku UK "dibuat server dan tetap"
        varchar name UK
        varchar category "mengikuti daftar product_categories"
        text description "nullable"
        varchar photo_url "nullable"
        varchar unit "mengikuti daftar product_units"
        bigint purchase_price "rupiah per satuan"
        bigint normal_sale_price "rupiah per satuan, nullable"
        int stock "default 0, tidak negatif"
        int minimum_stock "nullable, CADANGAN: belum dipakai UI, menunggu FR-17"
        boolean active "default true"
        timestamptz created_at
        timestamptz updated_at
    }

    product_categories {
        uuid id PK
        varchar name UK "nama ternormalisasi, unik tanpa beda kapital"
        timestamptz created_at
    }

    product_units {
        uuid id PK
        varchar name UK "nama ternormalisasi, unik tanpa beda kapital"
        timestamptz created_at
    }

    partners {
        uuid id PK
        varchar code UK "dibuat server dan tetap"
        varchar name UK
        enum type "toko atau sales"
        varchar contact "nullable"
        text terms_note "nullable"
        boolean active "default true"
        timestamptz created_at
        timestamptz updated_at
    }

    partner_prices {
        uuid id PK
        uuid partner_id FK "unik bersama product_id"
        uuid product_id FK
        bigint sale_price "rupiah per satuan"
        timestamptz created_at
        timestamptz updated_at
    }

    historical_daily_revenue {
        uuid id PK
        date date "unik bersama source"
        bigint revenue "rupiah"
        varchar source "identitas dataset"
        enum revenue_definition "setelah_diskon, kotor, atau belum_diketahui"
        boolean is_dummy "default false"
        timestamptz created_at
    }

    revenue_forecasts {
        uuid id PK
        enum horizon "week atau month"
        date period_from
        date period_to
        bigint revenue "rupiah, nullable bila status bukan available"
        enum status "available, insufficient_data, atau not_configured"
        varchar method "nullable, label sumber estimasi: nama model atau baseline"
        varchar reason "nullable, terisi bila status bukan available"
        timestamptz updated_at
    }

    transactions {
        uuid id PK
        varchar number UK "TRX-###, BM-###, atau PS-###, dibuat server"
        enum type "penjualan, barang_masuk, atau penyesuaian_stok"
        enum adjustment_reason "nullable, hanya penyesuaian_stok: selisih_hitung_fisik, pecah_kemasan, rusak, kedaluwarsa"
        date date "tanggal usaha untuk laporan"
        enum stock_in_source "pabrik atau opening_stock, nullable untuk penjualan dan penyesuaian_stok"
        uuid partner_id FK "nullable, penjualan ke mitra saja"
        varchar partner_name "snapshot, nullable, penjualan ke mitra saja"
        varchar buyer_name "nullable, penjualan tanpa mitra saja"
        text note "nullable"
        enum channel "dashboard atau whatsapp"
        enum discount_type "rp atau persen, nullable"
        numeric discount_value "nullable, rupiah bulat atau persen sampai 2 desimal"
        bigint discount_amount "rupiah, default 0"
        int revision "mulai dari 1"
        uuid recorded_by FK
        timestamptz created_at
    }

    transaction_items {
        uuid id PK
        uuid transaction_id FK "unik bersama product_id"
        uuid product_id FK
        varchar product_name "snapshot saat transaksi"
        int quantity "bilangan bulat positif"
        varchar unit "snapshot saat transaksi"
        bigint sale_price "snapshot per satuan, nullable untuk barang masuk"
        bigint purchase_price "snapshot per satuan"
        enum price_source "mitra, normal, atau manual, nullable untuk barang masuk"
        enum discount_type "rp atau persen, nullable"
        numeric discount_value "nullable, rupiah bulat atau persen sampai 2 desimal"
        bigint discount_amount "rupiah, default 0"
        bigint allocated_transaction_discount "rupiah, default 0"
    }

    correction_logs {
        uuid id PK
        uuid transaction_id FK "unik bersama revision_after"
        int revision_before
        int revision_after
        jsonb data_before "snapshot transaksi dan item"
        jsonb data_after "snapshot transaksi dan item"
        uuid created_by FK
        timestamptz created_at
    }

    stock_movements {
        uuid id PK
        bigint sequence UK "dibuat setelah produk dikunci"
        uuid transaction_id FK "menjamin item dan koreksi berasal dari transaksi yang sama"
        uuid transaction_item_id FK "tepat satu mutasi awal per item"
        uuid correction_log_id FK "nullable, NULL untuk mutasi awal"
        enum direction "in atau out"
        int quantity "bilangan bulat positif"
        int stock_before "snapshot, tidak negatif"
        int stock_after "snapshot, tidak negatif"
        uuid created_by FK
        timestamptz created_at
    }

    idempotency_requests {
        uuid id PK
        uuid user_id FK "unik bersama operation dan request_key"
        varchar operation "mencakup ID target jika ada"
        varchar request_key
        varchar request_hash
        int response_status
        jsonb response_body
        timestamptz created_at
        timestamptz expires_at
    }

    users ||--o{ auth_sessions : "memiliki sesi"
    users ||--o{ idempotency_requests : "mengirim permintaan"
    users ||--o{ transactions : "mencatat"
    users ||--o{ correction_logs : "mengoreksi"
    users ||--o{ stock_movements : "mencatat mutasi"
    partners ||--o{ partner_prices : "memiliki harga khusus"
    products ||--o{ partner_prices : "memiliki harga per mitra"
    partners |o--o{ transactions : "menjadi mitra pembeli"
    transactions ||--|{ transaction_items : "berisi"
    products ||--o{ transaction_items : "dijual atau diterima"
    transactions ||--o{ correction_logs : "memiliki riwayat koreksi"
    transactions ||--|{ stock_movements : "menyebabkan mutasi"
    transaction_items ||--|{ stock_movements : "memiliki mutasi awal dan selisih"
    correction_logs |o--o{ stock_movements : "menjelaskan mutasi selisih"
```

Catatan daftar pilihan produk (keputusan 6 Des 2026, PRD FR-19 dan Q-07): `products.category` dan `products.unit` menyimpan nama dari daftar `product_categories` dan `product_units`; kesesuaiannya divalidasi API saat produk disimpan, tanpa relasi kunci tamu, supaya snapshot dan riwayat tidak berubah ketika daftar berkembang. Kategori atau satuan yang sedang dipakai produk (`product_count > 0`) tidak dapat diubah namanya atau dihapus (dijaga API, `409 OPTION_IN_USE`); bila jumlah produk yang memakainya kembali `0`, pilihan itu bebas diubah namanya atau dihapus lagi. Isi awal `product_units` adalah `pak`, `toples`, dan `bal`; isi awal `product_categories` diisi dari konfigurasi yang berjalan saat migrasi.
