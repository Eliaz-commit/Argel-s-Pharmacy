"""SC-004: after any mix of stock work, the books add up."""
import random

from app import items, sales, stock
from app.sales import SaleError
from app.stock import StockError


def test_random_sequence_keeps_books_consistent(conn, owner, make_user, make_item, receive):
    rng = random.Random(2026)
    ana = make_user("Ana")
    item_ids = [make_item(f"Item {n}", price=100 * (n + 1)) for n in range(4)]
    for n, it in enumerate(item_ids):
        receive(it, lot=f"L{n}", qty=20, expiry="2030-01-01", by=ana)
    receive(item_ids[0], lot="OLD", qty=5, expiry="2020-01-01", by=ana)  # expired stock

    sale_ids = []
    for step in range(400):
        op = rng.choice(["receive", "sale", "sale", "override", "void", "count", "correct", "write_off"])
        it = rng.choice(item_ids)
        batches = [b["id"] for b in stock.item_batches(conn, it)]
        try:
            if op == "receive":
                receive(it, lot=f"R{step}", qty=rng.randint(1, 15), expiry="2031-06-30", by=ana)
            elif op in ("sale", "override"):
                lines = [{"item_id": i, "qty": rng.randint(1, 12)} for i in rng.sample(item_ids, rng.randint(1, 3))]
                override = {"owner_id": owner, "pin": "9999", "reason": "approved"} if op == "override" else None
                sale_ids.append(sales.complete_sale(conn, ana, lines, 1_000_000, False, override=override))
            elif op == "void" and sale_ids:
                sales.void_sale(conn, rng.choice(sale_ids), owner, "test void")
            elif op == "count":
                stock.record_count(conn, ana, rng.choice(batches), rng.randint(0, 25), "recount")
            elif op == "correct":
                move = conn.execute("SELECT id FROM stock_movement WHERE type='receive' ORDER BY random() LIMIT 1").fetchone()
                stock.correct_receipt_line(conn, ana, move["id"], rng.randint(0, 20), "fix")
            elif op == "write_off":
                stock.write_off(conn, owner, rng.choice(batches), rng.randint(1, 5), "damaged")
        except (SaleError, StockError):
            pass  # refused actions must leave nothing behind; checked below

    assert len(sale_ids) > 50
    for s in conn.execute("SELECT * FROM sale").fetchall():
        lines = conn.execute("SELECT * FROM sale_line WHERE sale_id=?", (s["id"],)).fetchall()
        assert s["total_centavos"] == sum(l["line_total_centavos"] for l in lines)
        assert s["change_centavos"] == s["cash_received_centavos"] - s["total_centavos"]
        for l in lines:
            sold = conn.execute("SELECT COALESCE(SUM(qty), 0) FROM stock_movement WHERE sale_line_id=? AND type='sale'",
                                (l["id"],)).fetchone()[0]
            back = conn.execute("SELECT COALESCE(SUM(qty), 0) FROM stock_movement WHERE sale_line_id=? AND type='void'",
                                (l["id"],)).fetchone()[0]
            assert sold == -l["qty"]
            assert back == (l["qty"] if s["voided_at"] else 0)

    # Only owner-approved sales may take a batch below zero; and the item list agrees with the ledger.
    for b in conn.execute("SELECT id FROM batch").fetchall():
        if stock.batch_qty(conn, b["id"]) < 0:
            assert conn.execute("SELECT 1 FROM stock_movement WHERE batch_id=? AND override_by IS NOT NULL",
                                (b["id"],)).fetchone()
    for row in items.search_items(conn, "", limit=100):
        assert row["qty"] == stock.item_qty(conn, row["id"])
    # Expired stock left the shelf only with an owner's approval.
    old = conn.execute("SELECT id FROM batch WHERE lot_no='OLD'").fetchone()["id"]
    assert not conn.execute("SELECT 1 FROM stock_movement WHERE batch_id=? AND type='sale' AND override_by IS NULL",
                            (old,)).fetchone()
