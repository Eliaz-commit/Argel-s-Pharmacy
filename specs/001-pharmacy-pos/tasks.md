---

description: "Task list for Pharmacy POS & Item Inventory"
---

# Tasks: Pharmacy POS & Item Inventory

**Input**: Design documents from `/specs/001-pharmacy-pos/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Included where the constitution requires them. Principle VI and the Development Workflow require automated tests for money, stock movements, batches, expiry, backup and restore. Role checks and the plain-language error paths are tested with them.

**Organization**: One phase per user story, so each story can be built and checked on its own. Story labels match [spec.md](spec.md).

**Phase order**: Story 2 (items) comes before Story 1 (selling): both are P1, and a sale needs items to sell. The P2 stories follow (3, 4, 7, 8), then the P3 stories (5, 6).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: The user story the task belongs to (US1–US8)
- Paths are from the repository root, following the structure in [plan.md](plan.md)

## Conventions for every task

- **Field rules**: [data-model.md](data-model.md) is the canonical source for field rules. A task that cites `Entity.field` must enforce that field's rule as written there.
- **Routes**: [contracts/ui-routes.md](contracts/ui-routes.md) gives each route's method, role and behaviour.
- **Money**: amounts are parsed and formatted only through `app/money.py`.
- **Time**: timestamps are stored and Philippine days worked out only through `app/timeutil.py`.
- **Errors**: user-facing errors are plain sentences saying what went wrong and what to do (constitution II).
- **Writes**: every write that touches sales or stock runs inside `db.tx()` (constitution IV).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project skeleton and tooling

- [X] T001 Create the folders from plan.md: `app/`, `app/migrations/`, `app/views/` (with empty `app/views/__init__.py`), `app/templates/`, `app/static/`, `tests/unit/`, `tests/integration/`, `scripts/`
- [X] T002 [P] Create `requirements.txt` (`flask>=3,<4`, `waitress>=3,<4`) and `requirements-dev.txt` (`-r requirements.txt`, `pytest>=8`)
- [X] T003 [P] Create `.gitignore` ignoring `.venv/`, `__pycache__/`, `.pytest_cache/`, `*.db`, `*.db-wal`, `*.db-shm`
- [X] T004 [P] Create `pyproject.toml` with `[tool.pytest.ini_options]` setting `testpaths = ["tests"]` and `pythonpath = ["."]`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Database, money, time, sign-in, users, the stock ledger and the base layout that every story uses

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 Implement `app/db.py`:
  - **`connect(path)`**: sets `journal_mode=WAL`, `foreign_keys=ON`, `synchronous=FULL` and `busy_timeout=5000`; uses `sqlite3.Row`.
  - **`tx(conn)`**: a context manager that runs `BEGIN IMMEDIATE`, commits on success and rolls back on any exception.
  - **`migrate(conn)`**: applies `app/migrations/NNN_*.sql` in order, tracking progress in `PRAGMA user_version`, each file in one transaction.
- [X] T006 Write `app/migrations/001_init.sql` creating every table in data-model.md with its constraints:
  - **Checks**: `user.role`, `user.name` (unique, `COLLATE NOCASE`), `item.price_centavos`, `item.reorder_level`, `sale_line.qty`, `sale.total_centavos`, `sale.cash_received_centavos`, `stock_movement.type` and `stock_movement.qty` (sign by type).
  - **Indexes**: partial unique index for `item.barcode`; unique `(batch.item_id, batch.lot_no)`; indexes on `stock_movement(batch_id)`, `stock_movement(user_id, at)`, `sale(sold_at)`, `sale(cashier_id)`, `item(brand_name)`, `item(generic_name)`.
  - **Append-only triggers** (constitution IV):
    - `RAISE(ABORT)` on any DELETE from `sale`, `sale_line` or `stock_movement`.
    - `RAISE(ABORT)` on any UPDATE of `stock_movement` or `sale_line`.
    - On `sale`, an UPDATE is allowed only when `sale.voided_at` is NULL, sets `sale.voided_at`, `sale.voided_by` and `sale.void_reason` together, and changes no other column.
  - **Settings**: seed defaults `setting.backup_keep` = 30, `setting.expiry_warn_days` = 90, `setting.store_name` = "Pharmacy".
- [X] T007 [P] Implement `app/money.py`:
  - **`parse_pesos(text) -> int`** (centavos). Accepts `5`, `5.5`, `5.50`, `₱1,250.00`. Raises `ValueError` with a plain message for blank, negative, more than 2 decimals, or non-numeric input. Uses `Decimal`, never float.
  - **`format_pesos(centavos) -> "₱1,250.00"`**.
  - **`to_csv(centavos) -> "1250.00"`**.
- [X] T008 [P] Implement `app/timeutil.py`:
  - `PH = timezone(timedelta(hours=8))`.
  - `now_iso()` returns UTC ISO-8601.
  - `today_ph()`.
  - `ph_day_bounds(date) -> (start_utc_iso, end_utc_iso)`.
  - `to_ph(iso) -> datetime`.
  - `fmt(iso)` returns e.g. `3 Dec 2026, 2:05 PM`.
- [X] T009 [P] Write `tests/unit/test_money.py`: valid and invalid inputs for `parse_pesos`, round-trips through `format_pesos`/`to_csv`, and no float rounding (e.g. `0.1 + 0.2` style cases).
- [X] T010 [P] Write `tests/unit/test_timeutil.py`: Philippine day bounds include 00:00 and exclude the next 00:00; a UTC time of 16:30 falls on the next Philippine day.
- [X] T011 Implement `app/auth.py`:
  - **`hash_pin`/`verify_pin`**: scrypt with per-user salt, per data-model.md `user.pin_hash`, `user.pin_salt`. Reject PINs that are not 4–6 digits.
  - **`sign_in(conn, user_id, pin)`**: enforces data-model.md `user.active`, `user.failed_attempts`, `user.locked_until` (5 failures lock the user for 5 minutes, with a plain message showing minutes left).
  - **`current_user()`**: from the session.
  - **`login_required` and `owner_required` decorators**: per data-model.md `user.role`. A cashier gets HTTP 403 with "Only the owner can open this page".
  - **`check_owner_override(conn, owner_id, pin) -> owner_id`**: a wrong PIN counts toward that owner's lockout.
  - **`ensure_not_last_owner(conn, user_id)`**: per the data-model.md `user` rule that one active owner must always remain.
- [X] T012 [P] Write `tests/unit/test_auth.py` covering:
  - PIN hash/verify;
  - 4–6 digit rule;
  - lockout after 5 failures and unlock after 5 minutes (inject time);
  - an inactive user cannot sign in;
  - the override check;
  - the last-owner guard.
- [X] T013 Implement the ledger core in `app/stock.py`:
  - **`add_movement(conn, ...)`**: validates data-model.md `stock_movement.batch_id` (required), `stock_movement.type`, `stock_movement.qty` (sign per type) and `stock_movement.reason` (required types), and stamps `stock_movement.at` / `stock_movement.user_id`.
  - **`batch_qty(conn, batch_id)`**: the sum of movements.
  - **`item_batches(conn, item_id)`**: each batch with lot, expiry, quantity, and received by/at, joined through `batch.receipt_id` → `stock_receipt.received_by` / `stock_receipt.received_at`.
  - **`item_qty(conn, item_id)`**: the item's total stock.
  - **`receive(conn, user_id, supplier, note, lines)`**: creates one `stock_receipt` (data-model.md `stock_receipt.received_at`, `stock_receipt.received_by` required; `stock_receipt.supplier`, `stock_receipt.note` optional) and, per line, creates or reuses the batch per data-model.md:
    - `batch.item_id` is required.
    - `batch.lot_no` is required and unique per item; reusing a lot requires the same expiry.
    - `batch.expiry_date` is required iff `item.has_expiry`.
    - `batch.unit_cost_centavos` is optional.
    - `batch.receipt_id` is set to the first receipt.
    - Each line inserts a `receive` movement with `stock_movement.receipt_id`.
- [X] T014 [P] Write `tests/unit/test_stock_ledger.py` covering:
  - movement sign rules per type;
  - reason required for `count`/`adjust`/`write_off`/`correction`/`void`;
  - `receive` creates the batch with received-by user and time;
  - receiving the same lot again adds to that batch;
  - a missing expiry for a `has_expiry` item is refused;
  - `batch_qty` equals the sum of movements;
  - the DB triggers refuse UPDATE/DELETE on `stock_movement`.
- [X] T015 Implement `create_app(config=None)` in `app/__init__.py`:
  - **Data folder**: `TITOPOS_DATA` env, else `%LOCALAPPDATA%\TitoPOS\`, else `config["DATA_DIR"]` for tests.
  - **Secret key**: generated with `secrets.token_hex` on first run and stored in `secret_key.txt` there.
  - **Session**: cookie `HttpOnly`, `SameSite=Lax`, 12-hour lifetime.
  - **Database**: one connection per request on `g`, closed on teardown; `migrate()` runs at startup.
  - **CSRF**: a session token checked on every POST, from a form field or the `X-CSRF-Token` header.
  - **Templates**: Jinja filters `pesos` and `ph`.
  - **Context**: a processor exposing `current_user`.
  - **Blueprints**: registers the blueprints from `app/views/`.
- [X] T016 Create the layout in `app/templates/base.html` and `app/static/app.css`:
  - Large touch-friendly controls, readable on phones.
  - Nav links shown by role.
  - A flash/error area.
  - An empty `{% block banner %}` slot reserved for the backup warning.
  - A generic `app/templates/confirm.html` page (states what will happen, optional reason field, Confirm/Cancel), used by every destructive action (FR-027).
- [X] T017 Implement sign-in and first-run setup in `app/views/auth.py`:
  - `/signin`: pick name from the active users, enter PIN.
  - `/signout`.
  - When no user exists, `/signin` redirects to a setup form that creates the first owner (data-model.md `user.name`, `user.role` = owner) and sets data-model.md `setting.store_name`.
  - Templates: `app/templates/signin.html` and `app/templates/setup.html`.
- [X] T018 Implement user management in `app/views/auth.py`:
  - `/users`, `/users/new`, `/users/<id>/edit` (owner only): add, rename, reset PIN, change role, deactivate.
  - Enforces data-model.md `user.name` (unique) and `user.active`, and calls `ensure_not_last_owner` before demoting or deactivating.
  - Deactivation uses `confirm.html`.
  - Templates: `app/templates/users.html` and `app/templates/user_form.html`.
- [X] T019 Create `run.py`: starts waitress serving `create_app()` on `0.0.0.0:8000` with 6 threads, and prints the local URL.
- [X] T020 Write `tests/conftest.py` fixtures:
  - `app` (temporary `DATA_DIR`, testing on, backup thread off);
  - `client`;
  - `conn`;
  - helpers `make_user(name, role, pin)`, `make_item(**fields)`, `sign_in(client, user)`, `receive(item, lot, qty, expiry, by)` using `app.stock.receive`.
- [X] T021 Write `tests/integration/test_auth_flow.py` covering:
  - first-run setup creates the owner;
  - sign in/out;
  - wrong PIN message;
  - a POST without a CSRF token is refused;
  - `/users` returns 403 for a cashier;
  - the last owner cannot be deactivated.

**Checkpoint**: The app starts, the owner can sign in and add staff, and stock can be received in code. Stories can begin.

---

## Phase 3: User Story 2 - Manage the item list and prices (Priority: P1) 🎯 MVP

**Goal**: The owner adds, edits, re-prices and deactivates items; everyone can search them.

**Independent Test**: Add an item, find it by brand, generic name and barcode, change its price, and confirm an earlier sale line still shows the old price.

- [X] T022 [P] [US2] Write `tests/integration/test_items.py` covering:
  - add an item, then find it by `parac`, the brand, and the exact barcode;
  - a duplicate barcode is refused with the other item's name;
  - a price of 0 or below is refused;
  - after a price change, an existing `sale_line` (inserted directly) keeps its old `unit_price_centavos`;
  - a deactivated item is hidden from `search_items(active_only=True)` but keeps its history;
  - a stale `version` is refused, and the form shows the latest values;
  - a cashier gets 403 on `/items/new`.
- [X] T023 [US2] Create `app/items.py`, a domain module next to `stock.py`/`sales.py` that keeps the views thin:
  - **`search_items(conn, q, active_only)`**: exact barcode match first, then brand or generic name containing `q`, limit 30, each result with price and available non-expired quantity.
  - **`create_item`/`update_item`**: validate data-model.md `item.brand_name` (required), `item.barcode` (unique; the error names the item already using it), `item.price_centavos` (via `money.parse_pesos`, > 0), `item.reorder_level` (≥ 0 or blank), `item.rx_required` and `item.has_expiry`. Both stamp `item.updated_at` / `item.updated_by` and bump `item.version`; `update_item` refuses a stale `item.version`.
  - **`deactivate_item`**: sets data-model.md `item.active` = 0.
- [X] T024 [US2] Implement `app/views/items.py`:
  - `/items` (C): list and search, with total stock per item.
  - `/items/new` and `/items/<id>/edit` (O).
  - `/items/<id>/deactivate` (O), through `confirm.html`.
  - Templates: `app/templates/items.html` and `app/templates/item_form.html`, using peso input and plain error messages.

**Checkpoint**: Items and prices are fully managed.

---

## Phase 4: User Story 1 - Ring up a sale at the counter (Priority: P1) 🎯 MVP

**Goal**: A cashier sells items for cash; stock comes off the earliest-expiring batch; the sale is saved whole or not at all; the owner can void it.

**Independent Test**: With items and stock loaded, sell several items for cash and check the total, change, sales history and per-batch stock (Story 1 acceptance scenarios 1–6).

- [X] T025 [P] [US1] Write `tests/unit/test_fefo.py` against data-model.md Key rules 1–2:
  - earliest expiry first;
  - split across batches;
  - no-expiry batches last;
  - ties by creation order;
  - expired batches skipped;
  - a shortfall reports `needs_override` with the available quantity;
  - only expired stock left reports `needs_override` naming the batch and expiry date;
  - an overridden allocation uses non-expired, then expired, then puts the remainder on the earliest batch.
- [X] T026 [P] [US1] Write `tests/integration/test_sell.py` covering:
  - a completed sale stores `unit_price_centavos`, `total_centavos` and `change_centavos`, with `sale` movements per batch;
  - short cash is refused with "Cash is ₱20.00 short.";
  - an Rx item without `rx_confirmed` is refused;
  - overselling is blocked, then completes with an owner PIN and reason, recording `override_by`;
  - a wrong override PIN counts toward the owner's lockout;
  - **atomicity**: monkeypatch `add_movement` to fail on the second line, and assert no `sale`, `sale_line` or movement rows exist;
  - a void restores the same batches, sets the void fields, and stays visible;
  - a second void is refused;
  - a cashier gets 403 on void;
  - **ledger check (SC-004)**: after the sequence, every batch quantity equals the sum of its movements;
  - an exact-barcode `/sell/lookup` returns that item first.
- [X] T027 [US1] Add `allocate_fefo(conn, item_id, qty, today, allow_override=False) -> (allocations, problem)` to `app/stock.py`, per data-model.md Key rules 1–2.
- [X] T028 [US1] Implement `app/sales.py`:
  - **`complete_sale(conn, cashier_id, lines, cash_received_centavos, rx_confirmed, override=None)`**, all inside one `db.tx()`. It enforces data-model.md:
    - `sale_line.sale_id` and `sale_line.item_id` (required);
    - `sale_line.qty` (> 0);
    - `sale_line.unit_price_centavos` (copied from `item.price_centavos` now);
    - `sale_line.line_total_centavos`;
    - `sale.total_centavos`;
    - `sale.cash_received_centavos` (≥ total, else "Cash is ₱X short.");
    - `sale.change_centavos`;
    - `sale.rx_confirmed` (required when any item has `item.rx_required`);
    - `sale.sold_at` / `sale.cashier_id`.

    It refuses inactive items, calls `allocate_fefo` and inserts `sale` movements with `stock_movement.sale_line_id`. When an override is needed, it requires `auth.check_owner_override` plus a reason, stored in `stock_movement.override_by` / `stock_movement.reason`. It raises `SaleError(messages)` with the plain messages from contracts/ui-routes.md.
  - **`void_sale(conn, sale_id, owner_id, reason)`**, in one `db.tx()`: sets data-model.md `sale.voided_at`, `sale.voided_by`, `sale.void_reason` once (refuses an already-voided sale), and inserts one `void` movement per original `sale` movement with the same batch and opposite sign.
- [X] T029 [US1] Implement `app/views/sell.py`:
  - `/` (sell screen).
  - `/sell/lookup?q=` (JSON from `items.search_items`).
  - `/sell/complete` (JSON POST with `X-CSRF-Token`; returns `{sale_id}` or `{errors}` with HTTP 400).
  - `/sales/<id>` (lines plus batches drawn, and void status with who/when/why).
  - `/sales/<id>/slip`.
  - `/sales/<id>/void` (O, `confirm.html` with a required reason).
- [X] T030 [P] [US1] Write `app/static/sell.js`:
  - The search box keeps focus. A scanner's Enter on an exact barcode match adds 1 unit at once; name results show a tap-to-add list.
  - Each line has +/−/remove; the running total updates.
  - A cash field shows the change due live.
  - An "I checked the prescription" checkbox appears when any Rx item is in the sale.
  - On an override error, an override panel appears (owner name select, PIN, reason).
  - Errors from the server are shown as sent.
  - On success, the slip opens in a new tab and the screen resets.
- [X] T031 [P] [US1] Create templates:
  - `app/templates/sell.html`;
  - `app/templates/sale_detail.html`;
  - `app/templates/slip.html`: CSS `@page` for 58 mm/80 mm, showing `setting.store_name`, date/time, cashier, lines, total, cash and change, and calling `window.print()` on load.

**Checkpoint**: MVP can be demonstrated: items plus selling, void and slips. Before go-live at the store, also finish US3 (receiving) and US8 (backups, constitution IV).

---

## Phase 5: User Story 3 - Receive stock with batch and expiry (Priority: P2)

**Goal**: Staff record deliveries by batch and expiry; every batch shows who received it.

**Independent Test**: Receive 50 units of a new batch, then the item shows 50 more, and the batch shows its expiry and "Received by <name>".

- [X] T032 [P] [US3] Write `tests/integration/test_receive.py` covering:
  - posting `/receive` with two lines creates the receipt, batches and movements, and `/items/<id>` shows each batch with "Received by <name>" and the time;
  - a past expiry date first returns a warning page, then saves on confirm;
  - a missing expiry for a `has_expiry` item is refused;
  - a correction adds a `correction` movement with `corrects_id` and leaves the original visible in history;
  - the movement history lists the user's name on each row.
- [X] T033 [US3] Add `correct_receipt_line(conn, user_id, movement_id, new_qty, reason)` to `app/stock.py`. It inserts a `correction` movement for the difference per data-model.md `stock_movement.corrects_id`, `stock_movement.receipt_id` and `stock_movement.reason`, and refuses a correction that would make the batch negative.
- [X] T034 [US3] Implement in `app/views/stock.py`:
  - **`/receive`** (C): multi-line form of item search + lot + expiry + quantity + optional cost, plus supplier and note. It runs a confirm step when any expiry is already past, then calls `stock.receive`.
  - **`/receipts/<id>/correct`** (C).
  - **`/items/<id>`** (C), the item detail page for FR-017:
    - item info;
    - a batch table (lot, expiry, quantity, received by, received at);
    - the movement history, newest first (date/time, type in plain words, quantity +/−, **staff name**, reason, link to the sale or receipt).
- [X] T035 [P] [US3] Create `app/templates/receive.html`, `app/templates/receipt_correct.html` and `app/templates/item_detail.html`, and link each item in `items.html` to its detail page.

**Checkpoint**: Stock comes in through the app, with names on every batch.

---

## Phase 6: User Story 4 - See what is expiring and what is running low (Priority: P2)

**Goal**: Lists of expired, expiring-soon and low-stock items; the owner can write off stock.

**Independent Test**: Batches expiring in 30 days, 200 days and last week, plus one item under its reorder level, each appear in the right list.

- [X] T036 [P] [US4] Write `tests/integration/test_alerts.py` covering:
  - a batch expiring in 30 days is listed as expiring with days left; one at 200 days is not;
  - a batch expired last week is listed as expired;
  - no-expiry items and empty batches are excluded;
  - an item with reorder level 20 and quantity 15 is listed as low;
  - a write-off is owner-only, needs a reason and confirmation, and lowers stock through a `write_off` movement.
- [X] T037 [US4] Implement in `app/reports.py`:
  - `expiry_lists(conn, today)`: expired and expiring within data-model.md `setting.expiry_warn_days`, quantity > 0 only, with days left.
  - `low_stock(conn)`: active items with quantity ≤ data-model.md `item.reorder_level`.
- [X] T038 [US4] Add `write_off(conn, owner_id, batch_id, qty, reason)` to `app/stock.py`, per data-model.md `stock_movement.type` (`write_off`), `stock_movement.qty` (< 0) and `stock_movement.reason`. It refuses writing off more than the batch holds.
- [X] T039 [US4] Add to `app/views/stock.py`:
  - `/alerts` (C), with three sections: Expired, Expiring soon, Low stock.
  - `/write-off` (O), through `confirm.html`.
  - Templates: `app/templates/alerts.html` and `app/templates/write_off.html`, plus a nav link in `base.html`.

**Checkpoint**: Expiry and reorder lists work.

---

## Phase 7: User Story 7 - Owner checks the store from his phone (Priority: P2)

**Goal**: The owner picks any day on his phone and sees what each staff member did, plus stock and alerts. Pages stay readable offline with an "As of" time.

**Independent Test**: Two cashiers sell and one receives stock on one day. As owner on a phone-sized screen, `/owner/day` for that day shows each person's actions and totals; a cashier is refused.

**Depends on**: US4 (`reports.expiry_lists`, `reports.low_stock`) for `/owner/alerts`.

- [X] T040 [P] [US7] Write `tests/integration/test_owner_views.py` covering:
  - `/owner/day?date=` groups by staff member: sales count and total (voided sales listed separately), voids, receipts, counts, adjustments and write-offs, with Philippine times;
  - a sale at 23:30 Philippine time is on that day, and one at 00:30 is on the next;
  - the page shows "As of";
  - `/owner/day`, `/owner/stock` and `/owner/alerts` return 403 for a cashier.
- [X] T041 [US7] Add `staff_day_activity(conn, ph_date)` to `app/reports.py`. It uses `timeutil.ph_day_bounds` and returns, per user, their sales (with totals) and their stock movements on that day, grouped by type.
- [X] T042 [US7] Implement `app/views/owner.py`:
  - `/owner/day` (default today; previous/next day links and a date picker).
  - `/owner/stock`: items with batches, quantity, received by, and last counted by when available.
  - `/owner/alerts`.
  - All owner-only.
- [X] T043 [P] [US7] Create mobile-first templates `app/templates/owner_day.html`, `app/templates/owner_stock.html` and `app/templates/owner_alerts.html`:
  - single column and large text;
  - an "As of <time>" line;
  - a small inline script that registers `/sw.js`.
- [X] T044 [P] [US7] Write `app/static/sw.js` and serve it at `/sw.js` (route in `app/views/owner.py`, scope `/`). It is network-first for `/owner/*` GET pages, saves each response in the cache, and falls back to the cached copy when the network fails. It does not cache any other path.

**Checkpoint**: The owner can oversee the store from his phone.

---

## Phase 8: User Story 8 - Backups and restore (Priority: P2)

**Goal**: Automatic daily backups to a separate folder, a visible warning when overdue or failed, and a one-step restore.

**Independent Test**: Make a sale, back up, make another sale, then restore. Only the first sale remains, and a `pre_restore` backup exists.

- [X] T045 [P] [US8] Write `tests/integration/test_backup.py` covering:
  - "Back up now" writes a file to `backup_dir` and logs `ok=1`;
  - a missing folder logs `ok=0` with a plain error, the banner shows on the sell page, and a sale still completes;
  - the banner shows when the last success is over 24 h old (insert an old log row);
  - the banner shows when `backup_dir` is not set;
  - **restore round trip**: back up, sell, restore, and the second sale is gone while the first remains;
  - a `pre_restore` file exists after restore and appears in the history;
  - scheduled backups prune to `backup_keep`;
  - a cashier gets 403 on `/backup`.
- [X] T046 [US8] Implement `app/backup.py`:
  - **`backup_now(app, kind)`**: copies the live DB with `sqlite3.Connection.backup` to `titopos_YYYYMMDD_HHMMSS_<kind>.db` in data-model.md `setting.backup_dir`, and logs data-model.md `backup_log.started_at`, `backup_log.finished_at`, `backup_log.kind`, `backup_log.path`, `backup_log.ok` and `backup_log.error` (plain reason, e.g. "Backup folder E:\TitoBackups not found — is the USB drive plugged in?").
  - **Pruning**: scheduled backups are pruned to data-model.md `setting.backup_keep`.
  - **`status(conn)`**: returns the banner text or None, per the data-model.md `backup_log` banner rule and a missing `backup_dir`.
  - **`restore(app, path)`**: checks the file opens as a SQLite DB with the expected tables, runs `backup_now(kind="pre_restore")`, copies the chosen file into the live DB with `Connection.backup`, runs `migrate()`, then re-adds the `pre_restore` log row so it stays in the history.
  - **`start_scheduler(app)`**: a daemon thread that backs up at startup and checks every hour, backing up when the last success is over 24 h old.
- [X] T047 [US8] Wire backups into the app:
  - In `app/__init__.py`: call `start_scheduler` unless testing, and add `backup.status` to the context processor.
  - In `app/templates/base.html`: fill the banner block with a red banner for all users and a "Fix backups" link for owners.
- [X] T048 [US8] Add to `app/views/owner.py`:
  - **`/backup`** (O): set `backup_dir` (checks the folder exists and is writable), history table, and a "Back up now" button.
  - **`/backup/now`** (O, POST).
  - **`/backup/restore`** (O): pick from the files in `backup_dir`; confirm with the exact text from contracts/ui-routes.md; restore.
  - Templates: `app/templates/backup.html` and `app/templates/backup_restore.html`.

**Checkpoint**: Records are protected. Together with US2, US1 and US3, this is the minimum to go live at the store.

---

## Phase 9: User Story 5 - Adjust stock after a physical count (Priority: P3)

**Goal**: Staff enter the counted quantity for a batch; the difference is recorded with a reason; items show who last counted them.

**Independent Test**: Count a batch of 30 as 28 with reason "damaged". The quantity becomes 28, a −2 count movement appears with the name, and the item shows "Last counted by <name>".

- [X] T049 [P] [US5] Write `tests/integration/test_count.py` covering:
  - counting 28 against 30 records `counted_qty=28`, `qty=-2`, the reason and the user;
  - a count that matches still records a `qty=0` movement and updates "Last counted by";
  - a reason is required when the difference is not zero;
  - `/items/<id>` and `/owner/stock` show "Last counted by <name>, <time>".
- [X] T050 [US5] Add to `app/stock.py`:
  - `record_count(conn, user_id, batch_id, counted_qty, reason)`, per data-model.md `stock_movement.counted_qty`, `stock_movement.qty` (counted − system; may be 0 for `count`) and `stock_movement.reason`.
  - `last_counted(conn, item_id) -> (user name, at) | None`.
- [X] T051 [US5] Add `/count` (C) to `app/views/stock.py`: item search, then a batch select showing the system quantity, then the counted quantity and a reason select (Count correction / Damaged / Lost / Other + note). Create `app/templates/count.html`, and show "Last counted by" in `app/templates/item_detail.html` and `app/templates/owner_stock.html`.

**Checkpoint**: Stock counts keep inventory honest, with names.

---

## Phase 10: User Story 6 - Daily sales summary and export (Priority: P3)

**Goal**: Closing-time summary for any date range, and CSV exports.

**Independent Test**: Make three sales and void one. Today's summary shows 2 completed sales, their total, and the void listed separately.

- [X] T052 [P] [US6] Write `tests/integration/test_reports_export.py` covering:
  - the summary counts only completed sales, expected cash = the sum of their totals, voids are listed separately, and the top 10 items are ranked by quantity;
  - `sales.csv`, `stock.csv` and `expiry.csv` start with a UTF-8 BOM, have exactly the columns in contracts/csv-exports.md, use Philippine times, and format pesos as `125.50`;
  - `sales.csv` `batches` reads like `A123:3; B456:1`;
  - a cashier gets 403.
- [X] T053 [US6] Add `sales_summary(conn, from_date, to_date)` and the CSV writers `sales_csv`, `stock_csv` and `expiry_csv` to `app/reports.py`, matching contracts/csv-exports.md column for column.
- [X] T054 [US6] Add `/reports/summary?from=&to=` (O, default today) and `/export/<kind>.csv` (O, `Content-Disposition` filename per contracts/csv-exports.md) to `app/views/owner.py`. Create `app/templates/summary.html` with export buttons.

**Checkpoint**: All user stories work.

---

## Phase 11: Polish & Cross-Cutting Concerns

- [X] T055 [P] Write `tests/integration/test_ledger_invariant.py` (SC-004): run a seeded random sequence of receipts, sales, overrides, voids, counts, corrections and write-offs, then assert each batch quantity equals the sum of its movements, and each sale's `sale` movements sum to −(its line quantities).
- [X] T056 [P] Write `tests/integration/test_performance.py` (SC-002): insert 5,000 items with batches, and assert `/sell/lookup` for a partial name and for a barcode each return in under 1 s.
- [X] T057 [P] Write `scripts/install-startup.ps1`: registers a Windows Task Scheduler task "TitoPOS" that runs `.venv\Scripts\pythonw.exe run.py` from the repository folder at user logon, and sets the power plan to never sleep on AC (`powercfg /change standby-timeout-ac 0`).
- [X] T058 [P] Write `README.md`:
  - a staff walkthrough of 10 minutes or less (sell, receive, count, alerts) in plain language;
  - owner setup: Tailscale and `tailscale serve --bg 8000`, "Add to Home Screen", backup folder, restore;
  - a pointer to quickstart.md.
- [X] T059 List every staff-facing message and button label from `app/templates/` and `app/*.py` in `specs/001-pharmacy-pos/checklists/wording-review.md` for the owner to review before release (constitution Development Workflow).
- [ ] T060 Run `python -m pytest`, then the 13 manual steps in `specs/001-pharmacy-pos/quickstart.md` on the counter PC, including the backup/restore round trip against a real backup on the USB drive. Record the results in `specs/001-pharmacy-pos/checklists/release-check.md`.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: needs Setup, and **blocks every story**.
- **US2 (Phase 3)**: needs Foundational.
- **US1 (Phase 4)**: needs Foundational and **US2**, since `items.search_items` feeds `/sell/lookup`. Its tests seed items and stock through the fixtures.
- **US3 (Phase 5)**: needs Foundational (`stock.receive`). Its item detail page links from US2's `items.html`.
- **US4 (Phase 6)**: needs Foundational only. The write-off works on any batch.
- **US7 (Phase 7)**: needs US4 (`reports.expiry_lists`, `low_stock`). Its day view is most useful once US1 and US3 exist, but it works on any movements.
- **US8 (Phase 8)**: needs Foundational only.
- **US5 (Phase 9)**: needs US3 (`item_detail.html`) and US7 (`owner_stock.html`) for its display changes. The domain function `record_count` needs only Foundational.
- **US6 (Phase 10)**: needs Foundational. `sales.csv` is meaningful after US1.
- **Polish**: after the stories you ship.

### Shared files (do these tasks one at a time, in ID order)

- **`app/stock.py`**: T013 → T027 → T033 → T038 → T050
- **`app/reports.py`**: T037 → T041 → T053
- **`app/views/stock.py`**: T034 → T039 → T051
- **`app/views/owner.py`**: T042 → T044 → T048 → T054
- **`app/views/auth.py`**: T017 → T018
- **`app/__init__.py`**: T015 → T047

### Within each story

The test task is written first and should fail. Then domain functions (`app/*.py`), then views, then templates and static files.

---

## Parallel Opportunities

- **Setup**: T002, T003 and T004 together.
- **Foundational**: T007, T008, T009 and T010 together after T005/T006; T012 alongside T013; T014 after T013.
- **Once Foundational is done**: US2, US3 (domain and tests), US4 and US8 can proceed in parallel. They share only the files listed above.
- **Inside stories**: each story's test task [P] runs alongside its first domain task. Static/template tasks marked [P] (T030, T031, T035, T043, T044) run alongside the view task once its route names are fixed.

## Parallel Example: User Story 1

```text
Task: "T025 Write tests/unit/test_fefo.py"
Task: "T026 Write tests/integration/test_sell.py"
# then T027 → T028 → T029 in order, with these alongside T029:
Task: "T030 Write app/static/sell.js"
Task: "T031 Create sell.html, sale_detail.html, slip.html"
```

## Parallel Example: after Foundational

```text
Developer/agent A: Phase 3 US2 → Phase 4 US1
Developer/agent B: Phase 8 US8 (backup.py, backup views)
Developer/agent C: Phase 6 US4 (reports.expiry_lists, write-off)
```

---

## Implementation Strategy

### MVP first (demo)

1. Phase 1 Setup, then Phase 2 Foundational.
2. Phase 3 US2 (items), then Phase 4 US1 (selling).
3. **Stop and validate**: quickstart steps 1 and 3–6, with stock seeded through receiving in code or after US3.

### First go-live at the store

MVP + **US3** (receiving) + **US8** (backups and restore). The constitution forbids running without backups (principle IV). Then validate quickstart steps 1–7 and 11–12.

### Incremental delivery after go-live

1. US4 (alerts)
2. US7 (owner's phone view, then set up Tailscale)
3. US5 (counts)
4. US6 (summary and exports)
5. Polish

Each step leaves earlier stories working, and the full test suite runs after each one.

---

## Notes

- `app/items.py` is the one module not listed in plan.md's structure. It holds item search and validation so that `views/items.py` and `views/sell.py` both use the same code.
- The data-model.md `stock_movement.qty` rule was refined while writing tasks: a `count` movement may be 0, so a matching count still records who counted.
- Commit after each task or logical group. Stop at any checkpoint to validate the story on its own.
