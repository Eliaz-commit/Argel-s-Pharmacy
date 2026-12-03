"""Completing and voiding sales. Each runs in one transaction: saved completely or not at all."""
from . import auth, stock, timeutil
from .auth import AuthError
from .db import tx
from .items import label
from .money import format_pesos


class SaleError(Exception):
    def __init__(self, messages, needs_override=False):
        super().__init__(" ".join(messages))
        self.messages = list(messages)
        self.needs_override = needs_override


def _merge(lines):
    qty = {}
    for line in lines or []:
        try:
            item_id, n = int(line["item_id"]), int(line["qty"])
        except (KeyError, TypeError, ValueError):
            raise SaleError(["One of the lines is not valid. Remove it and add the item again."]) from None
        if n <= 0:
            raise SaleError(["Quantities must be 1 or more."])
        qty[item_id] = qty.get(item_id, 0) + n
    return qty


def complete_sale(conn, cashier_id, lines, cash_received_centavos, rx_confirmed, override=None, today=None):
    """lines: [{"item_id", "qty"}]. override: {"owner_id", "pin", "reason"} approves selling
    expired stock or more than is on hand. Returns the new sale id or raises SaleError."""
    qty = _merge(lines)
    if not qty:
        raise SaleError(["Add at least one item to the sale."])
    today = today or timeutil.today_ph()

    owner_id, reason = None, ""
    if override:
        reason = (override.get("reason") or "").strip()
        if not reason:
            raise SaleError(["Please give a reason for the owner's approval."], needs_override=True)
        try:
            # Checked before the transaction so a wrong PIN still counts toward the owner's lock.
            owner_id = auth.check_owner_override(conn, int(override.get("owner_id") or 0), override.get("pin", ""))
        except (AuthError, ValueError) as e:
            raise SaleError([str(e)], needs_override=True) from None

    with tx(conn):
        errors, needs_override, rows = [], False, []
        for item_id, n in qty.items():
            item = conn.execute("SELECT * FROM item WHERE id=?", (item_id,)).fetchone()
            if not item or not item["active"]:
                errors.append("One of the items is no longer sold. Remove it from the sale.")
                continue
            allocations, problem = stock.allocate_fefo(conn, item_id, n, today, allow_override=owner_id is not None)
            if problem and (owner_id is None or problem["no_batches"]):
                needs_override = needs_override or not problem["no_batches"]
                if problem["no_batches"]:
                    errors.append(f"{label(item)} has no stock recorded. Receive it first.")
                elif problem["expired"] and problem["available"] == 0:
                    b = problem["expired"]
                    errors.append(f"{label(item)} batch {b['lot_no']} expired on {timeutil.fmt_date(b['expiry_date'])}. "
                                  "Ask the owner to approve, or remove it.")
                else:
                    errors.append(f"Only {problem['available']} left of {label(item)}. "
                                  "Ask the owner to approve selling more.")
                continue
            rows.append((item, n, allocations, problem is not None))

        total = sum(item["price_centavos"] * n for item, n, _, _ in rows)
        if any(item["rx_required"] for item, *_ in rows) and not rx_confirmed:
            errors.append("Please confirm you checked the prescription.")
        cash = int(cash_received_centavos or 0)
        if not errors and cash < total:
            errors.append(f"Cash is {format_pesos(total - cash)} short.")
        if errors:
            raise SaleError(errors, needs_override)

        sale_id = conn.execute(
            """INSERT INTO sale(sold_at, cashier_id, total_centavos, cash_received_centavos, change_centavos, rx_confirmed)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (timeutil.now_iso(), cashier_id, total, cash, cash - total, int(bool(rx_confirmed)))).lastrowid
        for item, n, allocations, overridden in rows:
            line_id = conn.execute(
                "INSERT INTO sale_line(sale_id, item_id, qty, unit_price_centavos, line_total_centavos) VALUES (?, ?, ?, ?, ?)",
                (sale_id, item["id"], n, item["price_centavos"], n * item["price_centavos"])).lastrowid
            for batch_id, q in allocations:
                stock.add_movement(conn, batch_id=batch_id, type="sale", qty=-q, user_id=cashier_id,
                                   sale_line_id=line_id, override_by=owner_id if overridden else None,
                                   reason=reason if overridden else "")
    return sale_id


def void_sale(conn, sale_id, owner_id, reason):
    reason = (reason or "").strip()
    if not reason:
        raise SaleError(["Please give a reason for the void."])
    with tx(conn):
        sale = conn.execute("SELECT * FROM sale WHERE id=?", (sale_id,)).fetchone()
        if not sale:
            raise SaleError(["That sale does not exist."])
        if sale["voided_at"]:
            raise SaleError(["This sale was already voided."])
        conn.execute("UPDATE sale SET voided_at=?, voided_by=?, void_reason=? WHERE id=?",
                     (timeutil.now_iso(), owner_id, reason, sale_id))
        moves = conn.execute("""SELECT m.* FROM stock_movement m JOIN sale_line l ON l.id = m.sale_line_id
                                WHERE l.sale_id=? AND m.type='sale' ORDER BY m.id""", (sale_id,)).fetchall()
        for m in moves:
            stock.add_movement(conn, batch_id=m["batch_id"], type="void", qty=-m["qty"], user_id=owner_id,
                               reason=reason, sale_line_id=m["sale_line_id"])


def sale_lines(conn, sale_id):
    """Lines of a sale, each with the batches it drew from."""
    lines = conn.execute("""SELECT l.*, i.brand_name, i.strength_form, i.generic_name, i.unit FROM sale_line l
                            JOIN item i ON i.id = l.item_id WHERE l.sale_id=? ORDER BY l.id""", (sale_id,)).fetchall()
    result = []
    for line in lines:
        batches = conn.execute("""SELECT b.lot_no, b.expiry_date, -m.qty AS qty, o.name AS override_name, m.reason
                                  FROM stock_movement m JOIN batch b ON b.id = m.batch_id
                                  LEFT JOIN user o ON o.id = m.override_by
                                  WHERE m.sale_line_id=? AND m.type='sale' ORDER BY m.id""", (line["id"],)).fetchall()
        result.append({**dict(line), "batches": batches})
    return result
