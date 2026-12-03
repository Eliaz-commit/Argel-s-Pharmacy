from werkzeug.datastructures import MultiDict

from app import stock
from tests.conftest import CSRF, batch_id


def receive_form(lines, **extra):
    data = MultiDict([("csrf", CSRF), *extra.items()])
    for item, lot, expiry, qty in lines:
        for k, v in (("item", item), ("lot", lot), ("expiry", expiry), ("qty", qty), ("cost", "")):
            data.add(k, v)
    return data


def test_receive_two_lines_shows_who_received(login, conn, make_user, make_item):
    ben = make_user("Ben")
    bio = make_item("Biogesic", strength_form="500 mg tablet", barcode="4800001")
    neo = make_item("Neozep")
    c = login(ben)
    r = c.post("/receive", data=receive_form([(f"Biogesic 500 mg tablet [#{bio}]", "A123", "2027-06-30", "50"),
                                              ("4800001", "B9", "2028-01-31", "5"),  # scanned barcode
                                              ("neozep", "N1", "2027-01-01", "12")], supplier="Zuellig"))
    assert r.status_code == 302, r.data
    assert stock.item_qty(conn, bio) == 55 and stock.item_qty(conn, neo) == 12
    receipt = conn.execute("SELECT * FROM stock_receipt").fetchone()
    assert receipt["received_by"] == ben and receipt["supplier"] == "Zuellig"
    page = c.get(f"/items/{bio}").data
    assert b"A123" in page and b"Ben" in page and b"Received" in page


def test_past_expiry_needs_confirmation(login, conn, make_user, make_item):
    ben = make_user("Ben")
    bio = make_item("Biogesic")
    c = login(ben)
    lines = [(f"Biogesic [#{bio}]", "OLD", "2020-01-01", "5")]
    r = c.post("/receive", data=receive_form(lines))
    assert r.status_code == 400 and b"already passed" in r.data and b"Save anyway" in r.data
    assert stock.item_qty(conn, bio) == 0
    assert c.post("/receive", data=receive_form(lines, confirm_past="1")).status_code == 302
    assert stock.item_qty(conn, bio) == 5


def test_missing_expiry_and_unknown_item_refused(login, conn, make_user, make_item):
    ben = make_user("Ben")
    bio = make_item("Biogesic")
    c = login(ben)
    r = c.post("/receive", data=receive_form([(f"Biogesic [#{bio}]", "A", "", "5")]))
    assert r.status_code == 400 and b"enter the expiry date" in r.data
    r = c.post("/receive", data=receive_form([("Mystery pill", "A", "2027-01-01", "5")]))
    assert r.status_code == 400 and b"pick the item from the list" in r.data
    assert conn.execute("SELECT COUNT(*) FROM stock_receipt").fetchone()[0] == 0


def test_correction_keeps_original(login, conn, make_user, make_item, receive):
    ben = make_user("Ben")
    bio = make_item("Biogesic")
    receipt = receive(bio, lot="A", qty=50, by=ben)
    move = conn.execute("SELECT id FROM stock_movement WHERE type='receive'").fetchone()[0]
    c = login(ben)
    r = c.post(f"/receipts/{receipt}/correct", data={"csrf": CSRF, "movement_id": move, "qty": "45", "reason": "box short"})
    assert r.status_code == 302
    assert stock.batch_qty(conn, batch_id(conn, bio, "A")) == 45
    rows = conn.execute("SELECT type, qty, corrects_id, reason FROM stock_movement ORDER BY id").fetchall()
    assert [tuple(r) for r in rows] == [("receive", 50, None, ""), ("correction", -5, move, "box short")]
    page = c.get(f"/items/{bio}").data
    assert b"Delivery corrected" in page and b"box short" in page
    r = c.post(f"/receipts/{receipt}/correct", data={"csrf": CSRF, "movement_id": move, "qty": "45", "reason": "x"})
    assert r.status_code == 400 and b"Nothing to correct" in r.data
