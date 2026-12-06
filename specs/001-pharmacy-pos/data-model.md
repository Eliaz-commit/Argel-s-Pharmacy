# Data Model: Pharmacy POS & Item Inventory

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

Conventions:
- Every table has `id INTEGER PRIMARY KEY`.
- Money is an integer number of centavos (`*_centavos`).
- Timestamps are UTC ISO-8601 text (`*_at`).
- "Who" columns reference `user.id`.
- Booleans are `0`/`1`.

## user

| Field | Type | Rules |
|---|---|---|
| name | text | required, unique (case-insensitive), shown everywhere staff names appear |
| role | text | `owner` or `cashier` |
| pin_hash, pin_salt | blob | scrypt; PIN is 4–6 digits |
| active | bool | inactive users cannot sign in; never deleted (history keeps their name) |
| failed_attempts, locked_until | int, text | 5 failures → locked 5 minutes |
| created_at | text | |

There must always be at least one active owner. The system refuses to deactivate or demote the last one.

## item

| Field | Type | Rules |
|---|---|---|
| brand_name | text | required |
| generic_name | text | optional |
| strength_form | text | e.g. "500 mg tablet" |
| unit | text | e.g. "tablet", "bottle", "box" |
| barcode | text | optional, **unique** when present |
| price_centavos | int | > 0 |
| reorder_level | int | optional, ≥ 0 |
| rx_required | bool | prescription reminder at sale (FR-019) |
| has_expiry | bool | if 1, receiving requires an expiry date |
| active | bool | inactive items are hidden from selling, keep history |
| version | int | incremented on each edit; a save with a stale version is refused (two-editor edge case) |
| updated_at, updated_by | text, user | |

Indexes: `barcode` (unique, partial where not null), `brand_name`, `generic_name`.

## batch

| Field | Type | Rules |
|---|---|---|
| item_id | item | required |
| lot_no | text | required; unique per item |
| expiry_date | text (YYYY-MM-DD) | required if `item.has_expiry`, else null |
| receipt_id | stock_receipt | the receipt that first created it, which also gives **received by** and **received at** |
| unit_cost_centavos | int | optional |

**Quantity on hand** is derived: `SUM(stock_movement.qty) WHERE batch_id = ?`. It is never stored.
**Expired** means `expiry_date < today (Philippine time)`.

## stock_receipt

One delivery entry.

| Field | Type | Rules |
|---|---|---|
| received_at, received_by | text, user | required |
| supplier | text | optional |
| note | text | optional |

Its lines are the `receive` movements that point to it.

## sale

| Field | Type | Rules |
|---|---|---|
| sold_at, cashier_id | text, user | required |
| total_centavos | int | = sum of lines; > 0 |
| cash_received_centavos | int | ≥ total |
| change_centavos | int | = cash − total |
| rx_confirmed | bool | 1 if any line's item is `rx_required` (the sale cannot complete otherwise) |
| voided_at, voided_by, void_reason | text, user, text | null until voided; set **once**, all three together; never cleared |

## sale_line

| Field | Type | Rules |
|---|---|---|
| sale_id, item_id | sale, item | required |
| qty | int | > 0 |
| unit_price_centavos | int | the item price **at the time of sale** |
| line_total_centavos | int | qty × unit price |

The batches a line drew from are its `sale` movements (`stock_movement.sale_line_id`).

## stock_movement (append-only ledger)

| Field | Type | Rules |
|---|---|---|
| batch_id | batch | required |
| type | text | `receive`, `sale`, `void`, `count`, `adjust`, `write_off`, `correction` |
| qty | int | signed. `receive` > 0; `sale` < 0; `void` > 0; `write_off` < 0; `adjust`/`correction` non-zero, either sign; `count` may be 0 (the count matched, which still records who counted) |
| at, user_id | text, user | **who and when**, shown on every inventory line (FR-017) |
| reason | text | required for `count`, `adjust`, `write_off`, `correction`, `void`, and any override |
| receipt_id | stock_receipt | set for `receive` and `correction` of a receipt line |
| sale_line_id | sale_line | set for `sale` and `void` |
| corrects_id | stock_movement | set for `correction`: the movement it corrects |
| override_by | user | the owner who approved selling expired stock or more than the stock on hand; null otherwise |
| counted_qty | int | for `count`: the quantity staff counted (qty = counted − system quantity) |

No UPDATE or DELETE is ever run on this table.

Derived values:
- **Last counted by/at** for an item: the latest `count` movement over its batches.
- **Item stock**: the sum over its batches.

## backup_log

| Field | Type | Rules |
|---|---|---|
| started_at, finished_at | text | |
| kind | text | `scheduled`, `manual`, `pre_restore` |
| path | text | backup file written |
| ok | bool | |
| error | text | plain-language reason when not ok |

**Banner rule**: shown if the latest `ok` backup is over 24 h old, or the latest attempt failed.

## setting

Key/value pairs: `backup_dir`, `backup_keep` (default 30), `expiry_warn_days` (default 90), `store_name` (printed on slip).

## State transitions

- **Sale**: `completed` → `voided` (owner only, reason required). A void inserts one `void` movement for each original `sale` movement, with the same batch and the opposite sign, in the same transaction that sets the void fields. A sale cannot be voided twice.
- **Item / User**: `active` ↔ `inactive`, owner only, with confirmation.
- **Batch**: no status field. "Expired", "expiring soon" (within `expiry_warn_days`) and "empty" (quantity 0) are worked out from its dates and movements.

## Key rules (tested)

1. **FEFO**: allocate across non-expired batches with quantity > 0, earliest expiry first; no-expiry batches last; ties broken by lot creation order.
2. **Override needed** when the requested quantity is more than the total non-expired quantity. The owner's PIN plus a reason is required. Expired batches are used only after non-expired ones, and stock below zero goes on the earliest batch.
3. **Ledger check**: each batch's quantity equals the sum of its movements, and the `sale` movements of every completed sale add up to −(its line quantities) (SC-004).
4. **Prices**: changing `item.price_centavos` never touches existing `sale_line` rows.
