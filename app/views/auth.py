from flask import Blueprint, abort, flash, g, redirect, render_template, request, session, url_for

from .. import auth, db
from ..auth import AuthError, owner_required

bp = Blueprint("auth", __name__)


def _safe_next(target):
    return target if target and target.startswith("/") and not target.startswith("//") else "/"


@bp.route("/signin", methods=["GET", "POST"])
def signin():
    users = g.db.execute("SELECT id, name FROM user WHERE active=1 ORDER BY name").fetchall()
    if not users:
        return redirect(url_for("auth.setup"))
    error = None
    if request.method == "POST":
        try:
            user_id = int(request.form.get("user_id") or 0)
            if not user_id:
                raise AuthError("Pick your name first.")
            u = auth.sign_in(g.db, user_id, request.form.get("pin", ""))
        except (AuthError, ValueError) as e:
            error = str(e)
        else:
            session.clear()
            session.permanent = True
            session["uid"] = u["id"]
            return redirect(_safe_next(request.args.get("next")))
    return render_template("signin.html", users=users, error=error,
                           selected=request.form.get("user_id", "")), 400 if error else 200


@bp.route("/signout", methods=["POST"])
def signout():
    session.clear()
    return redirect(url_for("auth.signin"))


@bp.route("/setup", methods=["GET", "POST"])
def setup():
    if g.db.execute("SELECT 1 FROM user").fetchone():
        return redirect(url_for("auth.signin"))
    form, error = request.form, None
    if request.method == "POST":
        try:
            if not form.get("store_name", "").strip():
                raise AuthError("Please enter the store name.")
            if form.get("pin") != form.get("pin2"):
                raise AuthError("The two PINs are different. Please type them again.")
            with db.tx(g.db):
                uid = auth.create_user(g.db, form.get("name"), "owner", form.get("pin"))
                db.set_setting(g.db, "store_name", form["store_name"].strip())
        except AuthError as e:
            error = str(e)
        else:
            session.clear()
            session.permanent = True
            session["uid"] = uid
            flash("Your owner account is ready. Next: set a backup folder, add your staff and items.")
            return redirect("/")
    return render_template("setup.html", form=form, error=error), 400 if error else 200


@bp.route("/users")
@owner_required
def users():
    rows = g.db.execute("SELECT * FROM user ORDER BY active DESC, name").fetchall()
    return render_template("users.html", users=rows)


@bp.route("/users/new", methods=["GET", "POST"])
@owner_required
def user_new():
    form, error = request.form or {"role": "cashier", "name": ""}, None
    if request.method == "POST":
        try:
            auth.create_user(g.db, form.get("name"), form.get("role"), form.get("pin"))
        except AuthError as e:
            error = str(e)
        else:
            flash(f"{form['name'].strip()} can now sign in.")
            return redirect(url_for("auth.users"))
    return render_template("user_form.html", user=None, form=form, error=error), 400 if error else 200


def _get_user(user_id):
    u = g.db.execute("SELECT * FROM user WHERE id=?", (user_id,)).fetchone()
    if not u:
        abort(404)
    return u


@bp.route("/users/<int:user_id>/edit", methods=["GET", "POST"])
@owner_required
def user_edit(user_id):
    u = _get_user(user_id)
    form, error = request.form if request.method == "POST" else {"name": u["name"], "role": u["role"]}, None
    if request.method == "POST":
        name, role, pin = form.get("name", "").strip(), form.get("role"), form.get("pin", "")
        try:
            if not name:
                raise AuthError("Please enter a name.")
            if role not in ("owner", "cashier"):
                raise AuthError("Pick a role: Owner or Cashier.")
            with db.tx(g.db):
                if role != u["role"]:
                    auth.ensure_not_last_owner(g.db, user_id)
                if g.db.execute("SELECT 1 FROM user WHERE name=? AND id<>?", (name, user_id)).fetchone():
                    raise AuthError(f"There is already a staff member named {name}.")
                g.db.execute("UPDATE user SET name=?, role=? WHERE id=?", (name, role, user_id))
                if pin:
                    pin_hash, salt = auth.hash_pin(pin)
                    g.db.execute("UPDATE user SET pin_hash=?, pin_salt=?, failed_attempts=0, locked_until=NULL WHERE id=?",
                                 (pin_hash, salt, user_id))
        except AuthError as e:
            error = str(e)
        else:
            flash(f"Saved {name}.")
            return redirect(url_for("auth.users"))
    return render_template("user_form.html", user=u, form=form, error=error), 400 if error else 200


@bp.route("/users/<int:user_id>/deactivate", methods=["POST"])
@owner_required
def user_deactivate(user_id):
    u = _get_user(user_id)
    if not request.form.get("confirmed"):
        return render_template("confirm.html", title=f"Deactivate {u['name']}?",
                               message=f"{u['name']} will no longer be able to sign in. Their past sales and "
                                       "stock records stay, with their name.",
                               action=request.path, confirm_label="Deactivate", danger=True, back="/users")
    try:
        auth.ensure_not_last_owner(g.db, user_id)
    except AuthError as e:
        return render_template("error.html", message=str(e)), 400
    g.db.execute("UPDATE user SET active=0 WHERE id=?", (user_id,))
    flash(f"{u['name']} is deactivated.")
    return redirect(url_for("auth.users"))


@bp.route("/users/<int:user_id>/activate", methods=["POST"])
@owner_required
def user_activate(user_id):
    u = _get_user(user_id)
    g.db.execute("UPDATE user SET active=1 WHERE id=?", (user_id,))
    flash(f"{u['name']} can sign in again.")
    return redirect(url_for("auth.users"))
