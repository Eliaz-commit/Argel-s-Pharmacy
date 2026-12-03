from datetime import date, datetime, timedelta
from pathlib import Path

from flask import Blueprint, Response, current_app, flash, g, redirect, render_template, request, session, url_for

from .. import backup, items, reports, stock, timeutil
from ..auth import owner_required
from ..db import get_setting, set_setting

bp = Blueprint("owner", __name__)
STATIC = Path(__file__).resolve().parent.parent / "static"


def _day(text):
    try:
        return date.fromisoformat(text) if text else timeutil.today_ph()
    except ValueError:
        return timeutil.today_ph()


@bp.route("/sw.js")
def service_worker():
    return Response((STATIC / "sw.js").read_text(encoding="utf-8"), mimetype="application/javascript",
                    headers={"Cache-Control": "no-cache"})


@bp.route("/owner/day")
@owner_required
def day():
    d = _day(request.args.get("date"))
    people = reports.staff_day_activity(g.db, d)
    return render_template("owner_day.html", day=d, people=people, prev=d - timedelta(days=1),
                           next=d + timedelta(days=1), is_today=d == timeutil.today_ph(),
                           total=sum(p["sales_total"] for p in people), asof=timeutil.now_iso())


@bp.route("/owner/stock")
@owner_required
def stock_list():
    q = request.args.get("q", "")
    rows = [{"item": i, "batches": [b for b in stock.item_batches(g.db, i["id"]) if b["qty"]],
             "last_count": stock.last_counted(g.db, i["id"])}
            for i in items.search_items(g.db, q, limit=100)]
    return render_template("owner_stock.html", rows=rows, q=q, asof=timeutil.now_iso(),
                           today=timeutil.today_ph().isoformat())


@bp.route("/owner/alerts")
@owner_required
def alerts():
    expired, expiring = reports.expiry_lists(g.db)
    return render_template("owner_alerts.html", expired=expired, expiring=expiring, low=reports.low_stock(g.db),
                           asof=timeutil.now_iso())


@bp.route("/backup", methods=["GET", "POST"])
@owner_required
def backup_page():
    error = None
    if request.method == "POST":
        folder = (request.form.get("backup_dir") or "").strip()
        try:
            path = Path(folder)
            if not folder or not path.is_dir():
                raise OSError(f"The folder {folder or '(blank)'} does not exist. Plug in the drive, or check the spelling.")
            probe = path / ".titopos_write_test"
            probe.write_text("ok", encoding="utf-8")
            probe.unlink()
        except OSError as e:
            error = str(e) if not getattr(e, "errno", None) else f"Cannot save files in {folder}. Pick another folder."
        else:
            set_setting(g.db, "backup_dir", str(path))
            ok, msg = backup.backup_now(current_app, "manual")
            flash(("Backup folder saved. " + msg) if ok else msg, "info" if ok else "error")
            return redirect(url_for("owner.backup_page"))
    log = g.db.execute("SELECT * FROM backup_log ORDER BY id DESC LIMIT 20").fetchall()
    return render_template("backup.html", folder=get_setting(g.db, "backup_dir", ""), log=log, error=error,
                           keep=get_setting(g.db, "backup_keep", 30)), 400 if error else 200


@bp.route("/backup/now", methods=["POST"])
@owner_required
def backup_now():
    ok, msg = backup.backup_now(current_app, "manual")
    flash(msg, "info" if ok else "error")
    return redirect(url_for("owner.backup_page"))


@bp.route("/backup/restore", methods=["GET", "POST"])
@owner_required
def restore():
    files = backup.list_backups(g.db)
    if request.method == "POST":
        chosen = next((f for f in files if f.name == request.form.get("file")), None)
        if not chosen:
            flash("Pick a backup from the list.", "error")
            return redirect(url_for("owner.restore"))
        if not request.form.get("confirmed"):
            made = datetime.fromtimestamp(chosen.stat().st_mtime, tz=timeutil.PH)
            return render_template(
                "confirm.html", title="Restore this backup?",
                message=f"This replaces all data with the copy from {timeutil.fmt(timeutil.iso(made))} ({chosen.name}). "
                        "Anything recorded after that will no longer show. Current data is backed up first, "
                        "so this can be undone by restoring that copy.",
                action=request.path, fields={"file": chosen.name}, confirm_label="Restore", danger=True,
                back=url_for("owner.restore"))
        try:
            backup.restore(current_app, chosen)
        except backup.BackupError as e:
            flash(str(e), "error")
            return redirect(url_for("owner.restore"))
        session.clear()  # staff and PINs may differ in the restored data
        flash(f"Restored {chosen.name}. Please sign in again.")
        return redirect(url_for("auth.signin"))
    return render_template("backup_restore.html", files=files)


def _range_args():
    today = timeutil.today_ph()
    start, end = _day(request.args.get("from")), _day(request.args.get("to"))
    if not request.args.get("from"):
        start = today
    if not request.args.get("to"):
        end = start
    return (end, start) if end < start else (start, end)


@bp.route("/reports/summary")
@owner_required
def summary():
    start, end = _range_args()
    return render_template("summary.html", start=start, end=end, s=reports.sales_summary(g.db, start, end))


@bp.route("/export/<kind>.csv")
@owner_required
def export(kind):
    start, end = _range_args()
    today = timeutil.today_ph().isoformat()
    if kind == "sales":
        body, name = reports.sales_csv(g.db, start, end), f"sales_{start.isoformat()}_{end.isoformat()}.csv"
    elif kind == "stock":
        body, name = reports.stock_csv(g.db), f"stock_{today}.csv"
    elif kind == "expiry":
        body, name = reports.expiry_csv(g.db), f"expiry_{today}.csv"
    else:
        return render_template("error.html", message="That export does not exist."), 404
    return Response(body.encode("utf-8"), mimetype="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})
