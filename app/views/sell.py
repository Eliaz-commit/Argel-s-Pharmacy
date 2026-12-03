from flask import Blueprint, abort, flash, g, jsonify, redirect, render_template, request, url_for

from .. import items, money, sales, timeutil
from ..auth import owner_required
from ..sales import SaleError

bp = Blueprint("sell", __name__)


@bp.route("/")
def index():
    owners = g.db.execute("SELECT id, name FROM user WHERE role='owner' AND active=1 ORDER BY name").fetchall()
    start, end = timeutil.ph_day_bounds(timeutil.today_ph())
    recent = g.db.execute("""SELECT s.*, u.name AS cashier FROM sale s JOIN user u ON u.id = s.cashier_id
                             WHERE s.sold_at >= ? AND s.sold_at < ? ORDER BY s.id DESC LIMIT 10""",
                          (start, end)).fetchall()
    return render_template("sell.html", owners=owners, recent=recent)


@bp.route("/sell/lookup")
def lookup():
    q = request.args.get("q", "").strip()
    rows = items.search_items(g.db, q) if q else []
    return jsonify([{
        "id": r["id"], "name": items.label(r), "generic": r["generic_name"], "unit": r["unit"],
        "price_centavos": r["price_centavos"], "price": money.format_pesos(r["price_centavos"]),
        "available": r["available"], "rx": bool(r["rx_required"]), "barcode_match": bool(r["barcode"]) and r["barcode"] == q,
    } for r in rows])


@bp.route("/sell/complete", methods=["POST"])
def complete():
    data = request.get_json(silent=True) or {}
    try:
        cash = money.parse_pesos(data.get("cash"))
    except ValueError as e:
        return jsonify(errors=[f"Cash received: {e}"]), 400
    try:
        sale_id = sales.complete_sale(g.db, g.user["id"], data.get("lines"), cash, bool(data.get("rx_confirmed")),
                                      override=data.get("override") or None)
    except SaleError as e:
        return jsonify(errors=e.messages, needs_override=e.needs_override), 400
    sale = g.db.execute("SELECT * FROM sale WHERE id=?", (sale_id,)).fetchone()
    return jsonify(sale_id=sale_id, change=money.format_pesos(sale["change_centavos"]),
                   total=money.format_pesos(sale["total_centavos"]),
                   slip_url=url_for("sell.slip", sale_id=sale_id))


def _sale(sale_id):
    sale = g.db.execute("""SELECT s.*, c.name AS cashier, v.name AS voided_by_name FROM sale s
                           JOIN user c ON c.id = s.cashier_id LEFT JOIN user v ON v.id = s.voided_by
                           WHERE s.id=?""", (sale_id,)).fetchone()
    if not sale:
        abort(404)
    return sale


@bp.route("/sales/<int:sale_id>")
def detail(sale_id):
    return render_template("sale_detail.html", sale=_sale(sale_id), lines=sales.sale_lines(g.db, sale_id))


@bp.route("/sales/<int:sale_id>/slip")
def slip(sale_id):
    return render_template("slip.html", sale=_sale(sale_id), lines=sales.sale_lines(g.db, sale_id),
                           width=80 if request.args.get("w") == "80" else 58)


@bp.route("/sales/<int:sale_id>/void", methods=["GET", "POST"])
@owner_required
def void(sale_id):
    sale = _sale(sale_id)
    page = dict(title=f"Void sale #{sale_id}?",
                message=f"This sale of {money.format_pesos(sale['total_centavos'])} by {sale['cashier']} on "
                        f"{timeutil.fmt(sale['sold_at'])} will be marked void and its items put back into stock. "
                        "It stays in the sales history.",
                action=request.path, confirm_label="Void this sale", danger=True, reason_label="Why is it being voided?",
                back=url_for("sell.detail", sale_id=sale_id))
    if request.method == "POST" and request.form.get("confirmed"):
        try:
            sales.void_sale(g.db, sale_id, g.user["id"], request.form.get("reason"))
        except SaleError as e:
            return render_template("confirm.html", errors=e.messages, reason=request.form.get("reason"), **page), 400
        flash(f"Sale #{sale_id} is voided and its stock is back.")
        return redirect(url_for("sell.detail", sale_id=sale_id))
    return render_template("confirm.html", **page)
