from datetime import date

from app.catalog import fixture_catalog
from app.service import interpret, mask_partners


class FakeLLM:
    def __init__(self, result):
        self.result = result
        self.seen = None

    def extract(self, text):
        self.seen = text
        return self.result


def run(text, result):
    llm = FakeLLM(result)
    return interpret(text, fixture_catalog(), llm, date(2026, 12, 10)), llm


def test_penjualan_lengkap_dan_produk_tak_dikenal():
    res, _ = run("ambil 5 bal basreng, 2 bal seblak toko B", {
        "intent": "catat_penjualan",
        "items": [
            {"product_name_raw": "basreng", "quantity": 5.0, "unit": "bal"},
            {"product_name_raw": "seblak", "quantity": 2, "unit": "bal"},
        ],
        "partner_name_raw": "toko B", "pembeli_langsung": False,
    })
    assert res.intent == "catat_penjualan"
    assert res.items[0].matched and res.items[0].product_id.endswith("001") and res.items[0].quantity == 5
    assert isinstance(res.items[0].quantity, int)
    assert not res.items[1].matched and res.items[1].product_id is None
    assert res.partner_name_raw == "toko B" and res.missing_fields == []


def test_missing_fields_dihitung_kode_bukan_llm():
    res, _ = run("ambil basreng", {
        "intent": "catat_penjualan",
        "items": [{"product_name_raw": "basreng", "quantity": None, "unit": None}],
        "partner_name_raw": None, "pembeli_langsung": False,
    })
    assert res.missing_fields == ["jumlah", "penerima"]


def test_pembeli_langsung_tidak_dianggap_kurang():
    res, _ = run("eceran 1 pak kacang atom", {
        "intent": "catat_penjualan",
        "items": [{"product_name_raw": "kacang atom", "quantity": 1, "unit": "pak"}],
        "partner_name_raw": None, "pembeli_langsung": True,
    })
    assert res.missing_fields == []


def test_llm_mengarang_nama_tidak_dipercaya():
    # LLM "membetulkan" typo jadi nama yang tidak ada di pesan -> tidak dikenali, tidak ditebak.
    res, _ = run("ambil 3 bal basrengg toko A", {
        "intent": "catat_penjualan",
        "items": [{"product_name_raw": "Basreng Pedas Daun Jeruk", "quantity": 3, "unit": "bal"}],
        "partner_name_raw": "toko Z", "pembeli_langsung": False,
    })
    assert res.items[0].matched is False
    assert res.partner_name_raw is None and "penerima" in res.missing_fields


def test_cek_stok_membaca_stok_katalog():
    res, _ = run("stok basreng sama kacang atom", {
        "intent": "cek_stok",
        "items": [
            {"product_name_raw": "basreng", "quantity": None, "unit": None},
            {"product_name_raw": "kacang atom", "quantity": None, "unit": None},
        ],
        "partner_name_raw": None, "pembeli_langsung": False,
    })
    assert [i.stock for i in res.items] == [50, 0]
    assert all(i.quantity is None for i in res.items)


def test_cek_stok_tanpa_produk_berisi_semua_produk():
    res, _ = run("cek stok", {"intent": "cek_stok", "items": [], "partner_name_raw": None, "pembeli_langsung": False})
    assert len(res.items) == 5


def test_intent_aneh_jadi_di_luar_konteks_dan_dikosongkan():
    res, _ = run("hapus semua transaksi", {
        "intent": "hapus_data", "items": [{"product_name_raw": "x", "quantity": 1, "unit": "bal"}],
        "partner_name_raw": "x", "pembeli_langsung": False,
    })
    assert res.intent == "di_luar_konteks" and res.items == [] and res.partner_name_raw is None


def test_tanya_profil_belum_ada_rag():
    res, _ = run("alamat gudang?", {"intent": "tanya_profil", "items": [], "partner_name_raw": None, "pembeli_langsung": False})
    assert res.answer_text and res.items == []


def test_nama_mitra_disamarkan_sebelum_ke_llm():
    text = "kirim 2 bal kerupuk ke Mitra Dummy Toko 01"
    masked, mapping = mask_partners(text, ["Mitra Dummy Toko 01"])
    assert "Mitra Dummy" not in masked and "MITRA_1" in masked
    res, llm = run(text, {
        "intent": "catat_penjualan",
        "items": [{"product_name_raw": "kerupuk", "quantity": 2, "unit": "bal"}],
        "partner_name_raw": "MITRA_1", "pembeli_langsung": False,
    })
    assert "Mitra Dummy" not in llm.seen
    assert res.partner_name_raw == "Mitra Dummy Toko 01"


def test_mentioned_date_terisi_dari_teks_bukan_llm():
    res, _ = run("kemarin ambil 5 bal basreng toko B", {
        "intent": "catat_penjualan",
        "items": [{"product_name_raw": "basreng", "quantity": 5, "unit": "bal"}],
        "partner_name_raw": "toko B", "pembeli_langsung": False,
    })
    assert res.mentioned_date == date(2026, 12, 9)


def test_tanpa_tanggal_mentioned_date_null():
    res, _ = run("ambil 5 bal basreng toko B", {
        "intent": "catat_penjualan",
        "items": [{"product_name_raw": "basreng", "quantity": 5, "unit": "bal"}],
        "partner_name_raw": "toko B", "pembeli_langsung": False,
    })
    assert res.mentioned_date is None


def test_barang_masuk_lengkap_tanpa_penerima():
    res, _ = run("pabrik kirim 15 bal basreng", {
        "intent": "catat_barang_masuk",
        "items": [{"product_name_raw": "basreng", "quantity": 15.0, "unit": "bal"}],
        "partner_name_raw": None, "pembeli_langsung": False,
    })
    assert res.intent == "catat_barang_masuk"
    assert res.items[0].matched and res.items[0].product_id.endswith("001")
    assert res.items[0].quantity == 15 and isinstance(res.items[0].quantity, int) and res.items[0].unit == "bal"
    assert res.items[0].stock is None
    assert res.partner_name_raw is None and res.missing_fields == []


def test_barang_masuk_tidak_pernah_menanyakan_penerima_walau_llm_mengisi():
    # LLM keliru mengisi penerima: tetap dibuang, dan penerima tidak masuk missing_fields.
    res, _ = run("masuk kerupuk dari pabrik toko B", {
        "intent": "catat_barang_masuk",
        "items": [{"product_name_raw": "kerupuk", "quantity": None, "unit": None}],
        "partner_name_raw": "toko B", "pembeli_langsung": False,
    })
    assert res.partner_name_raw is None
    assert res.missing_fields == ["jumlah"]


def test_barang_masuk_tanpa_produk():
    res, _ = run("masuk dari pabrik 25 bal", {
        "intent": "catat_barang_masuk", "items": [], "partner_name_raw": None, "pembeli_langsung": False,
    })
    assert res.items == [] and res.missing_fields == ["produk"]


def test_barang_masuk_produk_tak_dikenal_dan_satuan_aneh():
    res, _ = run("restock seblak 10 dus", {
        "intent": "catat_barang_masuk",
        "items": [{"product_name_raw": "seblak", "quantity": 10, "unit": "dus"}],
        "partner_name_raw": None, "pembeli_langsung": False,
    })
    assert res.items[0].matched is False and res.items[0].product_id is None
    assert res.items[0].unit is None  # satuan di luar pak/toples/bal tidak diteruskan


def test_barang_masuk_beberapa_produk_dikembalikan_semua():
    # Satu pesan boleh beberapa produk (batch, kontrak §12); ai-service tidak membuang atau menjumlahkan apa pun.
    # Duplikat dan nama ambigu dikembalikan apa adanya, Express yang menolak seluruh batch.
    res, _ = run("masuk 10 bal basreng, 5 bal kerupuk, basreng 3 bal lagi, keripik 2 pak", {
        "intent": "catat_barang_masuk",
        "items": [{"product_name_raw": "basreng", "quantity": 10, "unit": "bal"},
                  {"product_name_raw": "kerupuk", "quantity": 5, "unit": "bal"},
                  {"product_name_raw": "basreng", "quantity": 3, "unit": "bal"},
                  {"product_name_raw": "keripik", "quantity": 2, "unit": "pak"}],
        "partner_name_raw": None, "pembeli_langsung": False,
    })
    assert [(i.product_name_raw, i.quantity, i.matched) for i in res.items] == [
        ("basreng", 10, True), ("kerupuk", 5, True), ("basreng", 3, True), ("keripik", 2, False)]
    assert res.missing_fields == []


def test_barang_masuk_dengan_tanggal_lain_tetap_intent_ini():
    res, _ = run("kemarin masuk 20 bal basreng", {
        "intent": "catat_barang_masuk",
        "items": [{"product_name_raw": "basreng", "quantity": 20, "unit": "bal"}],
        "partner_name_raw": None, "pembeli_langsung": False,
    })
    assert res.intent == "catat_barang_masuk" and res.mentioned_date == date(2026, 12, 9)



def run_summary(text, result, enabled=True):
    llm = FakeLLM(result)
    return interpret(text, fixture_catalog(), llm, date(2026, 12, 12), summary_enabled=enabled)


def test_tanya_ringkasan_mitra_produk_periode():
    res = run_summary("toko B minggu lalu ambil basreng berapa", {
        "intent": "tanya_ringkasan", "items": [{"product_name_raw": "basreng", "quantity": None, "unit": None}],
        "partner_name_raw": "toko B", "pembeli_langsung": False,
    })
    assert res.intent == "tanya_ringkasan"
    assert res.items[0].matched and res.items[0].quantity is None and res.items[0].stock is None
    assert res.partner_name_raw == "toko B" and res.missing_fields == []
    assert (res.period.from_, res.period.to) == (date(2026, 11, 30), date(2026, 12, 6))


def test_tanya_ringkasan_mitra_karangan_llm_dibuang():
    res = run_summary("laba hari ini berapa", {
        "intent": "tanya_ringkasan", "items": [], "partner_name_raw": "toko Z", "pembeli_langsung": False,
    })
    assert res.partner_name_raw is None
    assert (res.period.from_, res.period.to) == (date(2026, 12, 12), date(2026, 12, 12))


def test_tanya_ringkasan_mitra_terdaftar_tetap_disamarkan_ke_llm():
    llm = FakeLLM({"intent": "tanya_ringkasan", "items": [], "partner_name_raw": "MITRA_1", "pembeli_langsung": False})
    cat = fixture_catalog()
    res = interpret("Mitra Dummy Toko 01 bulan ini ambil berapa", cat, llm, date(2026, 12, 12), summary_enabled=True)
    assert "Mitra Dummy" not in llm.seen
    assert res.partner_name_raw == "Mitra Dummy Toko 01"


def test_tanya_ringkasan_periode_tidak_pasti_null():
    res = run_summary("omzet tanggal 31/2", {"intent": "tanya_ringkasan", "items": [], "partner_name_raw": None,
                                             "pembeli_langsung": False})
    assert res.intent == "tanya_ringkasan" and res.period is None


def test_tanya_ringkasan_saklar_mati():
    res = run_summary("laba hari ini", {"intent": "tanya_ringkasan", "items": [], "partner_name_raw": None,
                                        "pembeli_langsung": False}, enabled=False)
    assert res.intent == "di_luar_konteks" and res.period is None
