from app import stock
from tests.conftest import batch_id, form


def test_count_records_difference_and_name(login, conn, owner, make_user, make_item, receive):
    ana = make_user("Ana")
    bio = make_item("Biogesic")
    receive(bio, lot="B", qty=30, by=owner)
    b = batch_id(conn, bio, "B")
    c = login(ana)
    r = c.post("/count", data=form(item=bio, batch=b, counted="28", reason=""))
    assert r.status_code == 400 and b"Please give a reason" in r.data
    r = c.post("/count", data=form(item=bio, batch=b, counted="28", reason="Damaged", note="wet box"))
    assert r.status_code == 302
    assert stock.batch_qty(conn, b) == 28
    m = conn.execute("SELECT * FROM stock_movement WHERE type='count'").fetchone()
    assert (m["qty"], m["counted_qty"], m["reason"], m["user_id"]) == (-2, 28, "Damaged wet box", ana)
    page = c.get(f"/items/{bio}").data.decode()
    assert "Last counted by <strong>Ana</strong>" in page


def test_matching_count_still_records_who_counted(login, conn, owner, make_user, make_item, receive):
    ben = make_user("Ben")
    bio = make_item("Biogesic")
    receive(bio, lot="B", qty=30, by=owner)
    c = login(ben)
    assert c.post("/count", data=form(item=bio, batch=batch_id(conn, bio, "B"), counted="30")).status_code == 302
    assert stock.last_counted(conn, bio)["name"] == "Ben"
    assert stock.item_qty(conn, bio) == 30
    assert "Ben," in login(owner).get("/owner/stock?q=Biogesic").data.decode()


def test_count_rejects_bad_numbers(login, conn, owner, make_item, receive):
    bio = make_item("Biogesic")
    receive(bio, lot="B", qty=30, by=owner)
    c = login(owner)
    for bad in ("", "-1", "2.5", "abc"):
        r = c.post("/count", data=form(item=bio, batch=batch_id(conn, bio, "B"), counted=bad, reason="Lost"))
        assert r.status_code == 400, bad
    assert stock.item_qty(conn, bio) == 30
