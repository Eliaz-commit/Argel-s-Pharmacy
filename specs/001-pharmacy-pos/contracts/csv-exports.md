# Contract: CSV Exports

Every export file:
- is UTF-8 with a BOM, so Excel shows ₱ and ñ correctly;
- has a header row and comma separators;
- gives dates and times in Philippine time (`YYYY-MM-DD HH:MM`);
- gives money in pesos with 2 decimals (e.g. `125.50`);
- is named `<kind>_<from>_<to>.csv`, or `<kind>_<date>.csv` for snapshots.

## sales.csv: one row per sale line, for the date range

| Column | Example |
|---|---|
| sale_id | 1042 |
| sold_at | 2026-12-03 14:05 |
| cashier | Ana |
| item | Biogesic 500 mg tablet |
| generic | Paracetamol |
| qty | 4 |
| unit_price | 5.00 |
| line_total | 20.00 |
| batches | `A123:3; B456:1` |
| status | `completed` or `voided` |
| voided_by | Tito |
| void_reason | wrong item |

## stock.csv: one row per batch with quantity ≠ 0, as of now

| Column | Example |
|---|---|
| item | Biogesic 500 mg tablet |
| generic | Paracetamol |
| barcode | 4800000000000 |
| lot_no | A123 |
| expiry_date | 2027-06-30 |
| qty_on_hand | 47 |
| received_by | Ben |
| received_at | 2026-11-20 09:40 |
| last_counted_by | Ana |
| last_counted_at | 2026-12-01 18:02 |
| price | 5.00 |

## expiry.csv: batches expired or expiring within the warning window, quantity > 0

| Column | Example |
|---|---|
| item | Amoxil 500 mg capsule |
| lot_no | L22 |
| expiry_date | 2026-11-01 |
| days_left | -32 |
| qty_on_hand | 12 |
| status | `expired` or `expiring` |
