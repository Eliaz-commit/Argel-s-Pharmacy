from flask import Blueprint, abort, flash, g, redirect, render_template, request, url_for

from .. import items, money
from ..auth import owner_required
from ..items import ItemError, StaleItemError

bp = Blueprint("items", __name__)
LIST_LIMIT = 200


def get_item(item_id):
    item = g.db.execute("SELECT * FROM item WHERE id=?", (item_id,)).fetchone()
    if not item:
        abort(404)
    return item


def _form_from(item):
    return {**dict(item), "price": money.to_csv(item["price_centavos"]),
            "reorder_level": "" if item["reorder_level"] is None else item["reorder_level"],
            "barcode": item["barcode"] or ""}


@bp.route("/items")
def index():
    q = request.args.get("q", "")
    show_inactive = request.args.get("inactive") == "1"
    rows = items.search_items(g.db, q, active_only=not show_inactive, limit=LIST_LIMIT)
    return render_template("items.html", rows=rows, q=q, show_inactive=show_inactive, limit=LIST_LIMIT)


@bp.route("/items/new", methods=["GET", "POST"])
@owner_required
def new():
    form, error = request.form if request.method == "POST" else {"has_expiry": "1"}, None
    if request.method == "POST":
        try:
            items.create_item(g.db, g.user["id"], form)
        except ItemError as e:
            error = str(e)
        else:
            flash(f"Added {form['brand_name'].strip()}.")
            return redirect(url_for("items.index", q=form["brand_name"].strip()))
    return render_template("item_form.html", item=None, form=form, error=error), 400 if error else 200


@bp.route("/items/<int:item_id>/edit", methods=["GET", "POST"])
@owner_required
def edit(item_id):
    item = get_item(item_id)
    form, error = request.form if request.method == "POST" else _form_from(item), None
    if request.method == "POST":
        try:
            items.update_item(g.db, g.user["id"], item_id, form)
        except StaleItemError as e:
            error, item = str(e), get_item(item_id)
            form = _form_from(item)
        except ItemError as e:
            error = str(e)
        else:
            flash(f"Saved {form['brand_name'].strip()}.")
            return redirect(url_for("items.index", q=form["brand_name"].strip()))
    return render_template("item_form.html", item=item, form=form, error=error), 400 if error else 200


@bp.route("/items/<int:item_id>/deactivate", methods=["POST"])
@owner_required
def deactivate(item_id):
    item = get_item(item_id)
    if not request.form.get("confirmed"):
        return render_template("confirm.html", title=f"Stop selling {items.label(item)}?",
                               message="It will no longer appear on the sell screen. Its stock and sales "
                                       "history stay, and you can reactivate it later.",
                               action=request.path, confirm_label="Stop selling it", danger=True,
                               back=url_for("items.edit", item_id=item_id))
    items.set_active(g.db, g.user["id"], item_id, False)
    flash(f"{items.label(item)} is no longer sold.")
    return redirect(url_for("items.index"))


@bp.route("/items/<int:item_id>/activate", methods=["POST"])
@owner_required
def activate(item_id):
    item = get_item(item_id)
    items.set_active(g.db, g.user["id"], item_id, True)
    flash(f"{items.label(item)} can be sold again.")
    return redirect(url_for("items.index", q=item["brand_name"]))
