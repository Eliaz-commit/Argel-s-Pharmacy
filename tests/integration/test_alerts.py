from datetime import timedelta

from app import reports, stock, timeutil
from tests.conftest import batch_id, form


def days(n):
    return (timeutil.today_ph() + timedelta(days=n)).isoformat()


def test_expiry_and_low_stock_lists(login, conn, owner, make_item, receive):
    bio = make_item("Biogesic", reorder_level=20)
    amox = make_item("Amoxil")
    cotton = make_item("Cotton", has_expiry=0)
    receive(bio, lot="SOON", qty=15, expiry=days(30))
    receive(amox, lot="LATER", qty=50, expiry=days(200))
    receive(amox, lot="OLD", qty=4, expiry=days(-7))
    receive(amox, lot="GONE", qty=2, expiry=days(-3))
    receive(cotton, lot="C", qty=5)
    stock.write_off(conn, owner, batch_id(conn, amox, "GONE"), 2, "expired")  # empty batches are not listed

    expired, expiring = reports.expiry_lists(conn)
    assert [(r["lot_no"], r["days_left"]) for r in expired] == [("OLD", -7)]
    assert [(r["lot_no"], r["days_left"]) for r in expiring] == [("SOON", 30)]
    assert [i["brand_name"] for i in reports.low_stock(conn)] == ["Biogesic"]

    page = login(owner).get("/alerts").data
    assert b"OLD" in page and b"SOON" in page and b"LATER" not in page and b"Cotton" not in page


def test_write_off_is_owner_only_with_reason_and_confirmation(login, conn, owner, make_user, make_item, receive):
    amox = make_item("Amoxil")
    receive(amox, lot="OLD", qty=4, expiry=days(-7))
    b = batch_id(conn, amox, "OLD")
    assert login(make_user("Ana")).get(f"/write-off?batch={b}").status_code == 403
    c = login(owner)
    assert c.post("/write-off", data=form(batch=b, qty="4", reason="")).status_code == 400
    r = c.post("/write-off", data=form(batch=b, qty="4", reason="expired"))
    assert b"Write off this stock?" in r.data and stock.batch_qty(conn, b) == 4  # confirm page, nothing changed yet
    r = c.post("/write-off", data=form(batch=b, qty="9", reason="expired", confirmed="1"))
    assert r.status_code == 400 and b"only has 4" in r.data
    assert c.post("/write-off", data=form(batch=b, qty="4", reason="expired", confirmed="1")).status_code == 302
    assert stock.batch_qty(conn, b) == 0
    m = conn.execute("SELECT * FROM stock_movement WHERE type='write_off'").fetchone()
    assert (m["qty"], m["user_id"], m["reason"]) == (-4, owner, "expired")
