"""Backups to a folder apart from the live data, a warning when they stop, and one-step restore
(constitution IV). Uses SQLite's online backup, so the shop can keep selling while it runs."""
import sqlite3
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path

from . import db, timeutil

STALE = timedelta(hours=24)
REQUIRED_TABLES = {"user", "item", "batch", "sale", "sale_line", "stock_movement"}


class BackupError(Exception):
    pass


def _log(conn, started, kind, path, ok, error=""):
    return conn.execute("INSERT INTO backup_log(started_at, finished_at, kind, path, ok, error) VALUES (?, ?, ?, ?, ?, ?)",
                        (started, timeutil.now_iso(), kind, str(path), int(ok), error)).lastrowid


def _target(folder, kind):
    stamp = timeutil.utcnow().astimezone(timeutil.PH).strftime("%Y%m%d_%H%M%S")
    path, n = folder / f"titopos_{stamp}_{kind}.db", 1
    while path.exists():
        n += 1
        path = folder / f"titopos_{stamp}_{kind}_{n}.db"
    return path


def backup_now(app, kind="manual"):
    """Copy the live database into the backup folder. Returns (ok, message); every attempt is logged."""
    conn = db.connect(app.config["DB_PATH"])
    try:
        started, folder_text, path = timeutil.now_iso(), db.get_setting(conn, "backup_dir"), ""
        try:
            if not folder_text:
                raise BackupError("No backup folder is set. The owner must choose one on the Backup page.")
            folder = Path(folder_text)
            if not folder.is_dir():
                raise BackupError(f"Backup folder {folder_text} not found. Is the USB drive plugged in?")
            path = _target(folder, kind)
            dest = sqlite3.connect(path)
            try:
                conn.backup(dest)
                if dest.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                    raise BackupError("The backup copy did not check out. Try again, or use another drive.")
            finally:
                dest.close()
        except (BackupError, OSError, sqlite3.Error) as e:
            msg = str(e) if isinstance(e, BackupError) else \
                f"Backup to {folder_text} failed ({e}). Check that the drive is plugged in and has free space."
            _log(conn, started, kind, path, False, msg)
            return False, msg
        _log(conn, started, kind, path, True)
        if kind == "scheduled":
            prune(folder, int(db.get_setting(conn, "backup_keep", 30)))
        return True, f"Backed up to {path}."
    finally:
        conn.close()


def prune(folder, keep):
    """Keep the newest `keep` scheduled backups; manual and pre-restore copies are never deleted."""
    files = sorted(Path(folder).glob("titopos_*_scheduled*.db"))
    for old in files[:-keep] if keep > 0 else []:
        old.unlink(missing_ok=True)


def list_backups(conn):
    folder = db.get_setting(conn, "backup_dir")
    if not folder or not Path(folder).is_dir():
        return []
    return sorted(Path(folder).glob("titopos_*.db"), reverse=True)


def last_ok(conn):
    return conn.execute("SELECT * FROM backup_log WHERE ok=1 ORDER BY id DESC LIMIT 1").fetchone()


def status(conn):
    """Banner text when backups need attention, otherwise None."""
    if not db.get_setting(conn, "backup_dir"):
        return "Backups are not set up yet. The owner must choose a backup folder."
    last = conn.execute("SELECT * FROM backup_log ORDER BY id DESC LIMIT 1").fetchone()
    if last and not last["ok"]:
        return f"The last backup failed: {last['error']}"
    good = last_ok(conn)
    if not good or timeutil.utcnow() - datetime.fromisoformat(good["finished_at"]) > STALE:
        when = timeutil.fmt(good["finished_at"]) if good else "never"
        return f"No backup in the last 24 hours (last one: {when}). The owner should back up now."
    return None


def due(conn):
    good = last_ok(conn)
    return bool(db.get_setting(conn, "backup_dir")) and (
        not good or timeutil.utcnow() - datetime.fromisoformat(good["finished_at"]) > STALE)


def restore(app, path):
    """Replace all data with a backup. The current data is backed up first."""
    path = Path(path)
    if not path.is_file():
        raise BackupError("That backup file is missing.")
    src = sqlite3.connect(path)
    try:
        try:
            tables = {r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            healthy = src.execute("PRAGMA quick_check").fetchone()[0] == "ok"
        except sqlite3.Error:
            raise BackupError("That file cannot be opened. It may be damaged, or it is not a backup.") from None
        if not REQUIRED_TABLES <= tables:
            raise BackupError("That file is not a backup of this system.")
        if not healthy:
            raise BackupError("That backup file is damaged. Pick another one.")
        ok, msg = backup_now(app, "pre_restore")
        if not ok:
            raise BackupError("Nothing was restored, because a copy of the current data could not be saved first. " + msg)
        live = db.connect(app.config["DB_PATH"])
        try:
            # The safety copy just made is the latest log row; the old backup does not know about it.
            pre = live.execute("SELECT started_at, finished_at, kind, path, ok, error FROM backup_log "
                               "ORDER BY id DESC LIMIT 1").fetchone()
            src.backup(live)
            db.migrate(live)
            live.execute("INSERT INTO backup_log(started_at, finished_at, kind, path, ok, error) VALUES (?, ?, ?, ?, ?, ?)",
                         tuple(pre))
        finally:
            live.close()
    finally:
        src.close()


def start_scheduler(app, every=3600):
    """Background thread: back up at startup and every hour whenever the last good backup is over 24 h old."""
    def loop():
        while True:
            try:
                conn = db.connect(app.config["DB_PATH"])
                try:
                    needed = due(conn)
                finally:
                    conn.close()
                if needed:
                    backup_now(app, "scheduled")
            except Exception:  # backup_now logs its own failures; this keeps the thread alive for anything else
                app.logger.exception("Scheduled backup check failed")
            time.sleep(every)

    threading.Thread(target=loop, name="backups", daemon=True).start()
