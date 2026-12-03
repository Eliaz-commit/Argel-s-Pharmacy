from datetime import date, datetime, timezone

import pytest

from app import reports, sales, stock, timeutil
from tests.conftest import batch_id

DAY = date(2026, 12, 7)  # a Monday


def at(monkeypatch, y, m, d, hh, mm):
    """Pretend the clock reads this Philippine time."""
    t = datetime(y, m, d, hh, mm, tzinfo=timeutil.PH).astimezone(timezone.utc)
    monkeypatch.setattr(timeutil, "utcnow", lambda: t)


@pytest.fixture
def monday(conn, owner, make_user, make_item, receive, monkeypatch):
    ana, ben = make_user("Ana"), make_user("Ben")
    bio = make_item("Biogesic", price=500)
    at(monkeypatch, 2026, 12, 7, 8, 0)
    receive(bio, lot="A", qty=100, expiry="2028-01-01", by=ben)
    at(monkeypatch, 2026, 12, 7, 9, 15)
    s1 = sales.complete_sale(conn, ana, [{"item_id": bio, "qty": 2}], 1000, False)
    at(monkeypatch, 2026, 12, 7, 23, 30)
    s2 = sales.complete_sale(conn, ana, [{"item_id": bio, "qty": 1}], 500, False)
    sales.complete_sale(conn, ben, [{"item_id": bio, "qty": 4}], 2000, False)
    at(monkeypatch, 2026, 12, 7, 23, 45)
    sales.void_sale(conn, s2, owner, "wrong item")
    stock.record_count(conn, ben, batch_id(conn, bio, "A"), 92, "damaged")
    at(monkeypatch, 2026, 12, 8, 0, 30)  # next day in Manila
    sales.complete_sale(conn, ana, [{"item_id": bio, "qty": 1}], 500, False)
    monkeypatch.undo()
    return ana, ben, bio


def test_day_activity_by_staff(conn, monday):
    people = {p["name"]: p for p in reports.staff_day_activity(conn, DAY)}
    assert set(people) == {"Ana", "Ben", "Tito"}
    ana, ben, tito = people["Ana"], people["Ben"], people["Tito"]
    assert (len(ana["sales"]), ana["sales_total"], len(ana["voided_sales"])) == (1, 1000, 1)
    assert (len(ben["sales"]), ben["sales_total"]) == (1, 2000)
    assert len(ben["stock"]["Received"]) == 1 and len(ben["stock"]["Counted"]) == 1
    assert ben["stock"]["Counted"][0]["qty"] == -2  # 100 - 2 - 1 - 4 + 1 (voided) = 94, counted 92
    assert len(tito["voids_done"]) == 1
    next_day = {p["name"]: p for p in reports.staff_day_activity(conn, date(2026, 12, 8))}
    assert len(next_day["Ana"]["sales"]) == 1  # the 00:30 sale


def test_owner_day_page(login, owner, monday):
    page = login(owner).get("/owner/day?date=2026-12-07").data.decode()
    assert "Monday, 7 Dec 2026" in page and "As of" in page
    for text in ("Ana", "Ben", "₱10.00", "₱20.00", "wrong item", "damaged", "Counted: 1", "Received: 1"):
        assert text in page, text
    assert "serviceWorker" in page


def test_owner_pages_are_owner_only(login, make_user, owner):
    c = login(make_user("Ana"))
    for path in ("/owner/day", "/owner/stock", "/owner/alerts"):
        assert c.get(path).status_code == 403, path


def test_owner_stock_and_alerts(login, owner, monday):
    c = login(owner)
    page = c.get("/owner/stock?q=bio").data.decode()
    assert "Received by Ben" in page and "Last counted" in page and "Ben," in page
    assert c.get("/owner/alerts").status_code == 200


def test_service_worker_is_public_and_scoped(client):
    r = client.get("/sw.js")
    assert r.status_code == 200 and r.mimetype == "application/javascript"
    assert b'startsWith("/owner/")' in r.data
