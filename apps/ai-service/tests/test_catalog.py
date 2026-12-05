from app.catalog import fixture_catalog


def sku(name):
    p = fixture_catalog().match(name)
    return p.sku if p else None


def test_nama_resmi_dan_kamus():
    assert sku("Basreng") == "SKU-0001"
    assert sku("krupuk") == "SKU-0002"
    assert sku("keripik balado") == "SKU-0003"
    assert sku("makroni") == "SKU-0004"
    assert sku("Kacang Atom") == "SKU-0005"


def test_typo_dekat_satu_produk_dicocokkan():
    assert sku("basrng") == "SKU-0001"


def test_nama_tak_dikenal_tidak_ditebak():
    for name in ["seblak", "kripca", "kerupuk seblak", "usus pedas", ""]:
        assert sku(name) is None, name
