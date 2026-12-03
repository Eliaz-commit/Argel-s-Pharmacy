"""Stock is never stored: a batch's quantity is the sum of its movements (constitution I)."""
from datetime import date

from . import timeutil
from .db import tx

TYPES = ("receive", "sale", "void", "count", "adjust", "write_off", "correction")
TYPE_LABELS = {"receive": "Received", "sale": "Sold", "void": "Sale voided (put back)", "count": "Counted",
               "adjust": "Adjusted", "write_off": "Written off", "correction": "Delivery corrected"}
SIGN = {"receive": 1, "sale": -1, "void": 1, "write_off": -1}
NEEDS_REASON = ("count", "adjust", "write_off", "correction", "void")


class StockError(Exception):
    pass


def add_movement(conn, *, batch_id, type, qty, user_id, reason="", receipt_id=None, sale_line_id=None,
                 corrects_id=None, override_by=None, counted_qty=None):
    reason = (reason or "").strip()
    if type not in TYPES:
        raise StockError(f"Unknown stock change type: {type}.")
    if not batch_id:
        raise StockError("Pick a batch.")
    if type in SIGN and qty * SIGN[type] <= 0:
        raise StockError(f"A {type.replace('_', '-')} must {'add' if SIGN[type] > 0 else 'remove'} stock.")
    if type in ("adjust", "correction") and qty == 0:
        raise StockError("The change cannot be zero.")
    if type in NEEDS_REASON and not reason and not (type == "count" and qty == 0):
        raise StockError("Please give a reason.")
    if override_by and not reason:
        raise StockError("Please give a reason for the owner's approval.")
    cur = conn.execute(
        """INSERT INTO stock_movement(batch_id, type, qty, at, user_id, reason, receipt_id, sale_line_id,
                                      corrects_id, override_by, counted_qty)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (batch_id, type, qty, timeutil.now_iso(), user_id, reason, receipt_id, sale_line_id,
         corrects_id, override_by, counted_qty))
    return cur.lastrowid


def batch_qty(conn, batch_id):
    return conn.execute("SELECT COALESCE(SUM(qty), 0) FROM stock_movement WHERE batch_id=?",
                        (batch_id,)).fetchone()[0]


def item_qty(conn, item_id):
    return conn.execute("""SELECT COALESCE(SUM(m.qty), 0) FROM stock_movement m JOIN batch b ON b.id=m.batch_id
                           WHERE b.item_id=?""", (item_id,)).fetchone()[0]


def item_batches(conn, item_id):
    """Batches with quantity and who received them, earliest expiry first (no-expiry last)."""
    return conn.execute(
        """SELECT b.*, COALESCE((SELECT SUM(qty) FROM stock_movement m WHERE m.batch_id=b.id), 0) AS qty,
                  r.received_at, u.name AS received_by_name
           FROM batch b JOIN stock_receipt r ON r.id=b.receipt_id JOIN user u ON u.id=r.received_by
           WHERE b.item_id=? ORDER BY b.expiry_date IS NULL, b.expiry_date, b.id""", (item_id,)).fetchall()


def item_history(conn, item_id, limit=200):
    """Every stock change for an item, newest first, with who made it."""
    return conn.execute(
        """SELECT m.*, u.name AS user_name, b.lot_no, l.sale_id, o.name AS override_name
           FROM stock_movement m JOIN batch b ON b.id = m.batch_id JOIN user u ON u.id = m.user_id
           LEFT JOIN sale_line l ON l.id = m.sale_line_id LEFT JOIN user o ON o.id = m.override_by
           WHERE b.item_id=? ORDER BY m.id DESC LIMIT ?""", (item_id, limit)).fetchall()


def last_counted(conn, item_id):
    """(name, at) of the latest stock count of any batch of the item, or None."""
    return conn.execute("""SELECT u.name, m.at FROM stock_movement m JOIN batch b ON b.id = m.batch_id
                           JOIN user u ON u.id = m.user_id WHERE b.item_id=? AND m.type='count'
                           ORDER BY m.id DESC LIMIT 1""", (item_id,)).fetchone()


def record_count(conn, user_id, batch_id, counted_qty, reason=""):
    """Staff counted the shelf: record the difference (may be 0) so stock matches the count."""
    if not isinstance(counted_qty, int) or counted_qty < 0:
        raise StockError("The counted quantity must be a whole number, 0 or more.")
    with tx(conn):
        diff = counted_qty - batch_qty(conn, batch_id)
        if diff and not (reason or "").strip():
            raise StockError(f"The count is {'+' if diff > 0 else ''}{diff} different from the system. Please give a reason.")
        return add_movement(conn, batch_id=batch_id, type="count", qty=diff, user_id=user_id, reason=reason,
                            counted_qty=counted_qty)


def write_off(conn, owner_id, batch_id, qty, reason):
    """Remove stock that cannot be sold (expired, damaged), with a reason."""
    if not isinstance(qty, int) or qty <= 0:
        raise StockError("The quantity to write off must be a whole number above 0.")
    with tx(conn):
        have = batch_qty(conn, batch_id)
        if qty > have:
            raise StockError(f"This batch only has {have}. You cannot write off more than that.")
        return add_movement(conn, batch_id=batch_id, type="write_off", qty=-qty, user_id=owner_id, reason=reason)


def receipt_lines(conn, receipt_id):
    """The lines of one delivery, each with its current quantity after corrections."""
    return conn.execute(
        """SELECT m.id, m.qty AS received_qty, b.lot_no, b.expiry_date, i.brand_name, i.strength_form, i.id AS item_id,
                  m.qty + COALESCE((SELECT SUM(c.qty) FROM stock_movement c WHERE c.corrects_id = m.id), 0) AS current_qty
           FROM stock_movement m JOIN batch b ON b.id = m.batch_id JOIN item i ON i.id = b.item_id
           WHERE m.receipt_id=? AND m.type='receive' ORDER BY m.id""", (receipt_id,)).fetchall()


def correct_receipt_line(conn, user_id, movement_id, new_qty, reason):
    """Fix a delivery line's quantity with a new correction row; the original stays in the history."""
    if not isinstance(new_qty, int) or new_qty < 0:
        raise StockError("The correct quantity must be a whole number, 0 or more.")
    with tx(conn):
        m = conn.execute("SELECT * FROM stock_movement WHERE id=? AND type='receive'", (movement_id,)).fetchone()
        if not m:
            raise StockError("That delivery line does not exist.")
        current = m["qty"] + conn.execute("SELECT COALESCE(SUM(qty), 0) FROM stock_movement WHERE corrects_id=?",
                                          (movement_id,)).fetchone()[0]
        diff = new_qty - current
        if diff == 0:
            raise StockError(f"The quantity is already {current}. Nothing to correct.")
        if batch_qty(conn, m["batch_id"]) + diff < 0:
            raise StockError("Some of this batch has already been sold, so the quantity cannot go that low. "
                             "Do a stock count instead.")
        return add_movement(conn, batch_id=m["batch_id"], type="correction", qty=diff, user_id=user_id,
                            reason=reason, receipt_id=m["receipt_id"], corrects_id=movement_id)


def allocate_fefo(conn, item_id, qty, today, allow_override=False):
    """Split qty across batches, earliest expiry first (FEFO). Returns (allocations, problem):
    allocations is [(batch_id, qty)]; problem is None, or {"available": n, "expired": first expired batch}
    when the non-expired stock cannot cover qty. With allow_override, expired batches are used next and
    any remainder goes on the earliest non-expired batch (stock goes below zero, recorded as an override)."""
    today = today.isoformat()
    batches = item_batches(conn, item_id)
    good = [b for b in batches if b["expiry_date"] is None or b["expiry_date"] >= today]
    expired = [b for b in batches if b["expiry_date"] is not None and b["expiry_date"] < today]
    alloc = {}
    remaining = qty

    def take(pool):
        nonlocal remaining
        for b in pool:
            n = min(remaining, max(b["qty"], 0))
            if n > 0:
                alloc[b["id"]] = alloc.get(b["id"], 0) + n
                remaining -= n

    take(good)
    problem = None
    if remaining:
        problem = {"available": qty - remaining,
                   "expired": next((b for b in expired if b["qty"] > 0), None),
                   "no_batches": not batches}
        if allow_override and batches:
            take(expired)
            if remaining:
                target = (good or batches)[0]["id"]
                alloc[target] = alloc.get(target, 0) + remaining
                remaining = 0
    return list(alloc.items()), problem


def _parse_date(value, label):
    try:
        return date.fromisoformat(str(value).strip()).isoformat()
    except ValueError:
        raise StockError(f"{label}: the expiry date is not a valid date.") from None


def receive(conn, user_id, lines, supplier="", note=""):
    """Record one delivery. Each line: item_id, lot_no, expiry_date, qty, optional unit_cost_centavos."""
    if not lines:
        raise StockError("Add at least one item to receive.")
    with tx(conn):
        receipt_id = conn.execute(
            "INSERT INTO stock_receipt(received_at, received_by, supplier, note) VALUES (?, ?, ?, ?)",
            (timeutil.now_iso(), user_id, (supplier or "").strip(), (note or "").strip())).lastrowid
        for line in lines:
            item = conn.execute("SELECT * FROM item WHERE id=?", (line.get("item_id"),)).fetchone()
            if not item:
                raise StockError("Pick an item for every line.")
            label = item["brand_name"]
            lot = (line.get("lot_no") or "").strip()
            if not lot:
                raise StockError(f"{label}: enter the batch/lot number.")
            qty = line.get("qty")
            if not isinstance(qty, int) or qty <= 0:
                raise StockError(f"{label}: the quantity must be a whole number above 0.")
            expiry = None
            if item["has_expiry"]:
                if not line.get("expiry_date"):
                    raise StockError(f"{label}: enter the expiry date.")
                expiry = _parse_date(line["expiry_date"], label)
            existing = conn.execute("SELECT * FROM batch WHERE item_id=? AND lot_no=?", (item["id"], lot)).fetchone()
            if existing:
                if existing["expiry_date"] != expiry:
                    raise StockError(f"{label}: batch {lot} is already recorded with expiry "
                                     f"{existing['expiry_date'] or 'none'}. Check the lot number or the date.")
                batch_id = existing["id"]
            else:
                batch_id = conn.execute(
                    "INSERT INTO batch(item_id, lot_no, expiry_date, receipt_id, unit_cost_centavos) VALUES (?, ?, ?, ?, ?)",
                    (item["id"], lot, expiry, receipt_id, line.get("unit_cost_centavos"))).lastrowid
            add_movement(conn, batch_id=batch_id, type="receive", qty=qty, user_id=user_id, receipt_id=receipt_id)
    return receipt_id
