from tests.conftest import CSRF, form


def _csrf(client):
    with client.session_transaction() as s:
        s["csrf"] = CSRF


def test_first_run_setup_creates_owner(client, conn):
    assert client.get("/").headers["Location"].startswith("/signin")
    assert client.get("/signin").headers["Location"].endswith("/setup")
    _csrf(client)
    r = client.post("/setup", data=form(store_name="Argel Pharmacy", name="Tito", pin="9999", pin2="9999"))
    assert r.status_code == 302
    u = conn.execute("SELECT * FROM user").fetchone()
    assert u["name"] == "Tito" and u["role"] == "owner"
    assert conn.execute("SELECT value FROM setting WHERE key='store_name'").fetchone()[0] == "Argel Pharmacy"
    assert client.get("/setup").status_code == 302  # setup only runs once


def test_setup_pin_mismatch(client):
    _csrf(client)
    r = client.post("/setup", data=form(store_name="X", name="Tito", pin="9999", pin2="9998"))
    assert r.status_code == 400 and b"different" in r.data


def test_sign_in_and_out(client, owner):
    _csrf(client)
    r = client.post("/signin?next=/users", data=form(user_id=owner, pin="1111"))
    assert r.status_code == 400 and b"Wrong PIN" in r.data
    r = client.post("/signin?next=/users", data=form(user_id=owner, pin="9999"))
    assert r.headers["Location"] == "/users"
    _csrf(client)
    assert client.post("/signout", data=form()).headers["Location"].endswith("/signin")
    assert client.get("/users").status_code == 302


def test_post_without_csrf_refused(client, owner):
    r = client.post("/signin", data={"user_id": owner, "pin": "9999"})
    assert r.status_code == 400 and b"reload the page" in r.data


def test_cashier_cannot_manage_staff(login, make_user, owner):
    c = login(make_user("Ana"))
    r = c.get("/users")
    assert r.status_code == 403 and b"Only the owner" in r.data


def test_owner_adds_staff_and_last_owner_is_protected(login, owner, conn):
    c = login(owner)
    assert c.post("/users/new", data=form(name="Ana", role="cashier", pin="1234")).status_code == 302
    assert c.post("/users/new", data=form(name="ana", role="cashier", pin="1234")).status_code == 400
    r = c.post(f"/users/{owner}/deactivate", data=form(confirmed="1"))
    assert r.status_code == 400 and b"only owner" in r.data
    r = c.post(f"/users/{owner}/edit", data=form(name="Tito", role="cashier", pin=""))
    assert r.status_code == 400
    assert conn.execute("SELECT role, active FROM user WHERE id=?", (owner,)).fetchone()[:] == ("owner", 1)
