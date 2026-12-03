import sqlite3

import pytest

from app import stock
from app.stock import StockError
from tests.conftest import batch_id


@pytest.fixture
def setup(conn, make_user, make_item, receive):
    ben = make_user("Ben")
    item = make_item()
    receive(item, lot="A", qty=10, by=ben)
    return ben, item, batch_id(conn, item, "A")


@pytest.mark.parametrize("type,qty", [("receive", -1), ("sale", 1), ("void", -1), ("write_off", 2),
                                      ("adjust", 0), ("correction", 0)])
def test_sign_rules(conn, setup, type, qty):
    ben, _, b = setup
    with pytest.raises(StockError):
        stock.add_movement(conn, batch_id=b, type=type, qty=qty, user_id=ben, reason="x")


@pytest.mark.parametrize("type,qty", [("count", -1), ("adjust", 1), ("write_off", -1), ("correction", 1), ("void", 1)])
def test_reason_required(conn, setup, type, qty):
    ben, _, b = setup
    with pytest.raises(StockError, match="reason"):
        stock.add_movement(conn, batch_id=b, type=type, qty=qty, user_id=ben)


def test_matching_count_needs_no_reason(conn, setup):
    ben, _, b = setup
    stock.add_movement(conn, batch_id=b, type="count", qty=0, counted_qty=10, user_id=ben)
    assert stock.batch_qty(conn, b) == 10


def test_receive_records_who_and_when(conn, setup):
    ben, item, b = setup
    [row] = stock.item_batches(conn, item)
    assert row["received_by_name"] == "Ben" and row["received_at"] and row["qty"] == 10


def test_receive_same_lot_adds_to_batch(conn, setup, receive):
    ben, item, b = setup
    receive(item, lot="a", qty=5, by=ben)  # lot numbers ignore case
    assert stock.batch_qty(conn, b) == 15
    assert len(stock.item_batches(conn, item)) == 1


def test_same_lot_different_expiry_refused(conn, setup, receive):
    ben, item, _ = setup
    with pytest.raises(StockError, match="already recorded"):
        receive(item, lot="A", qty=5, expiry="2030-01-01", by=ben)


def test_expiry_required_for_items_that_expire(conn, setup, receive):
    ben, item, _ = setup
    with pytest.raises(StockError, match="expiry date"):
        receive(item, lot="B", qty=5, expiry=None, by=ben)
    assert conn.execute("SELECT COUNT(*) FROM stock_receipt").fetchone()[0] == 1  # nothing half-saved


def test_no_expiry_item(conn, make_user, make_item, receive):
    ben = make_user("Ben")
    item = make_item("Cotton balls", has_expiry=0)
    receive(item, lot="C1", qty=3, expiry="2030-01-01", by=ben)
    assert stock.item_batches(conn, item)[0]["expiry_date"] is None


def test_qty_is_sum_of_movements(conn, setup):
    ben, item, b = setup
    stock.add_movement(conn, batch_id=b, type="write_off", qty=-3, user_id=ben, reason="broken")
    stock.add_movement(conn, batch_id=b, type="adjust", qty=1, user_id=ben, reason="found")
    assert stock.batch_qty(conn, b) == 8 == stock.item_qty(conn, item)


def test_movements_cannot_be_edited_or_deleted(conn, setup):
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE stock_movement SET qty=99")
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("DELETE FROM stock_movement")
