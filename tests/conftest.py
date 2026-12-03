import pytest

from app import auth, create_app, db, stock, timeutil

CSRF = "test-csrf"


@pytest.fixture
def app(tmp_path):
    return create_app({"TESTING": True, "BACKUPS": False, "DATA_DIR": tmp_path / "data"})


@pytest.fixture
def conn(app):
    c = db.connect(app.config["DB_PATH"])
    yield c
    c.close()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def make_user(conn):
    def make(name="Ana", role="cashier", pin="1234"):
        return auth.create_user(conn, name, role, pin)
    return make


@pytest.fixture
def owner(make_user):
    return make_user("Tito", "owner", "9999")


@pytest.fixture
def make_item(conn):
    def make(brand="Biogesic", price=500, **kw):
        fields = dict(brand_name=brand, generic_name="", strength_form="", unit="tablet", barcode=None,
                      price_centavos=price, reorder_level=None, rx_required=0, has_expiry=1,
                      updated_at=timeutil.now_iso())
        fields.update(kw)
        cols = ", ".join(fields)
        return conn.execute(f"INSERT INTO item({cols}) VALUES ({', '.join('?' * len(fields))})",
                            tuple(fields.values())).lastrowid
    return make


@pytest.fixture
def receive(conn):
    def rec(item_id, lot="A", qty=10, expiry="2099-12-31", by=None, cost=None):
        by = by or conn.execute("SELECT id FROM user ORDER BY id LIMIT 1").fetchone()[0]
        return stock.receive(conn, by, [dict(item_id=item_id, lot_no=lot, qty=qty, expiry_date=expiry,
                                             unit_cost_centavos=cost)])
    return rec


@pytest.fixture
def login(client):
    def sign(user_id):
        with client.session_transaction() as s:
            s["uid"] = user_id
            s["csrf"] = CSRF
        return client
    return sign


def form(**kw):
    """Form data with the CSRF token added."""
    return {"csrf": CSRF, **kw}


def batch_id(conn, item_id, lot):
    return conn.execute("SELECT id FROM batch WHERE item_id=? AND lot_no=?", (item_id, lot)).fetchone()[0]
