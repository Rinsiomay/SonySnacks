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
