import hmac
import os
import secrets
from datetime import timedelta
from pathlib import Path

from flask import Flask, abort, g, redirect, render_template, request, session, url_for
from markupsafe import Markup

from . import db, money, timeutil

OPEN_ENDPOINTS = {"auth.signin", "auth.setup", "static", "owner.service_worker"}


def _data_dir(config):
    if config.get("DATA_DIR"):
        return Path(config["DATA_DIR"])
    if os.environ.get("TITOPOS_DATA"):
        return Path(os.environ["TITOPOS_DATA"])
    return Path(os.environ.get("LOCALAPPDATA", Path.home())) / "TitoPOS"


def csrf_token():
    if "csrf" not in session:
        session["csrf"] = secrets.token_hex(16)
    return session["csrf"]


def create_app(config=None):
    app = Flask(__name__)
    app.config.update(TESTING=False, BACKUPS=True)
    app.config.update(config or {})

    data_dir = _data_dir(app.config)
    data_dir.mkdir(parents=True, exist_ok=True)
    app.config["DATA_DIR"] = data_dir
    app.config["DB_PATH"] = data_dir / "titopos.db"
    key_file = data_dir / "secret_key.txt"
    if not key_file.exists():
        key_file.write_text(secrets.token_hex(32), encoding="utf-8")
    app.secret_key = key_file.read_text(encoding="utf-8").strip()
    app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
                      PERMANENT_SESSION_LIFETIME=timedelta(hours=12))

    conn = db.connect(app.config["DB_PATH"])
    db.migrate(conn)
    conn.close()

    app.jinja_env.filters["pesos"] = money.format_pesos
    app.jinja_env.filters["ph"] = timeutil.fmt
    app.jinja_env.filters["phdate"] = timeutil.fmt_date
    app.jinja_env.filters["phtime"] = timeutil.fmt_time
    app.jinja_env.globals["csrf_token"] = csrf_token
    app.jinja_env.globals["csrf_field"] = lambda: Markup(f'<input type="hidden" name="csrf" value="{csrf_token()}">')

    @app.before_request
    def before():
        g.db = db.connect(app.config["DB_PATH"])
        g.user = None
        uid = session.get("uid")
        if uid:
            g.user = g.db.execute("SELECT * FROM user WHERE id=? AND active=1", (uid,)).fetchone()
            if not g.user:
                session.clear()
        if request.method == "POST":
            sent = request.form.get("csrf") or request.headers.get("X-CSRF-Token") or ""
            expected = session.get("csrf", "")
            if not expected or not hmac.compare_digest(sent, expected):
                abort(400, "This page was open too long. Go back, reload the page and try again.")
        if not g.user and request.endpoint not in OPEN_ENDPOINTS:
            return redirect(url_for("auth.signin", next=request.path))

    @app.teardown_request
    def teardown(_exc):
        conn = g.pop("db", None)
        if conn:
            conn.close()

    @app.context_processor
    def context():
        conn = g.get("db")
        return {
            "current_user": g.get("user"),
            "store_name": db.get_setting(conn, "store_name", "Pharmacy") if conn else "Pharmacy",
            "backup_banner": _backup_banner(app, conn),
        }

    @app.errorhandler(400)
    @app.errorhandler(404)
    @app.errorhandler(405)
    def http_error(e):
        message = e.description if e.code == 400 else {
            404: "That page does not exist.", 405: "That action is not allowed here."}[e.code]
        return render_template("error.html", message=message), e.code

    from .views import auth as auth_views, items, owner, sell, stock as stock_views
    for bp in (auth_views.bp, items.bp, sell.bp, stock_views.bp, owner.bp):
        app.register_blueprint(bp)

    if app.config["BACKUPS"] and not app.config["TESTING"]:
        from . import backup
        backup.start_scheduler(app)
    return app


def _backup_banner(app, conn):
    if not conn:
        return None
    from . import backup
    return backup.status(conn)
