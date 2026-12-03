"""SC-002: finding an item takes under a second with 5,000 items."""
import time

from app import timeutil


def test_search_with_5000_items_is_fast(login, conn, owner):
    now = timeutil.now_iso()
    conn.execute("BEGIN")
    conn.executemany(
        "INSERT INTO item(brand_name, generic_name, strength_form, barcode, price_centavos, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        [(f"Brand{n:04d}", f"Generic{n % 400}", "500 mg tablet", f"480{n:07d}", 100 + n, now) for n in range(5000)])
    conn.execute("INSERT INTO stock_receipt(received_at, received_by) VALUES (?, ?)", (now, owner))
    conn.executemany("INSERT INTO batch(item_id, lot_no, expiry_date, receipt_id) VALUES (?, 'L1', '2030-01-01', 1)",
                     [(n,) for n in range(1, 5001)])
    conn.executemany("INSERT INTO stock_movement(batch_id, type, qty, at, user_id, receipt_id) VALUES (?, 'receive', 50, ?, ?, 1)",
                     [(n, now, owner) for n in range(1, 5001)])
    conn.execute("COMMIT")

    c = login(owner)
    for q in ("Generic12", "brand4", "4800004321", "tablet"):
        t = time.perf_counter()
        rows = c.get(f"/sell/lookup?q={q}").json
        took = time.perf_counter() - t
        assert rows and took < 1.0, (q, took)
    assert c.get("/sell/lookup?q=4800004321").json[0]["barcode_match"]
