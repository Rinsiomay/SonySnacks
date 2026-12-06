"""Generate Prisma-compliant handoff exports (H-02 / Q-04 / Q-05) for FS & AE.

Produces clean CSV and JSON payloads matching ``apps/api/prisma/schema.prisma``
and its PostgreSQL CHECK constraints in ``Rinsiomay/SonySnacks``, plus 80%
interval metadata and plain-Indonesian shopping guidance, without exposing
any store/sales identities or leakage features.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pandas as pd

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from scripts.predict_forecast import (  # noqa: E402
    build_interval_and_guidance,
    generate_forecasts_for_date,
    validate_forecast_records,
)


PROC_DIR = ROOT_DIR / "dataset"
HANDOFF_DIR = ROOT_DIR / "hasil" / "handoff"
FORBIDDEN_KEYS = {"nama_toko", "toko_id", "daftar_toko", "nama_foto", "jumlah_toko"}
EXAMPLE_LABEL = (
    "CONTOH (bukan perkiraan terkini): disusun seolah-olah pada 12-10-2025, akhir data Blok 1. "
    "Perkiraan terkini baru tersedia setelah catatan operasional terkumpul.\n"
)


def build_historical_daily_revenue(harian_v1: pd.DataFrame) -> pd.DataFrame:
    """Export known daily observations matching Prisma ``historical_daily_revenue``."""
    known = harian_v1[harian_v1["omzet"].notna()].copy()
    known["date"] = known["tanggal"].dt.strftime("%Y-%m-%d")
    known["revenue"] = known["omzet"].round().astype("int64")
    known["source"] = "sony_buku_v1"
    known["revenue_definition"] = "setelah_diskon"  # Confirmed by Mas Sony on 2026-12-04: "udh biasanya"
    known["is_dummy"] = False

    cols = ["date", "revenue", "source", "revenue_definition", "is_dummy"]
    out = known[cols].sort_values("date").reset_index(drop=True)
    return out


def validate_historical_export(df: pd.DataFrame) -> None:
    """Enforce Prisma schema & PostgreSQL CHECK constraints on historical export."""
    if FORBIDDEN_KEYS.intersection(set(df.columns)):
        raise AssertionError("Forbidden privacy/leakage columns detected in historical export.")
    if len(df) != 857:
        raise AssertionError(f"Expected 857 known daily revenue rows, got {len(df)}")
    if (df["revenue"] < 0).any():
        raise AssertionError("PostgreSQL CHECK violation: revenue < 0")
    if df.duplicated(subset=["date", "source"]).any():
        raise AssertionError("Unique index violation on (date, source)")
    if not df["revenue_definition"].isin(["setelah_diskon", "kotor", "belum_diketahui"]).all():
        raise AssertionError("Invalid revenue_definition enum value.")
    if (df["source"].str.len() > 100).any():
        raise AssertionError("source exceeds VarChar(100).")


def build_forecast_records(harian_v1: pd.DataFrame) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Generate active Blok-1 Hybrid forecasts and Blok-2/3 insufficient_data fallback examples."""
    active = generate_forecasts_for_date(harian_v1, as_of_date="2025-10-12", model_choice="hybrid")
    fallback_example = generate_forecasts_for_date(harian_v1, as_of_date="2026-10-25", model_choice="hybrid")

    validate_forecast_records(active)
    validate_forecast_records(fallback_example)
    return active, fallback_example


def write_handoff_guide(
    active: list[dict[str, Any]],
    hist_len: int,
    interval_summary: list[dict[str, Any]],
) -> None:
    """Write concise integration guide for FS (Rindra/Ridho) and AE (Faried)."""
    week_row, month_row = active[0], active[1]
    w_iv, m_iv = interval_summary[0], interval_summary[1]
    guide = f"""# Panduan serah terima Data Science ke Full-Stack dan Next-Gen AI (bahan untuk `H-02`)

Panduan ini membantu tim **Full-Stack** (`apps/api`, `apps/web`) dan **Next-Gen AI** (`apps/ai-service`) memakai keluaran Data Science di folder `data-science/` (lihat `docs/kontrak-antar-divisi.md`) tanpa perlu mengulang riset. Keputusan `Q-04` dan `Q-05` sudah ditetapkan ketua tim pada 5 Desember 2026 (`docs/PRD.md` bagian 11).

Dokumen ini dihasilkan oleh `scripts/generate_handoff_exports.py`. Untuk mengubahnya, ubah templat di skrip itu, bukan file ini.

---

## 1. File di `hasil/handoff/` dan pemetaannya ke `apps/api/prisma/schema.prisma`

1. **`historical_daily_revenue.csv` dan `historical_daily_revenue.json`** (`{hist_len}` baris hari teramati, `2023-07-31` s.d. `2026-10-25`). Ini data nyata dan siap diimpor.
   - Dipetakan ke tabel **`historical_daily_revenue`**: `date` (`Date`), `revenue` (`BigInt >= 0`), `source` (`"sony_buku_v1"`), `revenue_definition` (`"setelah_diskon"`: Sony mengonfirmasi pada 4 Des 2026 bahwa nilai omzet yang dicatat *biasanya setelah diskon*), dan `is_dummy` (`false`).
   - Hari tanpa catatan (Blok 2 dan celah Blok 3) sengaja **tidak diekspor**, sesuai `docs/kontrak-api.md` bagian 9 ("hari tanpa cakupan ditandai sebagai data absen"). `25` hari bernilai `0` adalah hari toko tutup menurut catatan buku, bukan data hilang.
   - Di CSV, `is_dummy` tertulis `False` (gaya Python). Ubah ke boolean saat membaca; di JSON nilainya sudah `false`.
   - Impor dilakukan Full-Stack lewat skrip seed/upsert (`Q-04`). Kuncinya unik `(date, source)`, jadi aman diulang. Setelah impor, periksa jumlah baris (`{hist_len}`), total pendapatan, dan tampilan grafik.
   - Tidak ada identitas toko atau sales dan tidak ada kolom `jumlah_toko`.

2. **`revenue_forecasts.json`, `revenue_forecasts_active.csv`, dan `revenue_forecasts_fallback_example.csv`**. Ini **contoh** untuk membangun dan menguji kartu perkiraan (`FR-15`), bukan perkiraan terkini.
   - Bentuknya cocok dengan tabel **`revenue_forecasts`** dan lolos seluruh `CHECK` constraint di `migration.sql`.
   - `active_from_blok1_end` adalah perkiraan seandainya dibuat pada akhir Blok 1 (12 Okt 2025, `method = "{week_row['method']}"`):
     - **`week`** (`{week_row['period_from']}` s.d. `{week_row['period_to']}`): `revenue = {week_row['revenue']:,}` (`status = "available"`).
     - **`month`** (`{month_row['period_from']}` s.d. `{month_row['period_to']}`): `revenue = {month_row['revenue']:,}` (`status = "available"`).
   - Periode itu sudah lewat dan `updated_at` hanyalah waktu pembuatan contoh. **Jangan mengimpornya ke tabel produksi sebagai perkiraan minggu atau bulan depan.**
   - `fallback_insufficient_data_example` (per `2026-10-25`): `status = "insufficient_data"`, `revenue = null`, `method = null`, dan `reason` terisi, untuk menguji tampilan saat data belum cukup. Kondisi ini juga yang berlaku bila perkiraan dibuat sekarang dari data historis yang ada.

3. **File pelengkap**, juga berupa contoh dari perkiraan yang sama:
   - **`forecast_intervals_summary.json`**: rentang 80% (`omzet_rendah`, `omzet_tengah`, `omzet_tinggi`), estimasi laba (`{w_iv['laba_perkiraan']:,}` mingguan dan `{m_iv['laba_perkiraan']:,}` bulanan, memakai margin historis `{w_iv['margin_asumsi_pct']}%`), dan `keyakinan`.
   - **`panduan_belanja.txt`**: ringkasan bahasa sederhana, diberi judul **CONTOH** di baris pertama. Isinya mengikuti data sampai 12 Okt 2025.
   - Kalender libur dan Ramadan: [`dataset/referensi/kalender_libur.csv`](../../dataset/referensi/kalender_libur.csv) (sampai Juni 2027).

---

## 2. Cara menjalankan

```powershell
# A. Membuat ulang seluruh file contoh di folder ini (updated_at ikut berubah)
.\\.venv\\Scripts\\python.exe scripts\\generate_handoff_exports.py

# B. Membuat perkiraan untuk data dan tanggal tertentu (mis. ekspor terbaru dari PostgreSQL)
.\\.venv\\Scripts\\python.exe scripts\\predict_forecast.py --input hasil\\handoff\\historical_daily_revenue.csv --as-of 2026-12-04 --output perkiraan.json
```

`scripts/predict_forecast.py` mendukung `--model hybrid` (bawaan: 50% `Stage2 SARIMAX011_Exog` dan 50% `MA56 Kalender 4 Fase`) atau `--model sarimax`. Inputnya CSV atau JSON dengan kolom `(date, revenue)` atau `(tanggal, omzet)`. Skrip menegakkan syarat cakupan minimum (`>= 14` dari `28` hari terakhir dan `>= 60` hari historis) dan mengembalikan `insufficient_data` bila belum terpenuhi. Keluarannya JSON berisi `horizon`, `period_from`, `period_to`, `revenue`, `status`, `method`, `reason`, dan `updated_at`, yaitu kolom tabel `revenue_forecasts`.

---

## 3. Keputusan yang sudah ditetapkan

- **`Q-04` (5 Des 2026)**: `revenue_definition = "setelah_diskon"`. Impor seri historis lewat skrip seed/upsert oleh Full-Stack, tanpa endpoint unggah CSV. Data Science memvalidasi isi file terhadap catatan Sony; Full-Stack memvalidasi jumlah baris, total, dan tampilan setelah impor. Celah dari 26 Okt 2026 sampai go-live tampil sebagai jeda, bukan nol.
- **`Q-05` (5 Des 2026)**:
  - **Data minimum per horizon (`week` dan `month`)**: sedikitnya `14` dari `28` hari terakhir teramati; model penuh Hybrid juga butuh `>= 60` hari historis. Di bawah `14/28` statusnya `insufficient_data`. Bila `>= 14/28` tetapi total `< 60` hari, boleh memakai *Perkiraan Awal* (`--allow-baseline-fallback`).
  - **Baseline**: `Coverage-aware MA-7` (harian), `Weekly MA-4` (mingguan), `Daily MA-28` (bulanan). Komponen adaptif Hybrid memakai `MA-56`.
  - **Periode uji kronologis**: Train `2023-07-31..2025-04-27`, Validation `2025-04-28..2025-07-20`, Test `2025-07-21..2025-10-12` (`9` minggu penuh), dan backtest `7` bulan penuh 2025.
  - **Jadwal pembaruan tabel `revenue_forecasts`**: tiap Minggu pukul `23:30 WIB` dan akhir bulan.
  - **Metrik utama**: `MAE` (Rupiah), didampingi `WAPE`, `MAPE` operasional, dan `MdAPE`.
  - **Penanda `method`**: `"Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"` (model utama), `"baseline_rata_rata_bergerak"` (*Perkiraan Awal*, `docs/kontrak-api.md` bagian 9), atau `null` saat `insufficient_data`.

## 4. Yang masih perlu diputuskan

1. **Siapa menjalankan pembaruan mingguan.** Aturan repo menetapkan `apps/api` sebagai satu-satunya penulis database, sedangkan perkiraan dihitung oleh `scripts/predict_forecast.py` (Python). Data Science hanya menyediakan skrip dan keluaran JSON; yang menjalankannya terjadwal dan menulis hasilnya ke `revenue_forecasts` belum ditetapkan.
2. **Perkiraan mingguan: model atau baseline.** `FR-15` meminta baseline ditampilkan bila model belum unggul. Pada Test mingguan Hybrid lebih baik daripada `Weekly MA-4`, tetapi selisihnya tidak signifikan, dan pada Validation `Weekly MA-4` justru lebih baik (lihat `README.md` bagian 5C). Pada horizon bulanan Hybrid unggul jelas terutama saat Ramadan. Ketua tim perlu memutuskan label yang ditampilkan.
3. **Perkiraan terkini belum bisa dibuat.** Data historis yang ada berakhir pada 25 Okt 2026, sehingga per 6 Des 2026 tidak ada hari teramati dalam 28 hari terakhir. Perkiraan baru berstatus `insufficient_data` sampai catatan operasional baru terkumpul.
"""
    (HANDOFF_DIR / "HANDOFF_GUIDE_FS_AE.md").write_text(guide, encoding="utf-8")


def main() -> None:
    """Build and validate all Prisma-compliant handoff files in ``hasil/handoff/``."""
    HANDOFF_DIR.mkdir(parents=True, exist_ok=True)
    harian_v1 = pd.read_csv(PROC_DIR / "harian_v1.csv", parse_dates=["tanggal"])

    hist_df = build_historical_daily_revenue(harian_v1)
    validate_historical_export(hist_df)

    hist_df.to_csv(HANDOFF_DIR / "historical_daily_revenue.csv", index=False)
    with open(HANDOFF_DIR / "historical_daily_revenue.json", "w", encoding="utf-8") as f:
        json.dump(hist_df.to_dict(orient="records"), f, indent=2, ensure_ascii=False, allow_nan=False)

    active, fallback_example = build_forecast_records(harian_v1)

    pd.DataFrame(active).to_csv(HANDOFF_DIR / "revenue_forecasts_active.csv", index=False)
    pd.DataFrame(fallback_example).to_csv(HANDOFF_DIR / "revenue_forecasts_fallback_example.csv", index=False)

    payload = {
        "schema_reference": "apps/api/prisma/schema.prisma (historical_daily_revenue & revenue_forecasts)",
        "active_from_blok1_end": active,
        "fallback_insufficient_data_example": fallback_example,
        "notes": {
            "Q-04": "revenue_definition ditetapkan 'setelah_diskon' berdasarkan konfirmasi langsung Mas Sony (4 Des 2026: 'udh biasanya', nilai omzet sebagaimana dicatat Sony biasanya setelah diskon), serasi dengan omzet bersih transaksi aplikasi.",
            "Q-05": (
                "Data minimum: >=14/28 hari operasional terakhir & >=60 hari historis (week & month). "
                "Jendela MA baseline: harian Coverage MA-7, mingguan MA-4, bulanan Daily MA-28 (komponen adaptif Hybrid MA-56). "
                "Periode uji: Val 12w + Test 9w + Expanding Backtest 7 bln 2025. "
                "Jadwal pembaruan: mingguan tiap Minggu 23:30 WIB + akhir bulan (opsional cron harian 00:30 WIB). "
                "Metrik utama: MAE (Rp) sesuai FR-15 didampingi WAPE (%). "
                "Penanda method API: 'Stage2_Hybrid_SARIMAX_MA56_Kal4Fase' (penuh), 'baseline_rata_rata_bergerak' (fallback FR-15), null (insufficient_data)."
            ),
        },
    }
    with open(HANDOFF_DIR / "revenue_forecasts.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False, allow_nan=False)

    active_intervals, guide_active = build_interval_and_guidance(active, harian_v1, as_of_date="2025-10-12")
    fallback_intervals, _ = build_interval_and_guidance(fallback_example, harian_v1, as_of_date="2026-10-25")

    interval_payload = {
        "active_from_blok1_end": active_intervals,
        "fallback_insufficient_data_example": fallback_intervals,
    }
    with open(HANDOFF_DIR / "forecast_intervals_summary.json", "w", encoding="utf-8") as f:
        json.dump(interval_payload, f, indent=2, ensure_ascii=False, allow_nan=False)

    (HANDOFF_DIR / "panduan_belanja.txt").write_text(EXAMPLE_LABEL + guide_active, encoding="utf-8")
    write_handoff_guide(active, len(hist_df), active_intervals)

    print("Handoff exports generated and validated successfully:")
    print(f"  - historical_daily_revenue: {len(hist_df)} rows (min={hist_df['date'].min()}, max={hist_df['date'].max()})")
    print(f"  - active week forecast    : {active[0]['period_from']}..{active[0]['period_to']} = Rp {active[0]['revenue']:,}")
    print(f"  - active month forecast   : {active[1]['period_from']}..{active[1]['period_to']} = Rp {active[1]['revenue']:,}")


if __name__ == "__main__":
    main()
