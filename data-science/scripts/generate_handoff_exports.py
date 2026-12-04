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
    guide = f"""# Panduan Serah Terima Data Science -> Full-Stack & Next-Gen AI (`H-02`)

Dokumen ini disiapkan agar tim **Full-Stack (`apps/api`, `apps/web`)** dan **Next-Gen AI (`apps/ai-service`)** dapat langsung mengonsumsi keluaran divisi Data Science (**`data-science/`** sesuai `docs/kontrak-antar-divisi.md`) tanpa menunggu riset ulang.

---

## 1. File di `hasil/handoff/` & Pemetaan ke `apps/api/prisma/schema.prisma`

1. **`historical_daily_revenue.csv` & `historical_daily_revenue.json`** (`{hist_len}` baris hari teramati, `2023-07-31` s.d. `2026-10-25`):
   - Memetakan langsung ke tabel **`historical_daily_revenue`**:
     - `date` (`Date`), `revenue` (`BigInt >= 0`), `source` (`"sony_buku_v1"`), `revenue_definition` (`"setelah_diskon"`, terkonfirmasi langsung ke Mas Sony pada 4 Des 2026 bahwa nilai omzet sebagaimana dicatat Sony *biasanya setelah diskon*), `is_dummy` (`false`).
   - Hari berstatus `NaN` (Blok 2 & celah Blok 3) sengaja tidak diekspor sesuai `docs/kontrak-api.md §9` (*"Hari tanpa cakupan ditandai sebagai data absen"*), sedangkan `25` hari libur resmi bernilai `0`.
   - **Bebas privasi**: 0 identitas toko/sales dan 0 kolom `jumlah_toko`.

2. **`revenue_forecasts.json`**, **`revenue_forecasts_active.csv`**, & **`revenue_forecasts_fallback_example.csv`**:
   - Memetakan langsung ke tabel **`revenue_forecasts`** (lolos seluruh `CHECK` constraint `migration.sql`):
     - `active_from_blok1_end` (`method = "{week_row['method']}"`):
       - **`week`** (`{week_row['period_from']}` s.d. `{week_row['period_to']}`): `revenue = {week_row['revenue']:,}` (`status = "available"`).
       - **`month`** (`{month_row['period_from']}` s.d. `{month_row['period_to']}`): `revenue = {month_row['revenue']:,}` (`status = "available"`).
     - **`fallback_insufficient_data_example`** (evaluasi dinamis kondisi Blok 2-3 per `2026-10-25`): `status = "insufficient_data"`, `revenue = null`, lengkap dengan `reason` untuk pengujian kartu FR-15 di Next.js.

3. **File Pelengkap untuk Chatbot AE & Ringkasan Pemilik**:
   - **`forecast_intervals_summary.json`**: Menyediakan rentang 80% (`omzet_rendah`, `omzet_tengah`, `omzet_tinggi`), estimasi laba (`{w_iv['laba_perkiraan']:,}` mingguan & `{m_iv['laba_perkiraan']:,}` bulanan), serta tingkat `keyakinan`.
   - **`panduan_belanja.txt`**: Ringkasan bahasa Indonesia sederhana siap tampil atau diteruskan ke pemilik usaha (mengandung peringatan Ramadan otomatis bila dekat Ramadan).
   - **Referensi Kalender Resmi**: [`dataset/referensi/kalender_libur.csv`](../../dataset/referensi/kalender_libur.csv) (SKB 3 Menteri s.d. Juni 2027).

---

## 2. Cara Menjalankan Ekspor Statis & Inferensi Dinamis

```powershell
# A. Menghasilkan seluruh payload contoh Prisma & panduan belanja (hasil/handoff/)
.\\.venv\\Scripts\\python.exe scripts\\generate_handoff_exports.py

# B. Menjalankan inferensi dinamis untuk data & tanggal apa pun (mis. export terbaru PostgreSQL)
.\\.venv\\Scripts\\python.exe scripts\\predict_forecast.py --input hasil\\handoff\\historical_daily_revenue.csv --as-of 2026-12-04
```

Skrip `scripts/predict_forecast.py` mendukung pilihan `--model hybrid` (bawaan: 50% `Stage2 SARIMAX011_Exog` + 50% `MA56 Kalender 4 Fase`) atau `--model sarimax`, menerima input CSV/JSON dengan kolom `(date, revenue)` maupun `(tanggal, omzet)`, menegakkan syarat cakupan minimum (`>= 14/28` hari & `>= 60` total hari historis), dan otomatis mengembalikan status `insufficient_data` apabila data operasional terbaru belum mencukupi.

---

## 3. Target Folder Repo, Status `Q-04`, & 6 Keputusan `Q-05` untuk Rindra & Faried

- **Target folder resmi DS**: **`data-science/`** (mengikuti `docs/kontrak-antar-divisi.md`), dikirim lewat PR branch terpisah (`ds/ds-01-...`, `ds/ds-02-...`, `ds/ds-03-...`).
1. **Update `Q-04` (Sudah Dikonfirmasi Mas Sony)**: pada 4 Des 2026 Mas Sony mengonfirmasi *"udh biasanya"* (nilai omzet sebagaimana dicatat Sony *biasanya setelah diskon*), sehingga `revenue_definition` sudah diset **`"setelah_diskon"`** agar serasi dengan transaksi bersih web; tinggal konfirmasi teknis cara impor dari FS (seed 1x vs unggah file).
2. **Paket 6 Butir `Q-05` Siap ACC Rindra (`PRD §11` & `FR-15`)**:
   - **Data minimum per horizon (`week` & `month`)**: minimal **`>= 14` dari `28` hari terakhir** teramati; untuk model penuh Hybrid disyaratkan **`>= 60` hari historis total**. Jika `< 14/28` -> status `insufficient_data`; jika `>= 14/28` namun `< 60` total hari -> opsional fallback **Perkiraan Awal** (`--allow-baseline-fallback`).
   - **Jendela rata-rata bergerak**: baseline resmi `Coverage-aware MA-7` (harian), `Weekly MA-4` (mingguan), `Daily MA-28` (bulanan); komponen adaptif Hybrid memakai `MA-56`.
   - **Periode uji kronologis**: Blok 1 (`Train 2023-07-31..2025-04-27`, `Val 2025-04-28..2025-07-20`, `Test 2025-07-21..2025-10-12` / 9 minggu penuh, dan Expanding Backtest 7 bulan penuh 2025).
   - **Jadwal pembaruan tabel `revenue_forecasts`**: diusulkan **1x/minggu setiap Minggu malam `23:30 WIB`** + akhir bulan (atau cron harian `00:30 WIB`), ditulis batch oleh proses DS/data dan dibaca langsung oleh `GET /analytics/trends-forecast`.
   - **Metrik utama (`MAE` vs `MAPE`)**: disepakati **`MAE` (Rupiah)** sebagai metrik utama resmi (sesuai `FR-15` karena 25 hari libur `Rp 0` dan 4 hari sepi `< Rp 1 juta` mendistorsi `MAPE`), didampingi **`WAPE` (%)**, **`MAPE` operasional**, dan **`MdAPE`**.
   - **Penanda `method` pada API & kartu UI**: **`"Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"`** (model utama), **`"baseline_rata_rata_bergerak"`** (fallback *Perkiraan Awal* sesuai `docs/kontrak-api.md §9`), atau **`null`** saat `status = "insufficient_data"`.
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

    (HANDOFF_DIR / "panduan_belanja.txt").write_text(guide_active, encoding="utf-8")
    write_handoff_guide(active, len(hist_df), active_intervals)

    print("Handoff exports generated and validated successfully:")
    print(f"  - historical_daily_revenue: {len(hist_df)} rows (min={hist_df['date'].min()}, max={hist_df['date'].max()})")
    print(f"  - active week forecast    : {active[0]['period_from']}..{active[0]['period_to']} = Rp {active[0]['revenue']:,}")
    print(f"  - active month forecast   : {active[1]['period_from']}..{active[1]['period_to']} = Rp {active[1]['revenue']:,}")


if __name__ == "__main__":
    main()
