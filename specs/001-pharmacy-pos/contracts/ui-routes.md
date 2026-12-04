# Contract: Pages, Actions and Routes

The app is a Next.js App Router site. Every page needs a signed-in user except `/signin` and `/setup` (first run only).

- **Roles**: **C** = cashier or owner; **O** = owner only.
  - A cashier opening an O page sees only the plain message "Only the owner can open this page."
  - O actions are refused by the domain function itself, not only by the page (research decision 5).
- **Kinds of entry point**:
  - **Page**: a Server Component, read-only.
  - **Action**: a Server Action, the only way to change data. Same-origin POST only (research decision 14). On success it redirects or shows a success toast. On failure it re-shows the form with plain-language errors next to the fields.
  - **Route**: a GET route handler that changes nothing (JSON or CSV).
- **Destructive actions** (void, deactivate, write-off, restore) open a **ConfirmDialog** that says what will happen before the action runs.
- **URLs** stay the same as in the first build wherever possible.

| Path | Kind | Role | Purpose | Spec |
|---|---|---|---|---|
| `/setup` | Page + Action `setupStore` | — | First run only: store name, first owner's name and PIN. Redirects to `/signin` once an owner exists | FR-022 |
| `/signin` | Page + Action `signIn` | — | Pick name, enter PIN on the PIN pad. Opening it clears the owner-pages offline cache | FR-022 |
| (any staff page) | Action `signOut` | C | Sign out; clears the offline cache | |
| `/` | Page (client sell screen) | C | Sell screen (home), with today's 10 latest sales | Story 1 |
| `/sell/lookup?q=` | Route (JSON) | C | Matching active items (barcode exact match first, then name/generic contains), each with price and available non-expired stock | FR-004, SC-002 |
| `/` | Action `completeSale` | C | Input: lines (item id, qty), cash received, Rx confirmed, optional override (owner PIN, reason). Saves the sale in one transaction, or returns the errors and whether an override would allow it | FR-005–FR-010, FR-019 |
| `/sales/[id]` | Page | C | Sale detail with lines and the batches each drew from | |
| `/sales/[id]` | Action `voidSale` | O | ConfirmDialog with a required reason, then void | FR-012 |
| `/sales/[id]/slip` | Page (print only) | C | Printable slip (`?w=58` or `?w=80`), opens the print dialog | FR-011 |
| `/items` | Page | C | Item list and search, with stock totals and status badges | FR-017 |
| `/items/new`, `/items/[id]/edit` | Page + Action `saveItem` | O | Add or edit an item. A stale `version` is refused with "Someone else changed this item while you were editing. The latest details are shown below. Please make your change again." | FR-001–FR-003 |
| `/items/[id]` | Page + Actions `deactivateItem` / `activateItem` | C (actions O) | Stock per batch (lot, expiry, quantity, **received by/at**), **last counted by/at**, movement history (type, quantity, **who**, when, reason) | FR-017, FR-027 |
| `/receive` | Page + Action `receiveDelivery` | C | Delivery form: lines of item + lot + expiry + quantity (+ cost), supplier, note. Warns and asks to confirm when an expiry is in the past | FR-014 |
| `/receipts/[id]/correct` | Page + Action `correctReceiptLine` | C | Correct a receipt line's quantity with a reason (adds a `correction` movement) | Story 3 sc. 3 |
| `/count` | Page + Action `recordCount` | C | Pick item and batch, enter the counted quantity and a reason (no reason needed when it matches) | FR-016 |
| `/write-off` | Page + Action `writeOff` | O | Write off a batch quantity with a reason, after confirmation | Story 4 sc. 3 |
| `/alerts` | Page | C | Expired, expiring ≤ 90 days, at/below reorder level | FR-018 |
| `/owner/day?date=YYYY-MM-DD` | Page (phone-first) | O | Per staff member: sales (count, total, each sale), voids, receipts, counts, adjustments, write-offs, with times. Defaults to today. Shows "As of <time>" | FR-028, Story 7 |
| `/owner/stock` | Page (phone-first) | O | Stock list with batches and names | FR-029 |
| `/owner/alerts` | Page (phone-first) | O | Phone version of `/alerts` | FR-029 |
| `/reports/summary?from=&to=` | Page | O | Sales count, total, expected cash, voids, top 10 items, export links | FR-020 |
| `/export/sales.csv`, `/export/stock.csv`, `/export/expiry.csv` (`?from=&to=`) | Route (CSV download) | O | See [csv-exports.md](csv-exports.md) | FR-021 |
| `/users`, `/users/new`, `/users/[id]/edit` | Page + Actions `saveUser` / `deactivateUser` / `activateUser` | O | Add, rename, reset PIN, change role, deactivate (never the last active owner) | FR-023 |
| `/backup` | Page + Actions `setBackupFolder` / `backupNow` | O | Backup folder (checked for write access), history, "Back up now" | FR-025 |
| `/backup/restore` | Page + Action `restoreBackup` | O | Pick a backup. ConfirmDialog: "This replaces all data with the copy from <time>. Current data is backed up first." Then restore and sign everyone out | FR-025 |
| `/sw.js` | Static (`public/`) | — | Service worker; caches only `/owner/*` pages and `/_next/static/` files | FR-026 |

## Behaviours the pages and actions must keep

- **Every staff page**: shows the backup banner (no folder, overdue or failed) to all users, with an owner link to `/backup`.
- **`completeSale`** errors are plain language, word for word as in the first build. Examples:
  - "Cash is ₱20.00 short."
  - "Only 3 left of Biogesic 500mg. Ask the owner to approve selling more."
  - "Amoxicillin batch L22 expired on 1 Nov 2026. Ask the owner…"
  - "Please confirm you checked the prescription."
- **Override**: the owner types their PIN into the cashier's screen (override panel on the sell screen). A wrong PIN counts toward the owner's lockout.
- **Barcode exact match on `/`**: Enter adds the item to the sale immediately (one unit) without a list click, then clears and refocuses the search box.
- **Owner pages** link to each other with plain links (full page loads) so the offline copy works (research decision 6).
- **Wording**: all messages listed in [../checklists/wording-review.md](../checklists/wording-review.md) are kept word for word.
