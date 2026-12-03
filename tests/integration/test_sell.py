import pytest

from app import sales, stock
from tests.conftest import CSRF, batch_id, form


@pytest.fixture
def shop(conn, owner, make_user, make_item, receive):
    ana = make_user("Ana")
    bio = make_item("Biogesic", price=500, barcode="4800001", strength_form="500 mg tablet")
    receive(bio, lot="A", qty=30, expiry="2027-03-01", by=ana)
    receive(bio, lot="B", qty=50, expiry="2027-12-01", by=ana)
    return ana, bio


def sell(client, lines, cash, **kw):
    return client.post("/sell/complete", json={"lines": lines, "cash": cash, **kw}, headers={"X-CSRF-Token": CSRF})


def test_sale_takes_earliest_batch_and_records_price(login, conn, shop):
    ana, bio = shop
    r = sell(login(ana), [{"item_id": bio, "qty": 35}], "200")
    assert r.status_code == 200, r.json
    assert r.json["change"] == "₱25.00"
    sale = conn.execute("SELECT * FROM sale").fetchone()
    assert (sale["total_centavos"], sale["cash_received_centavos"], sale["change_centavos"]) == (17500, 20000, 2500)
    line = conn.execute("SELECT * FROM sale_line").fetchone()
    assert (line["qty"], line["unit_price_centavos"], line["line_total_centavos"]) == (35, 500, 17500)
    assert stock.batch_qty(conn, batch_id(conn, bio, "A")) == 0
    assert stock.batch_qty(conn, batch_id(conn, bio, "B")) == 45
    detail = login(ana).get(f"/sales/{sale['id']}").data
    assert b"A: 30" in detail and b"B: 5" in detail


def test_short_cash_refused(login, conn, shop):
    ana, bio = shop
    r = sell(login(ana), [{"item_id": bio, "qty": 4}], "0")
    assert r.status_code == 400 and r.json["errors"] == ["Cash is ₱20.00 short."]
    assert conn.execute("SELECT COUNT(*) FROM sale").fetchone()[0] == 0


def test_bad_cash_text_refused(login, shop):
    ana, bio = shop
    r = sell(login(ana), [{"item_id": bio, "qty": 1}], "abc")
    assert r.status_code == 400 and "Cash received" in r.json["errors"][0]


def test_rx_needs_confirmation(login, conn, shop, make_item, receive):
    ana, _ = shop
    amox = make_item("Amoxil", price=1200, rx_required=1)
    receive(amox, lot="L1", qty=10, by=ana)
    c = login(ana)
    r = sell(c, [{"item_id": amox, "qty": 1}], "20")
    assert r.status_code == 400 and r.json["errors"] == ["Please confirm you checked the prescription."]
    assert sell(c, [{"item_id": amox, "qty": 1}], "20", rx_confirmed=True).status_code == 200
    assert conn.execute("SELECT rx_confirmed FROM sale").fetchone()[0] == 1


def test_oversell_needs_owner_override(login, conn, shop, owner):
    ana, bio = shop
    c = login(ana)
    r = sell(c, [{"item_id": bio, "qty": 81}], "1000")
    assert r.status_code == 400 and r.json["needs_override"]
    assert "Only 80 left of Biogesic 500 mg tablet" in r.json["errors"][0]
    r = sell(c, [{"item_id": bio, "qty": 81}], "1000", override={"owner_id": owner, "pin": "9999", "reason": "count is off"})
    assert r.status_code == 200, r.json
    moves = conn.execute("SELECT * FROM stock_movement WHERE type='sale' AND override_by IS NOT NULL").fetchall()
    assert moves and all(m["override_by"] == owner and m["reason"] == "count is off" for m in moves)
    assert stock.batch_qty(conn, batch_id(conn, bio, "A")) == -1  # below zero on the earliest batch


def test_wrong_override_pin_counts_toward_lock(login, conn, shop, owner):
    ana, bio = shop
    r = sell(login(ana), [{"item_id": bio, "qty": 81}], "1000", override={"owner_id": owner, "pin": "0000", "reason": "x"})
    assert r.status_code == 400 and "Wrong PIN" in r.json["errors"][0]
    assert conn.execute("SELECT failed_attempts FROM user WHERE id=?", (owner,)).fetchone()[0] == 1


def test_expired_stock_blocked(login, conn, owner, make_user, make_item, receive):
    ana = make_user("Ana")
    old = make_item("Amoxil", price=1200)
    receive(old, lot="L22", qty=5, expiry="2026-01-01", by=ana)
    r = sell(login(ana), [{"item_id": old, "qty": 1}], "20")
    assert r.status_code == 400 and "batch L22 expired on 1 Jan 2026" in r.json["errors"][0]


def test_sale_is_all_or_nothing(login, conn, shop, make_item, receive, monkeypatch):
    ana, bio = shop
    other = make_item("Neozep", price=700)
    receive(other, lot="N1", qty=5, by=ana)
    real, calls = stock.add_movement, []

    def flaky(*a, **kw):
        calls.append(1)
        if len(calls) == 2:
            raise RuntimeError("power cut")
        return real(*a, **kw)

    monkeypatch.setattr(stock, "add_movement", flaky)
    with pytest.raises(RuntimeError):
        sales.complete_sale(conn, ana, [{"item_id": bio, "qty": 1}, {"item_id": other, "qty": 1}], 5000, False)
    for table in ("sale", "sale_line"):
        assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM stock_movement WHERE type='sale'").fetchone()[0] == 0


def test_void_restores_same_batches_once(login, conn, shop, owner):
    ana, bio = shop
    sale_id = sell(login(ana), [{"item_id": bio, "qty": 35}], "200").json["sale_id"]
    assert login(ana).post(f"/sales/{sale_id}/void", data=form(confirmed="1", reason="x")).status_code == 403
    c = login(owner)
    assert c.post(f"/sales/{sale_id}/void", data=form(confirmed="1", reason="")).status_code == 400
    assert c.post(f"/sales/{sale_id}/void", data=form(confirmed="1", reason="wrong item")).status_code == 302
    assert stock.batch_qty(conn, batch_id(conn, bio, "A")) == 30
    assert stock.batch_qty(conn, batch_id(conn, bio, "B")) == 50
    sale = conn.execute("SELECT * FROM sale WHERE id=?", (sale_id,)).fetchone()
    assert sale["voided_by"] == owner and sale["void_reason"] == "wrong item" and sale["voided_at"]
    r = c.post(f"/sales/{sale_id}/void", data=form(confirmed="1", reason="again"))
    assert r.status_code == 400 and b"already voided" in r.data
    assert b"Voided by Tito" in c.get(f"/sales/{sale_id}").data


def test_ledger_matches_after_sequence(login, conn, shop, owner):
    ana, bio = shop
    c = login(ana)
    ids = [sell(c, [{"item_id": bio, "qty": n}], "1000").json["sale_id"] for n in (3, 30, 7)]
    sales.void_sale(conn, ids[1], owner, "mistake")
    for b in conn.execute("SELECT id FROM batch").fetchall():
        assert stock.batch_qty(conn, b["id"]) == conn.execute(
            "SELECT SUM(qty) FROM stock_movement WHERE batch_id=?", (b["id"],)).fetchone()[0]
    assert stock.item_qty(conn, bio) == 80 - 3 - 7


def test_lookup_barcode_first_and_slip(login, shop, conn):
    ana, bio = shop
    c = login(ana)
    rows = c.get("/sell/lookup?q=4800001").json
    assert rows[0]["id"] == bio and rows[0]["barcode_match"] and rows[0]["available"] == 80
    sale_id = sell(c, [{"item_id": bio, "qty": 2}], "10").json["sale_id"]
    slip = c.get(f"/sales/{sale_id}/slip").data
    assert b"Biogesic" in slip and b"\xe2\x82\xb110.00" in slip and b"not an official receipt" in slip
    assert b"latest sales" in c.get("/").data
