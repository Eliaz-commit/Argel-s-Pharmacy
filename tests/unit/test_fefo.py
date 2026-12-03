from datetime import date

import pytest

from app import stock, timeutil

TODAY = date(2026, 12, 3)


@pytest.fixture
def env(conn, make_user, make_item):
    user = make_user("Ben")
    item = make_item()

    def batch(lot, expiry, qty):
        r = conn.execute("INSERT INTO stock_receipt(received_at, received_by) VALUES (?, ?)",
                         (timeutil.now_iso(), user)).lastrowid
        b = conn.execute("INSERT INTO batch(item_id, lot_no, expiry_date, receipt_id) VALUES (?, ?, ?, ?)",
                         (item, lot, expiry, r)).lastrowid
        stock.add_movement(conn, batch_id=b, type="receive", qty=qty, user_id=user, receipt_id=r)
        return b

    def alloc(qty, override=False):
        return stock.allocate_fefo(conn, item, qty, TODAY, allow_override=override)

    return batch, alloc


def test_earliest_expiry_first(env):
    batch, alloc = env
    june = batch("B", "2027-06-01", 10)
    march = batch("A", "2027-03-01", 3)
    assert alloc(2) == ([(march, 2)], None)


def test_split_across_batches(env):
    batch, alloc = env
    a = batch("A", "2027-03-01", 3)
    b = batch("B", "2027-06-01", 10)
    assert alloc(5) == ([(a, 3), (b, 2)], None)


def test_no_expiry_batches_last(env):
    batch, alloc = env
    none = batch("N", None, 5)
    a = batch("A", "2027-03-01", 3)
    assert alloc(4) == ([(a, 3), (none, 1)], None)


def test_ties_by_creation_order(env):
    batch, alloc = env
    first = batch("X1", "2027-03-01", 2)
    second = batch("X2", "2027-03-01", 2)
    assert alloc(3) == ([(first, 2), (second, 1)], None)


def test_expired_batches_skipped(env):
    batch, alloc = env
    batch("E", "2026-11-01", 5)
    a = batch("A", "2027-03-01", 3)
    assert alloc(2) == ([(a, 2)], None)


def test_expiry_today_is_still_sellable(env):
    batch, alloc = env
    t = batch("T", "2026-12-03", 1)
    assert alloc(1) == ([(t, 1)], None)


def test_shortfall_needs_override(env):
    batch, alloc = env
    batch("A", "2027-03-01", 3)
    _, problem = alloc(5)
    assert problem["available"] == 3 and problem["expired"] is None


def test_only_expired_left(env):
    batch, alloc = env
    e = batch("E", "2026-11-01", 5)
    _, problem = alloc(1)
    assert problem["available"] == 0 and problem["expired"]["id"] == e


def test_override_uses_good_then_expired_then_goes_below_zero_on_earliest(env):
    batch, alloc = env
    e = batch("E", "2026-11-01", 2)
    a = batch("A", "2027-03-01", 3)
    allocations, problem = alloc(7, override=True)
    assert problem is not None
    assert dict(allocations) == {a: 5, e: 2}
