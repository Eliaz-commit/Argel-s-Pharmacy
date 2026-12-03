"""Read-only views of the records: alerts, staff activity, summaries and CSV exports."""
import csv
import io
from datetime import date, timedelta

from . import money, timeutil
from .db import get_setting


def expiry_lists(conn, today=None):
    """(expired, expiring_soon) batches that still have stock, each with days_left."""
    today = today or timeutil.today_ph()
    warn_days = int(get_setting(conn, "expiry_warn_days", 90))
    rows = conn.execute(
        """SELECT b.id, b.lot_no, b.expiry_date, i.id AS item_id, i.brand_name, i.strength_form, i.unit,
                  SUM(m.qty) AS qty
           FROM batch b JOIN item i ON i.id = b.item_id JOIN stock_movement m ON m.batch_id = b.id
           WHERE b.expiry_date IS NOT NULL AND b.expiry_date <= ?
           GROUP BY b.id HAVING SUM(m.qty) > 0
           ORDER BY b.expiry_date, i.brand_name COLLATE NOCASE""",
        ((today + timedelta(days=warn_days)).isoformat(),)).fetchall()
    expired, expiring = [], []
    for r in rows:
        row = {**dict(r), "days_left": (date.fromisoformat(r["expiry_date"]) - today).days}
        (expired if row["days_left"] < 0 else expiring).append(row)
    return expired, expiring


def low_stock(conn):
    """Active items at or below their reorder level."""
    return conn.execute(
        """SELECT i.*, COALESCE(SUM(m.qty), 0) AS qty
           FROM item i LEFT JOIN batch b ON b.item_id = i.id LEFT JOIN stock_movement m ON m.batch_id = b.id
           WHERE i.active = 1 AND i.reorder_level IS NOT NULL
           GROUP BY i.id HAVING COALESCE(SUM(m.qty), 0) <= i.reorder_level
           ORDER BY i.brand_name COLLATE NOCASE""").fetchall()


GROUPS = {"receive": "Received", "correction": "Received", "count": "Counted", "adjust": "Adjusted",
          "write_off": "Written off"}


def staff_day_activity(conn, day):
    """What each staff member did on one Philippine day: sales, voids and stock work."""
    start, end = timeutil.ph_day_bounds(day)
    people = {}

    def person(name):
        return people.setdefault(name, {"name": name, "sales": [], "sales_total": 0, "voided_sales": [],
                                        "voids_done": [], "stock": {g: [] for g in dict.fromkeys(GROUPS.values())}})

    for s in conn.execute("""SELECT s.*, u.name AS cashier FROM sale s JOIN user u ON u.id = s.cashier_id
                             WHERE s.sold_at >= ? AND s.sold_at < ? ORDER BY s.sold_at""", (start, end)):
        p = person(s["cashier"])
        if s["voided_at"]:
            p["voided_sales"].append(s)
        else:
            p["sales"].append(s)
            p["sales_total"] += s["total_centavos"]
    for s in conn.execute("""SELECT s.*, u.name AS voider FROM sale s JOIN user u ON u.id = s.voided_by
                             WHERE s.voided_at >= ? AND s.voided_at < ? ORDER BY s.voided_at""", (start, end)):
        person(s["voider"])["voids_done"].append(s)
    for m in conn.execute("""SELECT m.*, u.name AS user_name, b.lot_no, i.id AS item_id, i.brand_name, i.strength_form
                             FROM stock_movement m JOIN user u ON u.id = m.user_id JOIN batch b ON b.id = m.batch_id
                             JOIN item i ON i.id = b.item_id
                             WHERE m.at >= ? AND m.at < ? AND m.type NOT IN ('sale', 'void') ORDER BY m.at""",
                          (start, end)):
        person(m["user_name"])["stock"][GROUPS[m["type"]]].append(m)
    return sorted(people.values(), key=lambda p: p["name"].lower())


def _range(from_date, to_date):
    return timeutil.ph_day_bounds(from_date)[0], timeutil.ph_day_bounds(to_date)[1]


def sales_summary(conn, from_date, to_date):
    start, end = _range(from_date, to_date)
    done = conn.execute("""SELECT COUNT(*) AS n, COALESCE(SUM(total_centavos), 0) AS total FROM sale
                           WHERE sold_at >= ? AND sold_at < ? AND voided_at IS NULL""", (start, end)).fetchone()
    voids = conn.execute("""SELECT s.*, c.name AS cashier, v.name AS voided_by_name FROM sale s
                            JOIN user c ON c.id = s.cashier_id JOIN user v ON v.id = s.voided_by
                            WHERE s.sold_at >= ? AND s.sold_at < ? AND s.voided_at IS NOT NULL ORDER BY s.sold_at""",
                         (start, end)).fetchall()
    top = conn.execute("""SELECT i.id, i.brand_name, i.strength_form, SUM(l.qty) AS qty, SUM(l.line_total_centavos) AS amount
                          FROM sale_line l JOIN sale s ON s.id = l.sale_id JOIN item i ON i.id = l.item_id
                          WHERE s.sold_at >= ? AND s.sold_at < ? AND s.voided_at IS NULL
                          GROUP BY i.id ORDER BY qty DESC, amount DESC LIMIT 10""", (start, end)).fetchall()
    # Cash sales only, so the drawer should hold exactly the completed totals (cash in minus change given).
    return {"count": done["n"], "total": done["total"], "expected_cash": done["total"], "voids": voids, "top": top}


def _csv(header, rows):
    buf = io.StringIO()
    buf.write("\ufeff")  # so Excel reads ₱ and ñ correctly
    w = csv.writer(buf, lineterminator="\r\n")
    w.writerow(header)
    w.writerows(rows)
    return buf.getvalue()


def _label(brand, strength):
    return " ".join(x for x in (brand, strength) if x)


def sales_csv(conn, from_date, to_date):
    start, end = _range(from_date, to_date)
    rows = conn.execute(
        """SELECT s.id, s.sold_at, c.name AS cashier, i.brand_name, i.strength_form, i.generic_name, l.qty,
                  l.unit_price_centavos, l.line_total_centavos, s.voided_at, v.name AS voided_by, s.void_reason,
                  (SELECT group_concat(x, '; ') FROM (SELECT b.lot_no || ':' || (-m.qty) AS x FROM stock_movement m
                     JOIN batch b ON b.id = m.batch_id WHERE m.sale_line_id = l.id AND m.type = 'sale' ORDER BY m.id)) AS batches
           FROM sale_line l JOIN sale s ON s.id = l.sale_id JOIN user c ON c.id = s.cashier_id
           JOIN item i ON i.id = l.item_id LEFT JOIN user v ON v.id = s.voided_by
           WHERE s.sold_at >= ? AND s.sold_at < ? ORDER BY s.sold_at, l.id""", (start, end))
    return _csv(["sale_id", "sold_at", "cashier", "item", "generic", "qty", "unit_price", "line_total", "batches",
                 "status", "voided_by", "void_reason"],
                ([r["id"], timeutil.csv_time(r["sold_at"]), r["cashier"], _label(r["brand_name"], r["strength_form"]),
                  r["generic_name"], r["qty"], money.to_csv(r["unit_price_centavos"]), money.to_csv(r["line_total_centavos"]),
                  r["batches"] or "", "voided" if r["voided_at"] else "completed", r["voided_by"] or "",
                  r["void_reason"] or ""] for r in rows))


def stock_csv(conn):
    rows = conn.execute(
        """SELECT i.brand_name, i.strength_form, i.generic_name, i.barcode, i.price_centavos, b.lot_no, b.expiry_date,
                  SUM(m.qty) AS qty, r.received_at, ru.name AS received_by,
                  (SELECT u.name FROM stock_movement c JOIN user u ON u.id = c.user_id
                   WHERE c.batch_id = b.id AND c.type = 'count' ORDER BY c.id DESC LIMIT 1) AS counted_by,
                  (SELECT c.at FROM stock_movement c WHERE c.batch_id = b.id AND c.type = 'count'
                   ORDER BY c.id DESC LIMIT 1) AS counted_at
           FROM batch b JOIN item i ON i.id = b.item_id JOIN stock_movement m ON m.batch_id = b.id
           JOIN stock_receipt r ON r.id = b.receipt_id JOIN user ru ON ru.id = r.received_by
           GROUP BY b.id HAVING SUM(m.qty) <> 0
           ORDER BY i.brand_name COLLATE NOCASE, i.strength_form, b.expiry_date""")
    return _csv(["item", "generic", "barcode", "lot_no", "expiry_date", "qty_on_hand", "received_by", "received_at",
                 "last_counted_by", "last_counted_at", "price"],
                ([_label(r["brand_name"], r["strength_form"]), r["generic_name"], r["barcode"] or "", r["lot_no"],
                  r["expiry_date"] or "", r["qty"], r["received_by"], timeutil.csv_time(r["received_at"]),
                  r["counted_by"] or "", timeutil.csv_time(r["counted_at"]), money.to_csv(r["price_centavos"])]
                 for r in rows))


def expiry_csv(conn, today=None):
    expired, expiring = expiry_lists(conn, today)
    return _csv(["item", "lot_no", "expiry_date", "days_left", "qty_on_hand", "status"],
                ([_label(r["brand_name"], r["strength_form"]), r["lot_no"], r["expiry_date"], r["days_left"], r["qty"],
                  "expired" if r["days_left"] < 0 else "expiring"] for r in expired + expiring))
