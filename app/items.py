"""Items and prices: search and validation shared by the items pages and the sell screen."""
from . import money, timeutil
from .db import tx


class ItemError(Exception):
    pass


class StaleItemError(ItemError):
    pass


def label(item):
    return " ".join(x for x in (item["brand_name"], item["strength_form"]) if x)


def _like(q):
    return "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def search_items(conn, q="", active_only=True, limit=30, today=None):
    """Exact barcode match first, then brand/generic name contains q. Each row has qty (all stock)
    and available (stock in batches that have not expired)."""
    q = (q or "").strip()
    today = (today or timeutil.today_ph()).isoformat()
    return conn.execute(
        r"""WITH hits AS (
              SELECT id FROM item
              WHERE (:active_only = 0 OR active = 1)
                AND (:q = '' OR barcode = :q OR brand_name LIKE :like ESCAPE '\'
                     OR generic_name LIKE :like ESCAPE '\' OR strength_form LIKE :like ESCAPE '\')
              ORDER BY (barcode IS :q) DESC, brand_name COLLATE NOCASE, strength_form
              LIMIT :limit)
            SELECT i.*,
              COALESCE((SELECT SUM(m.qty) FROM stock_movement m JOIN batch b ON b.id = m.batch_id
                        WHERE b.item_id = i.id), 0) AS qty,
              COALESCE((SELECT SUM(m.qty) FROM stock_movement m JOIN batch b ON b.id = m.batch_id
                        WHERE b.item_id = i.id AND (b.expiry_date IS NULL OR b.expiry_date >= :today)), 0) AS available
            FROM hits JOIN item i ON i.id = hits.id
            ORDER BY (i.barcode IS :q) DESC, i.brand_name COLLATE NOCASE, i.strength_form""",
        {"q": q, "like": _like(q), "active_only": int(active_only), "limit": limit, "today": today}).fetchall()


def _validate(form):
    v = {
        "brand_name": (form.get("brand_name") or "").strip(),
        "generic_name": (form.get("generic_name") or "").strip(),
        "strength_form": (form.get("strength_form") or "").strip(),
        "unit": (form.get("unit") or "").strip(),
        "barcode": (form.get("barcode") or "").strip() or None,
        "rx_required": 1 if form.get("rx_required") else 0,
        "has_expiry": 1 if form.get("has_expiry") else 0,
    }
    if not v["brand_name"]:
        raise ItemError("Please enter the item name.")
    try:
        v["price_centavos"] = money.parse_pesos(form.get("price"))
    except ValueError as e:
        raise ItemError(f"Price: {e}") from None
    if v["price_centavos"] <= 0:
        raise ItemError("The price must be more than ₱0.00.")
    level = (form.get("reorder_level") or "").strip()
    if level and not level.isdigit():
        raise ItemError("Reorder level must be a whole number, like 20, or left blank.")
    v["reorder_level"] = int(level) if level else None
    return v


def _check_barcode(conn, barcode, item_id=None):
    if barcode:
        other = conn.execute("SELECT * FROM item WHERE barcode=? AND id IS NOT ?", (barcode, item_id)).fetchone()
        if other:
            raise ItemError(f"Barcode {barcode} is already used by {label(other)}.")


def create_item(conn, user_id, form):
    v = _validate(form)
    with tx(conn):
        _check_barcode(conn, v["barcode"])
        v.update(updated_at=timeutil.now_iso(), updated_by=user_id)
        return conn.execute(f"INSERT INTO item({', '.join(v)}) VALUES ({', '.join('?' * len(v))})",
                            tuple(v.values())).lastrowid


def update_item(conn, user_id, item_id, form):
    v = _validate(form)
    with tx(conn):
        current = conn.execute("SELECT * FROM item WHERE id=?", (item_id,)).fetchone()
        if not current:
            raise ItemError("That item no longer exists.")
        if str(current["version"]) != str(form.get("version")):
            raise StaleItemError("Someone else changed this item while you were editing. The latest details are "
                                 "shown below. Please make your change again.")
        _check_barcode(conn, v["barcode"], item_id)
        v.update(updated_at=timeutil.now_iso(), updated_by=user_id)
        conn.execute(f"UPDATE item SET {', '.join(k + '=?' for k in v)}, version=version+1 WHERE id=?",
                     (*v.values(), item_id))


def set_active(conn, user_id, item_id, active):
    conn.execute("UPDATE item SET active=?, updated_at=?, updated_by=?, version=version+1 WHERE id=?",
                 (int(active), timeutil.now_iso(), user_id, item_id))
