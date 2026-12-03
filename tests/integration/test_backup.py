from datetime import timedelta

import pytest

from app import backup, db, sales, timeutil
from tests.conftest import CSRF, form


@pytest.fixture
def shop(app, conn, owner, make_user, make_item, receive, tmp_path):
    folder = tmp_path / "usb"
    folder.mkdir()
    db.set_setting(conn, "backup_dir", str(folder))
    ana = make_user("Ana")
    bio = make_item("Biogesic", price=500)
    receive(bio, lot="A", qty=50, by=ana)
    return ana, bio, folder


def test_backup_now_writes_file_and_logs(app, conn, login, owner, shop):
    _, _, folder = shop
    r = login(owner).post("/backup/now", data=form())
    assert r.status_code == 302
    files = list(folder.glob("titopos_*_manual.db"))
    assert len(files) == 1
    log = conn.execute("SELECT * FROM backup_log").fetchone()
    assert log["ok"] == 1 and log["kind"] == "manual" and log["path"] == str(files[0])
    assert backup.status(conn) is None


def test_missing_folder_fails_visibly_but_selling_continues(app, conn, login, owner, shop):
    ana, bio, folder = shop
    db.set_setting(conn, "backup_dir", str(folder / "unplugged"))
    ok, msg = backup.backup_now(app, "manual")
    assert not ok and "not found" in msg and "USB drive" in msg
    assert conn.execute("SELECT ok, error FROM backup_log").fetchone()[:] == (0, msg)
    c = login(ana)
    page = c.get("/").data.decode()
    assert "The last backup failed" in page
    r = c.post("/sell/complete", json={"lines": [{"item_id": bio, "qty": 1}], "cash": "5"}, headers={"X-CSRF-Token": CSRF})
    assert r.status_code == 200


def test_banner_when_overdue_or_not_set(app, conn, shop):
    assert backup.backup_now(app)[0]
    assert backup.status(conn) is None
    old = timeutil.iso(timeutil.utcnow() - timedelta(hours=25))
    conn.execute("UPDATE backup_log SET finished_at=?", (old,))
    assert "No backup in the last 24 hours" in backup.status(conn)
    assert backup.due(conn)
    conn.execute("DELETE FROM setting WHERE key='backup_dir'")
    assert "not set up" in backup.status(conn)


def test_restore_round_trip(app, conn, login, owner, shop):
    ana, bio, folder = shop
    first = sales.complete_sale(conn, ana, [{"item_id": bio, "qty": 1}], 500, False)
    assert backup.backup_now(app)[0]
    saved = next(folder.glob("titopos_*_manual.db"))
    sales.complete_sale(conn, ana, [{"item_id": bio, "qty": 2}], 1000, False)

    c = login(owner)
    r = c.post("/backup/restore", data=form(file=saved.name))
    assert b"Restore this backup?" in r.data  # confirm page first
    assert conn.execute("SELECT COUNT(*) FROM sale").fetchone()[0] == 2
    r = c.post("/backup/restore", data=form(file=saved.name, confirmed="1"))
    assert r.status_code == 302 and r.headers["Location"].endswith("/signin")

    check = db.connect(app.config["DB_PATH"])
    assert [s["id"] for s in check.execute("SELECT id FROM sale")] == [first]
    pre = list(folder.glob("titopos_*_pre_restore.db"))
    assert len(pre) == 1
    assert check.execute("SELECT kind FROM backup_log ORDER BY id DESC LIMIT 1").fetchone()[0] == "pre_restore"
    check.close()


def test_restore_refuses_unknown_files(app, login, owner, shop, tmp_path):
    _, _, folder = shop
    junk = folder / "titopos_junk.db"
    junk.write_bytes(b"not a database at all, just text" * 100)
    with pytest.raises(backup.BackupError):
        backup.restore(app, junk)
    r = login(owner).post("/backup/restore", data=form(file="../../secret.db", confirmed="1"))
    assert r.status_code == 302 and r.headers["Location"].endswith("/backup/restore")


def test_scheduled_backups_are_pruned(app, conn, shop):
    _, _, folder = shop
    db.set_setting(conn, "backup_keep", 3)
    assert backup.backup_now(app, "manual")[0]
    for _ in range(5):
        assert backup.backup_now(app, "scheduled")[0]
    assert len(list(folder.glob("titopos_*_scheduled*.db"))) == 3
    assert len(list(folder.glob("titopos_*_manual.db"))) == 1  # manual copies are kept


def test_backup_pages_are_owner_only(login, make_user, owner):
    c = login(make_user("Ana"))
    for path in ("/backup", "/backup/restore"):
        assert c.get(path).status_code == 403
    assert c.post("/backup/now", data=form()).status_code == 403
