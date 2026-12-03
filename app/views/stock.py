import re

from flask import Blueprint, abort, flash, g, redirect, render_template, request, url_for

from .. import items, money, reports, stock, timeutil
from ..auth import owner_required
from ..db import get_setting
from ..stock import StockError
from .items import get_item

bp = Blueprint("stock", __name__)
RECEIVE_ROWS = 10


@bp.app_template_global()
def movement_label(type):
    return stock.TYPE_LABELS.get(type, type)


def item_choices():
    return g.db.execute("SELECT * FROM item WHERE active=1 ORDER BY brand_name COLLATE NOCASE, strength_form").fetchall()


def choice_text(item):
    return f"{items.label(item)} [#{item['id']}]"


def find_item(text):
    """Item from a picked list entry ('Name [#12]'), a scanned barcode, or an exact name."""
    text = (text or "").strip()
    m = re.search(r"\[#(\d+)\]$", text)
    if m:
        return g.db.execute("SELECT * FROM item WHERE id=?", (int(m.group(1)),)).fetchone()
    row = g.db.execute("SELECT * FROM item WHERE barcode=?", (text,)).fetchone()
    if row:
        return row
    matches = [i for i in item_choices() if items.label(i).lower() == text.lower()]
    return matches[0] if len(matches) == 1 else None


@bp.route("/items/<int:item_id>")
def item_detail(item_id):
    item = get_item(item_id)
    return render_template("item_detail.html", item=item, batches=stock.item_batches(g.db, item_id),
                           history=stock.item_history(g.db, item_id), total=stock.item_qty(g.db, item_id),
                           last_count=stock.last_counted(g.db, item_id), today=timeutil.today_ph().isoformat())


def _receive_lines(f):
    """Turn the receive form's columns into lines for stock.receive, with plain errors per line."""
    lines, errors, past = [], [], []
    columns = [f.getlist(k) for k in ("item", "lot", "expiry", "qty", "cost")]
    for n, (item_text, lot, expiry, qty, cost) in enumerate(zip(*columns), start=1):
        if not any(x.strip() for x in (item_text, lot, expiry, qty, cost)):
            continue
        item = find_item(item_text)
        if not item:
            errors.append(f"Line {n}: pick the item from the list, or scan its barcode.")
            continue
        if not qty.strip().isdigit() or int(qty) <= 0:
            errors.append(f"Line {n} ({items.label(item)}): the quantity must be a whole number above 0.")
            continue
        try:
            cost_c = money.parse_pesos(cost) if cost.strip() else None
        except ValueError as e:
            errors.append(f"Line {n} ({items.label(item)}): cost: {e}")
            continue
        if item["has_expiry"] and expiry and expiry < timeutil.today_ph().isoformat():
            past.append(f"{items.label(item)} batch {lot} (expiry {expiry})")
        lines.append(dict(item_id=item["id"], lot_no=lot, expiry_date=expiry or None, qty=int(qty),
                          unit_cost_centavos=cost_c))
    if not lines and not errors:
        errors.append("Add at least one item to receive.")
    return lines, errors, past


@bp.route("/receive", methods=["GET", "POST"])
def receive():
    f = request.form
    errors, warn = [], None
    if request.method == "POST":
        lines, errors, past = _receive_lines(f)
        if not errors and past and not f.get("confirm_past"):
            warn = "These have an expiry date that has already passed: " + "; ".join(past) + \
                   ". Check the dates. If they are right, press Save anyway."
        elif not errors:
            try:
                receipt_id = stock.receive(g.db, g.user["id"], lines, f.get("supplier"), f.get("note"))
            except StockError as e:
                errors = [str(e)]
            else:
                flash(f"Saved delivery #{receipt_id}. If a quantity is wrong, correct it below.")
                return redirect(url_for("stock.correct", receipt_id=receipt_id))
    rows = max(RECEIVE_ROWS, len(f.getlist("item")))
    values = [{k: (f.getlist(k)[i] if i < len(f.getlist(k)) else "") for k in ("item", "lot", "expiry", "qty", "cost")}
              for i in range(rows)]
    return render_template("receive.html", choices=[choice_text(i) for i in item_choices()], values=values,
                           form=f, errors=errors, warn=warn), 400 if errors or warn else 200


@bp.route("/receipts/<int:receipt_id>/correct", methods=["GET", "POST"])
def correct(receipt_id):
    receipt = g.db.execute("""SELECT r.*, u.name AS received_by_name FROM stock_receipt r
                              JOIN user u ON u.id = r.received_by WHERE r.id=?""", (receipt_id,)).fetchone()
    if not receipt:
        abort(404)
    error = None
    if request.method == "POST":
        try:
            new_qty = request.form.get("qty", "").strip()
            stock.correct_receipt_line(g.db, g.user["id"], int(request.form.get("movement_id", 0)),
                                       int(new_qty) if new_qty.isdigit() else -1, request.form.get("reason"))
        except StockError as e:
            error = str(e)
        else:
            flash("Corrected. The original quantity stays in the item's history.")
            return redirect(url_for("stock.correct", receipt_id=receipt_id))
    return render_template("receipt_correct.html", receipt=receipt, lines=stock.receipt_lines(g.db, receipt_id),
                           error=error), 400 if error else 200


@bp.route("/alerts")
def alerts():
    expired, expiring = reports.expiry_lists(g.db)
    return render_template("alerts.html", expired=expired, expiring=expiring, low=reports.low_stock(g.db),
                           warn_days=get_setting(g.db, "expiry_warn_days", 90))


def _batch(batch_id):
    b = g.db.execute("""SELECT b.*, i.brand_name, i.strength_form FROM batch b JOIN item i ON i.id = b.item_id
                        WHERE b.id=?""", (batch_id,)).fetchone()
    if not b:
        abort(404)
    return {**dict(b), "qty": stock.batch_qty(g.db, batch_id), "label": items.label(b)}


@bp.route("/write-off", methods=["GET", "POST"])
@owner_required
def write_off():
    f = request.values
    b = _batch(int(f.get("batch") or 0))
    error = None
    if request.method == "POST":
        qty_text, reason = f.get("qty", "").strip(), (f.get("reason") or "").strip()
        if not qty_text.isdigit() or int(qty_text) <= 0:
            error = "The quantity must be a whole number above 0."
        elif not reason:
            error = "Please give a reason, for example: expired."
        elif not f.get("confirmed"):
            return render_template(
                "confirm.html", title="Write off this stock?",
                message=f"{qty_text} of {b['label']} batch {b['lot_no']} will be removed from stock as written off, "
                        "with your name and the reason. It stays in the item's history.",
                action=request.path, fields={"batch": b["id"], "qty": qty_text}, reason_label="Reason",
                reason=reason, confirm_label="Write off", danger=True, back="/alerts")
        else:
            try:
                stock.write_off(g.db, g.user["id"], b["id"], int(qty_text), reason)
            except StockError as e:
                error = str(e)
            else:
                flash(f"Wrote off {qty_text} of {b['label']} batch {b['lot_no']}.")
                return redirect(url_for("stock.alerts"))
    return render_template("write_off.html", b=b, form=f, error=error), 400 if error else 200


COUNT_REASONS = ("Count correction", "Damaged", "Lost", "Other")


@bp.route("/count", methods=["GET", "POST"])
def count():
    f = request.values
    item = get_item(int(f["item"])) if f.get("item", "").isdigit() else None
    error = None
    if request.method == "POST" and item:
        batch = g.db.execute("SELECT * FROM batch WHERE id=? AND item_id=?", (int(f.get("batch") or 0), item["id"])).fetchone()
        counted = (f.get("counted") or "").strip()
        reason = " ".join(x for x in ((f.get("reason") or "").strip(), (f.get("note") or "").strip()) if x)
        try:
            if not batch:
                raise StockError("Pick a batch.")
            if not counted.isdigit():
                raise StockError("Enter how many you counted, as a whole number (0 if none).")
            before = stock.batch_qty(g.db, batch["id"])
            stock.record_count(g.db, g.user["id"], batch["id"], int(counted), reason)
        except StockError as e:
            error = str(e)
        else:
            diff = int(counted) - before
            flash(f"Counted batch {batch['lot_no']}: {counted}. " +
                  ("Matches the system." if not diff else f"The system had {before}, so stock changed by {diff:+d}."))
            return redirect(url_for("stock.count", item=item["id"]))
    results = items.search_items(g.db, f.get("q", ""), limit=30) if f.get("q") and not item else []
    batches = stock.item_batches(g.db, item["id"]) if item else []
    return render_template("count.html", item=item, batches=batches, results=results, q=f.get("q", ""), form=f,
                           reasons=COUNT_REASONS, error=error,
                           last_count=stock.last_counted(g.db, item["id"]) if item else None), 400 if error else 200
