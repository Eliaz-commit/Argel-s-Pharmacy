from app import items, timeutil
from tests.conftest import form

NEW = dict(brand_name="Biogesic", generic_name="Paracetamol", strength_form="500 mg tablet", unit="tablet",
           price="5.00", reorder_level="20", barcode="4800001", has_expiry="1")


def test_add_and_find_item(login, owner, conn):
    c = login(owner)
    assert c.post("/items/new", data=form(**NEW)).status_code == 302
    for q in ("parac", "BIOG", "4800001", "500 mg"):
        hits = items.search_items(conn, q)
        assert [h["brand_name"] for h in hits] == ["Biogesic"], q
    assert b"Biogesic" in c.get("/items?q=parac").data


def test_exact_barcode_comes_first(conn, owner, make_item):
    make_item("Alaxan 4800001 pack")  # name contains the barcode digits
    make_item("Biogesic", barcode="4800001")
    assert items.search_items(conn, "4800001")[0]["brand_name"] == "Biogesic"


def test_duplicate_barcode_names_the_other_item(login, owner, make_item):
    make_item("Neozep", strength_form="tablet", barcode="4800001")
    r = login(owner).post("/items/new", data=form(**NEW))
    assert r.status_code == 400 and b"already used by Neozep tablet" in r.data


def test_bad_prices_refused(login, owner):
    c = login(owner)
    for price in ("0", "-5", "abc", "1.234"):
        assert c.post("/items/new", data=form(**{**NEW, "price": price})).status_code == 400, price


def test_price_change_keeps_old_sale_price(login, owner, conn, make_item):
    item = make_item(price=500)
    sale = conn.execute("INSERT INTO sale(sold_at, cashier_id, total_centavos, cash_received_centavos, change_centavos)"
                        " VALUES (?, ?, 500, 500, 0)", (timeutil.now_iso(), owner)).lastrowid
    conn.execute("INSERT INTO sale_line(sale_id, item_id, qty, unit_price_centavos, line_total_centavos)"
                 " VALUES (?, ?, 1, 500, 500)", (sale, item))
    r = login(owner).post(f"/items/{item}/edit", data=form(**{**NEW, "price": "6.00", "version": "1"}))
    assert r.status_code == 302
    assert conn.execute("SELECT price_centavos FROM item WHERE id=?", (item,)).fetchone()[0] == 600
    assert conn.execute("SELECT unit_price_centavos FROM sale_line").fetchone()[0] == 500


def test_stale_edit_refused(login, owner, conn, make_item):
    item = make_item()
    c = login(owner)
    assert c.post(f"/items/{item}/edit", data=form(**{**NEW, "price": "6.00", "version": "1"})).status_code == 302
    r = c.post(f"/items/{item}/edit", data=form(**{**NEW, "price": "7.00", "version": "1"}))
    assert r.status_code == 400 and b"Someone else changed this item" in r.data and b"6.00" in r.data
    assert conn.execute("SELECT price_centavos FROM item WHERE id=?", (item,)).fetchone()[0] == 600


def test_deactivate_hides_from_selling(login, owner, conn, make_item):
    item = make_item()
    c = login(owner)
    assert b"Stop selling" in c.post(f"/items/{item}/deactivate", data=form()).data  # confirm page first
    assert c.post(f"/items/{item}/deactivate", data=form(confirmed="1")).status_code == 302
    assert items.search_items(conn, "Biogesic") == []
    assert len(items.search_items(conn, "Biogesic", active_only=False)) == 1


def test_cashier_cannot_add_items(login, make_user, owner):
    assert login(make_user("Ana")).get("/items/new").status_code == 403
