from datetime import timedelta

import pytest

from app import auth, timeutil
from app.auth import AuthError


def test_hash_and_verify():
    h, salt = auth.hash_pin("1234")
    assert auth.verify_pin("1234", h, salt)
    assert not auth.verify_pin("1235", h, salt)


@pytest.mark.parametrize("pin", ["123", "1234567", "12a4", "", "１２３４"])
def test_pin_format(pin):
    with pytest.raises(AuthError):
        auth.hash_pin(pin)


def test_lockout_after_five_wrong_pins(conn, make_user, monkeypatch):
    uid = make_user("Ana", pin="1234")
    for _ in range(4):
        with pytest.raises(AuthError, match="Wrong PIN"):
            auth.sign_in(conn, uid, "0000")
    with pytest.raises(AuthError, match="Try again in 5 minutes"):
        auth.sign_in(conn, uid, "0000")
    with pytest.raises(AuthError, match="Too many wrong PINs"):
        auth.sign_in(conn, uid, "1234")  # right PIN, still locked
    later = timeutil.utcnow() + timedelta(minutes=6)
    monkeypatch.setattr(timeutil, "utcnow", lambda: later)
    assert auth.sign_in(conn, uid, "1234")["id"] == uid


def test_inactive_user_cannot_sign_in(conn, make_user):
    uid = make_user("Ben")
    conn.execute("UPDATE user SET active=0 WHERE id=?", (uid,))
    with pytest.raises(AuthError):
        auth.sign_in(conn, uid, "1234")


def test_owner_override(conn, owner, make_user):
    cashier = make_user("Ana")
    assert auth.check_owner_override(conn, owner, "9999") == owner
    with pytest.raises(AuthError, match="Only the owner"):
        auth.check_owner_override(conn, cashier, "1234")
    with pytest.raises(AuthError, match="Wrong PIN"):
        auth.check_owner_override(conn, owner, "1111")
    assert conn.execute("SELECT failed_attempts FROM user WHERE id=?", (owner,)).fetchone()[0] == 1


def test_last_owner_guard(conn, owner, make_user):
    with pytest.raises(AuthError, match="only owner"):
        auth.ensure_not_last_owner(conn, owner)
    make_user("Rosa", "owner")
    auth.ensure_not_last_owner(conn, owner)  # another owner exists now


def test_duplicate_name_refused(conn, make_user):
    make_user("Ana")
    with pytest.raises(AuthError, match="already a staff member"):
        make_user("ana")
