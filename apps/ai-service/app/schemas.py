"""Bentuk data POST /internal/interpret, mengikuti kontrak API §12."""

from datetime import date
from typing import List, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field

Intent = Literal["catat_penjualan", "catat_barang_masuk", "cek_stok", "tanya_ringkasan", "tanya_profil", "di_luar_konteks"]
INTENTS = ("catat_penjualan", "catat_barang_masuk", "cek_stok", "tanya_ringkasan", "tanya_profil", "di_luar_konteks")
UNITS = ("pak", "toples", "bal")
MissingField = Literal["produk", "jumlah", "penerima"]


class InterpretRequest(BaseModel):
    message_id: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=1000)
    business_date: date


class Item(BaseModel):
    product_name_raw: str
    product_id: Optional[str] = None
    matched: bool = False
    quantity: Optional[Union[int, float]] = None
    unit: Optional[str] = None
    stock: Optional[int] = Field(default=None, description="Hanya untuk intent cek_stok.")


class Period(BaseModel):
    """Rentang tanggal inklusif untuk tanya_ringkasan. Dikirim sebagai {"from": ..., "to": ...}."""
    model_config = ConfigDict(populate_by_name=True)
    from_: date = Field(alias="from")
    to: date


class InterpretResponse(BaseModel):
    intent: Intent
    items: List[Item] = []
    partner_name_raw: Optional[str] = None
    missing_fields: List[MissingField] = []
    answer_text: Optional[str] = None
    period: Optional[Period] = Field(
        default=None, description="Hanya untuk tanya_ringkasan: rentang yang ditanyakan, bawaan awal bulan s.d. hari ini.")
    mentioned_date: Optional[date] = Field(
        default=None, description="Tanggal yang disebut pesan (ISO), atau null bila pesan tidak menyebut tanggal.")


# --- Peramalan omzet (POST /internal/forecast) ---------------------------------------------------

class DailyRevenue(BaseModel):
    date: date
    # Rupiah; null = hari tanpa data (bukan nol). Model DS menangani hari kosong sendiri.
    revenue: Optional[int] = Field(default=None, ge=0)


class ForecastRequest(BaseModel):
    as_of_date: date
    model: Literal["hybrid", "sarimax"] = "hybrid"
    # Cukup ±1 tahun ke belakang; batas atas mencegah payload raksasa.
    history: List[DailyRevenue] = Field(min_length=1, max_length=4000)


class ForecastRecord(BaseModel):
    """Satu baris siap simpan ke revenue_forecasts (kontrak §9)."""
    horizon: Literal["week", "month"]
    period_from: date
    period_to: date
    revenue: Optional[int] = None
    status: Literal["available", "insufficient_data"]
    method: Optional[str] = None
    reason: Optional[str] = None
    updated_at: str


class ForecastInterval(BaseModel):
    horizon: Literal["week", "month"]
    period_from: date
    period_to: date
    status: str
    omzet_rendah: Optional[int] = None
    omzet_tengah: Optional[int] = None
    omzet_tinggi: Optional[int] = None
    laba_perkiraan: Optional[int] = None
    margin_asumsi_pct: Optional[float] = None
    keyakinan: str
    alasan_keyakinan: Optional[str] = None
    method: Optional[str] = None


class ForecastResponse(BaseModel):
    as_of_date: date
    model: Literal["hybrid", "sarimax"]
    forecasts: List[ForecastRecord]
    intervals: List[ForecastInterval]
    guidance: str
