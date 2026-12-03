import hashlib
import hmac
import math
import re
import secrets
import sqlite3
from datetime import datetime, timedelta
from functools import wraps

from flask import g, render_template

from . import timeutil

LOCK_AFTER = 5
LOCK_MINUTES = 5


class AuthError(Exception):
    pass


def check_pin_format(pin):
    if not re.fullmatch(r"[0-9]{4,6}", pin or ""):
        raise AuthError("The PIN must be 4 to 6 digits.")


def hash_pin(pin):
    check_pin_format(pin)
    salt = secrets.token_bytes(16)
    return hashlib.scrypt(pin.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32), salt


def verify_pin(pin, pin_hash, salt):
    got = hashlib.scrypt((pin or "").encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return hmac.compare_digest(got, pin_hash)


def create_user(conn, name, role, pin):
    name = (name or "").strip()
    if not name:
        raise AuthError("Please enter a name.")
    if role not in ("owner", "cashier"):
        raise AuthError("Pick a role: Owner or Cashier.")
    pin_hash, salt = hash_pin(pin)
    try:
        cur = conn.execute(
            "INSERT INTO user(name, role, pin_hash, pin_salt, created_at) VALUES (?, ?, ?, ?, ?)",
            (name, role, pin_hash, salt, timeutil.now_iso()))
    except sqlite3.IntegrityError:
        raise AuthError(f"There is already a staff member named {name}.") from None
    return cur.lastrowid


def sign_in(conn, user_id, pin):
    """Return the user row if the PIN is right. Wrong PINs count toward a 5-minute lock."""
    u = conn.execute("SELECT * FROM user WHERE id=?", (user_id,)).fetchone()
    if not u or not u["active"]:
        raise AuthError("That staff member cannot sign in. Ask the owner.")
    now = timeutil.utcnow()
    if u["locked_until"]:
        locked = datetime.fromisoformat(u["locked_until"])
        if locked > now:
            mins = math.ceil((locked - now).total_seconds() / 60)
            raise AuthError(f"Too many wrong PINs for {u['name']}. Try again in {mins} minute{'s' if mins > 1 else ''}.")
    if not verify_pin(pin, u["pin_hash"], u["pin_salt"]):
        fails = u["failed_attempts"] + 1
        if fails >= LOCK_AFTER:
            conn.execute("UPDATE user SET failed_attempts=0, locked_until=? WHERE id=?",
                         (timeutil.iso(now + timedelta(minutes=LOCK_MINUTES)), user_id))
            raise AuthError(f"Too many wrong PINs for {u['name']}. Try again in {LOCK_MINUTES} minutes.")
        conn.execute("UPDATE user SET failed_attempts=? WHERE id=?", (fails, user_id))
        raise AuthError("Wrong PIN. Please try again.")
    conn.execute("UPDATE user SET failed_attempts=0, locked_until=NULL WHERE id=?", (user_id,))
    return u


def check_owner_override(conn, owner_id, pin):
    """An owner approves an exception on someone else's screen. Call outside a transaction
    so a wrong PIN still counts toward the lock."""
    u = conn.execute("SELECT role FROM user WHERE id=?", (owner_id,)).fetchone()
    if not u or u["role"] != "owner":
        raise AuthError("Only the owner can approve this.")
    sign_in(conn, owner_id, pin)
    return owner_id


def ensure_not_last_owner(conn, user_id):
    u = conn.execute("SELECT role, active FROM user WHERE id=?", (user_id,)).fetchone()
    if u and u["role"] == "owner" and u["active"]:
        n = conn.execute("SELECT COUNT(*) FROM user WHERE role='owner' AND active=1").fetchone()[0]
        if n <= 1:
            raise AuthError("This is the only owner left. Add another owner first.")


def owner_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if g.user["role"] != "owner":
            return render_template("error.html", message="Only the owner can open this page."), 403
        return view(*args, **kwargs)
    return wrapped
