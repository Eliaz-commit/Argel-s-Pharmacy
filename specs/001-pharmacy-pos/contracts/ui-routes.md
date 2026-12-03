# Contract: Pages and Forms

The app is server-rendered HTML. Every page needs a signed-in user except `/signin`.

- **Roles**: **C** = cashier or owner; **O** = owner only. A cashier opening an O page gets a plain "Only the owner can open this page" message (HTTP 403).
- **POST forms** carry a CSRF token. They redirect on success and re-show the form with plain-language errors on failure (HTTP 400).

| Route | Method | Role | Purpose | Spec |
|---|---|---|---|---|
| `/signin` | GET/POST | — | Pick name, enter PIN | FR-022 |
| `/signout` | POST | C | | |
| `/` | GET | C | Sell screen (home) | Story 1 |
| `/sell/lookup?q=` | GET | C | JSON: matching active items (barcode exact match first, then name/generic contains), each with price and available non-expired stock | FR-004, SC-002 |
| `/sell/complete` | POST | C | Body: lines (item_id, qty), cash_received, rx_confirmed, optional override (owner PIN, reason). Saves the sale in one transaction, or returns errors | FR-005–FR-010, FR-019 |
| `/sales/<id>/slip` | GET | C | Printable slip (58/80 mm) | FR-011 |
| `/sales/<id>` | GET | C | Sale detail with lines and batches | |
| `/sales/<id>/void` | GET/POST | O | Confirm page, then void with reason | FR-012 |
| `/items` | GET | C | Item list and search, with stock totals | FR-017 |
| `/items/new`, `/items/<id>/edit` | GET/POST | O | Add or edit an item; stale `version` is refused | FR-001–FR-003 |
| `/items/<id>/deactivate` | POST | O | After confirmation | FR-027 |
| `/items/<id>` | GET | C | Stock per batch (lot, expiry, quantity, **received by/at**), **last counted by/at**, movement history (type, quantity, **who**, when, reason) | FR-017 |
| `/receive` | GET/POST | C | Delivery form: several lines of item + lot + expiry + quantity (+ cost), supplier; warns and asks to confirm when the expiry is in the past | FR-014 |
| `/receipts/<id>/correct` | GET/POST | C | Correct a receipt line's quantity with a reason (adds a `correction` movement) | Story 3 sc. 3 |
| `/count` | GET/POST | C | Pick item and batch, enter counted quantity and reason | FR-016 |
| `/write-off` | GET/POST | O | Write off a batch quantity with reason, after confirmation | Story 4 sc. 3 |
| `/alerts` | GET | C | Expired, expiring ≤ 90 days, at/below reorder level | FR-018 |
| `/owner/day?date=YYYY-MM-DD` | GET | O | **Mobile-first**. Per staff member: sales (count, total, each sale), voids, receipts, counts, adjustments, write-offs, with times. Defaults to today. Prints "As of <time>". | FR-028, Story 7 |
| `/owner/stock` | GET | O | **Mobile-first** stock list with batches and names | FR-029 |
| `/owner/alerts` | GET | O | **Mobile-first** version of `/alerts` | FR-029 |
| `/reports/summary?from=&to=` | GET | O | Sales count, total, expected cash, voids, top 10 items | FR-020 |
| `/export/<kind>.csv?from=&to=` | GET | O | `sales`, `stock`, `expiry`; see [csv-exports.md](csv-exports.md) | FR-021 |
| `/users`, `/users/new`, `/users/<id>/edit` | GET/POST | O | Add, rename, reset PIN, change role, deactivate (never the last owner) | FR-023 |
| `/backup` | GET | O | Backup folder setting, history, "Back up now" | FR-025 |
| `/backup/now` | POST | O | | |
| `/backup/restore` | GET/POST | O | Pick a file, confirm ("This replaces all data with the copy from <time>. Current data is backed up first."), restore | FR-025 |
| `/sw.js` | GET | — | Service worker; caches only `/owner/*` pages | FR-026 |

## Behaviours the routes must keep

- **Every page**: shows the backup banner (overdue or failed) to all users, with an owner link to `/backup`.
- **`/sell/complete`**: errors are plain language. Examples:
  - "Cash is ₱20.00 short."
  - "Only 3 left of Biogesic 500mg. Ask the owner to approve selling more."
  - "Amoxicillin batch L22 expired on 1 Nov 2026."
  - "Please confirm you checked the prescription."
- **Override**: the owner types their PIN into the cashier's screen. A wrong PIN counts toward the owner's lockout.
- **Barcode exact match on `/`**: adds the item to the sale immediately (one unit) without a list click.
