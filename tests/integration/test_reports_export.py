import csv
import io
from datetime import timedelta

import pytest

from app import reports, sales, stock, timeutil
from tests.conftest import batch_id


def read_csv(body):
    assert body.startswith("﻿")
    return list(csv.reader(io.StringIO(body[1:])))


@pytest.fixture
def day(conn, owner, make_user, make_item, receive):
    ana = make_user("Ana")
    bio = make_item("Biogesic", price=500, strength_form="500 mg tablet", generic_name="Paracetamol")
    neo = make_item("Neozep", price=1250)
    receive(bio, lot="A123", qty=3, expiry="2030-01-01", by=ana)
    receive(bio, lot="B456", qty=10, expiry="2031-01-01", by=ana)
    receive(neo, lot="N1", qty=10, expiry=(timeutil.today_ph() + timedelta(days=10)).isoformat(), by=ana)
    s1 = sales.complete_sale(conn, ana, [{"item_id": bio, "qty": 4}], 2000, False)
    s2 = sales.complete_sale(conn, ana, [{"item_id": neo, "qty": 1}], 1250, False)
    s3 = sales.complete_sale(conn, ana, [{"item_id": neo, "qty": 2}], 2500, False)
    sales.void_sale(conn, s3, owner, "wrong item")
    stock.record_count(conn, ana, batch_id(conn, neo, "N1"), 9)
    return ana, bio, neo, (s1, s2, s3)


def test_summary_excludes_voids(conn, day):
    s = reports.sales_summary(conn, timeutil.today_ph(), timeutil.today_ph())
    assert (s["count"], s["total"], s["expected_cash"]) == (2, 3250, 3250)
    assert [v["void_reason"] for v in s["voids"]] == ["wrong item"]
    assert [(t["brand_name"], t["qty"]) for t in s["top"]] == [("Biogesic", 4), ("Neozep", 1)]


def test_sales_csv(conn, day):
    rows = read_csv(reports.sales_csv(conn, timeutil.today_ph(), timeutil.today_ph()))
    assert rows[0] == ["sale_id", "sold_at", "cashier", "item", "generic", "qty", "unit_price", "line_total", "batches",
                       "status", "voided_by", "void_reason"]
    first = rows[1]
    assert first[2:10] == ["Ana", "Biogesic 500 mg tablet", "Paracetamol", "4", "5.00", "20.00", "A123:3; B456:1",
                           "completed"]
    assert rows[3][9:] == ["voided", "Tito", "wrong item"]
    assert len(rows[1][1]) == len("2026-12-03 14:05")


def test_stock_and_expiry_csv(conn, day):
    rows = read_csv(reports.stock_csv(conn))
    assert rows[0] == ["item", "generic", "barcode", "lot_no", "expiry_date", "qty_on_hand", "received_by",
                       "received_at", "last_counted_by", "last_counted_at", "price"]
    by_lot = {r[3]: r for r in rows[1:]}
    assert "A123" not in by_lot  # sold out
    assert by_lot["B456"][5] == "9" and by_lot["B456"][6] == "Ana" and by_lot["B456"][10] == "5.00"
    assert by_lot["N1"][8] == "Ana" and by_lot["N1"][10] == "12.50"
    rows = read_csv(reports.expiry_csv(conn))
    assert rows[0] == ["item", "lot_no", "expiry_date", "days_left", "qty_on_hand", "status"]
    assert rows[1][1] == "N1" and rows[1][3] == "10" and rows[1][5] == "expiring"


def test_summary_and_export_pages(login, owner, make_user, day):
    c = login(owner)
    page = c.get("/reports/summary").data.decode()
    assert "₱32.50" in page and "wrong item" in page
    r = c.get("/export/sales.csv")
    assert r.mimetype == "text/csv" and "attachment" in r.headers["Content-Disposition"]
    assert r.data.startswith("﻿".encode())
    assert c.get("/export/nope.csv").status_code == 404
    ana = login(make_user("Rosa"))
    assert ana.get("/reports/summary").status_code == 403
    assert ana.get("/export/stock.csv").status_code == 403
