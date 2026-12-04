---

description: "Task list for Pharmacy POS & Item Inventory (Next.js re-plan)"
---

# Tasks: Pharmacy POS & Item Inventory

**Input**: Design documents from `/specs/001-pharmacy-pos/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Re-plan**: This list replaces the Python/Flask task list, which was completed in commit `eb1b2ff`. The new stack is Next.js 16, React 19, TypeScript, Tailwind 4 and `node:sqlite` (plan.md). The spec, data model and CSV formats are unchanged.

**Tests**: Included where the constitution requires them. Principle VI and the Development Workflow require automated tests for money, stock movements, batches, expiry, backup and restore. The 17 Python test files (114 cases with parameters) are ported to Vitest case by case. Role rules are tested through the domain functions (research decision 5).

**Organization**: One phase per user story, so each story can be built and checked on its own. Story labels match [spec.md](spec.md).

**Phase order**: Story 2 (items) comes before Story 1 (selling): both are P1, and a sale needs items to sell. The P2 stories follow (3, 4, 7, 8), then the P3 stories (5, 6).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: The user story the task belongs to (US1–US8)
- Paths are from the repository root, following the structure in [plan.md](plan.md)

## Conventions for every task

- **Field rules**: [data-model.md](data-model.md) is the canonical source for field rules. A task that cites `Entity.field` must enforce that field's rule as written there.
- **Routes**: [contracts/ui-routes.md](contracts/ui-routes.md) gives each path's kind (Page, Action, Route), role and behaviour.
- **Porting reference**: the Python build is the reference for behaviour, edge cases and exact wording. Read it with `git show eb1b2ff:<path>`, e.g. `git show eb1b2ff:app/sales.py`.
- **Money**: amounts are parsed and formatted only through `src/lib/money.ts`. No floating-point maths on amounts.
- **Time**: timestamps are stored and Philippine days worked out only through `src/lib/time.ts`.
- **Writes**: every write that touches sales or stock runs inside `tx(db, fn)`. `fn` is synchronous, with no `await` inside (research decision 13).
- **Roles**: owner-only domain functions take the acting user and call `assertOwner(actor)`. Pages also check the role, but that check alone is not enough.
- **Errors and wording**: user-facing errors are plain sentences saying what went wrong and what to do (constitution II). They are kept word for word from [checklists/wording-review.md](checklists/wording-review.md).
- **Look**: pages use only the components in `src/components/` and the `@theme` tokens in `src/app/globals.css` (research decision 12), with lucide icons. No hard-coded colours in pages.
- **Server-only**: `src/lib/` files import `server-only`. Client components never import from `src/lib/` except types.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Replace the Python skeleton with the Next.js project and tooling

- [X] T001 Remove the Python build from the working tree: `app/`, `run.py`, `requirements.txt`, `requirements-dev.txt`, `pyproject.toml`, and every `tests/**/*.py`. Next.js would treat a root `app/` folder as its app directory and ignore `src/app/`. The Python code stays available through `git show eb1b2ff:<path>` as the porting reference.
- [X] T002 Create `package.json` and install the packages from plan.md Technical Context.
  - **Basics**: name `titopos`, `"private": true`, `"packageManager": "pnpm@12.10.1"`, `"engines": {"node": ">=24"}`.
  - **Scripts**: `dev` = `next dev -p 8000`, `build` = `next build`, `start` = `next start -H 0.0.0.0 -p 8000`, `lint` = `eslint`, `typecheck` = `tsc --noEmit`, `test` = `vitest run`.
  - **Runtime packages**: `next@^16.5`, `react@^19`, `react-dom@^19`, `lucide-react`, `zod`, `server-only`.
  - **Dev packages**: `typescript`, `tailwindcss@^4`, `@tailwindcss/postcss`, `eslint@^9`, `eslint-config-next`, `vitest`, `@types/node@^24`, `@types/react`, `@types/react-dom`.
  - Commit `pnpm-lock.yaml`.
- [X] T003 [P] Create the TypeScript, Next.js and lint config:
  - `tsconfig.json`: strict; `moduleResolution: "bundler"`; `paths` `@/*` → `src/*`; the `next` plugin.
  - `next.config.ts`: empty config for now. Research Risks 2 may add `serverActions.allowedOrigins` later.
  - `postcss.config.mjs`: `@tailwindcss/postcss`.
  - `eslint.config.mjs`: flat config from `eslint-config-next`.
- [X] T004 [P] Create `vitest.config.ts`:
  - Node environment; includes `tests/**/*.test.ts`.
  - Alias `@` → `src`, and `server-only` → `tests/stubs/server-only.ts` (an empty module).
  - Sets `TITOPOS_NO_BACKUPS=1` so no backup timer starts in tests.
- [X] T005 [P] Update `.gitignore`:
  - Add `node_modules/`, `.next/`, `next-env.d.ts`, `*.tsbuildinfo` and `coverage/`.
  - Keep `*.db`, `*.db-wal`, `*.db-shm`, and `.venv/` (the old virtual environment may still be on disk).
  - Drop the Python-only cache lines.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Database, money, time, sign-in, sessions, users, the stock ledger, the design system and the app shell that every story uses

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T006 Copy `app/migrations/001_init.sql` **unchanged** from `eb1b2ff` to `src/lib/migrations/001_init.sql`.
  - It already enforces data-model.md `user.name`, `user.role`, `item.price_centavos`, `item.reorder_level`, `item.barcode`, `batch.lot_no`, `sale_line.qty`, `sale.total_centavos`, `sale.cash_received_centavos`, `stock_movement.type`, `stock_movement.qty` and `stock_movement.override_by`.
  - It has the append-only triggers on `sale`, `sale_line` and `stock_movement`, and the set-once rule for `sale.voided_at`, `sale.voided_by` and `sale.void_reason`.
  - It seeds `setting.backup_keep`, `setting.expiry_warn_days` and `setting.store_name`.
  - Do not edit it. Later schema changes go in new numbered files.
- [X] T007 Implement `src/lib/db.ts` on `node:sqlite` `DatabaseSync`:
  - **`dataDir()`**: `TITOPOS_DATA` if set, else `%LOCALAPPDATA%\TitoPOS\`; the folder is created if missing.
  - **`openDb(path)`**: sets `journal_mode=WAL`, `foreign_keys=ON`, `synchronous=FULL` and `busy_timeout=5000`.
  - **`getDb()`**: one connection per process, kept on `globalThis`, migrated on first open. `closeDb()`/`reopenDb()` support restore.
  - **`tx(db, fn)`**: joins an open transaction (`db.isTransaction`). Otherwise it runs `BEGIN IMMEDIATE`, commits, or rolls back on any throw. It throws if `fn` returns a Promise.
  - **`migrate(db)`**: applies `src/lib/migrations/NNN_*.sql` in order, tracked in `PRAGMA user_version`, each file in one transaction.
  - **`getSetting`/`setSetting`**.
- [X] T008 [P] Implement `src/lib/money.ts`:
  - **`parsePesos(text) → centavos`**: accepts `5`, `5.5`, `5.50`, `₱1,250.00`. Parses the text as a string, with no float maths. Error messages are word for word from `eb1b2ff:app/money.py`.
  - **`formatPesos(c)`**: returns e.g. `₱1,250.00`; negative amounts work.
  - **`toCsv(c)`**: returns e.g. `1250.00`.
- [X] T009 [P] Implement `src/lib/time.ts`:
  - `utcNow()`, which tests can replace.
  - `nowIso`, `todayPh`, `phDayBounds(date) → [startUtcIso, endUtcIso)` (fixed UTC+8), `toPh`.
  - Formatters through `Intl.DateTimeFormat` with `Asia/Manila`: `fmt` (`3 Dec 2026, 2:05 PM`), `fmtDate`, `fmtTime`, `csvTime`.
- [X] T010 [P] Write `tests/unit/money.test.ts`, porting `test_money.py`: valid and invalid inputs, round trips, and no float rounding.
- [X] T011 [P] Write `tests/unit/time.test.ts`, porting `test_timeutil.py`: day bounds include 00:00 and exclude the next 00:00; a UTC time of 16:30 falls on the next Philippine day.
- [X] T012 Implement `src/lib/auth.ts`:
  - **PINs**: `checkPinFormat`, then `hashPin`/`verifyPin` with `scryptSync` (N=2^14, r=8, p=1, 32 bytes, per-user salt), per data-model.md `user.pin_hash`, `user.pin_salt`. This is the same format as the Python build.
  - **`createUser(db, name, role, pin)`**: per data-model.md `user.name` (unique, case-insensitive) and `user.role`.
  - **`signIn(db, userId, pin)`**: enforces data-model.md `user.active`, `user.failed_attempts` and `user.locked_until` (5 failures lock the user for 5 minutes, with a plain message showing minutes left).
  - **`checkOwnerOverride(db, ownerId, pin)`**: a wrong PIN counts toward that owner's lockout.
  - **`ensureNotLastOwner`**: the data-model.md `user` rule.
  - **`assertOwner(actor)`**: throws `AuthError("Only the owner can do this.")`.
  - **`AuthError`**.
- [X] T013 Implement `src/lib/session.ts`:
  - **Cookie**: HMAC-SHA256-signed with the key in `secret_key.txt` in `dataDir()`, created on first run. It holds the user id and sign-in time; httpOnly, `SameSite=Lax`, `Secure` when `x-forwarded-proto` is `https`; expires after 12 hours.
  - **`getCurrentUser()`**: reads the cookie with `cookies()`, verifies it, and loads the user. Returns null if the user is inactive or missing.
  - **`requireUser()`**: redirects to `/signin`.
  - **`requireOwner()`**: renders "Only the owner can open this page." for cashiers.
  - **`startSession(userId)`** / **`endSession()`**.
  - **`rotateSecret()`**: signs everyone out; used by restore.
- [X] T014 [P] Write `tests/unit/auth.test.ts`, porting `test_auth.py`:
  - PIN hash/verify, and the 4–6 digit rule;
  - lockout after 5 failures and unlock after 5 minutes (inject time);
  - an inactive user cannot sign in;
  - the override check, the last-owner guard, and `assertOwner`;
  - session sign/verify: a tampered or expired cookie is refused.
- [X] T015 Implement the ledger core in `src/lib/stock.ts`:
  - **`addMovement`**: validates data-model.md `stock_movement.batch_id`, `stock_movement.type`, `stock_movement.qty` (sign per type) and `stock_movement.reason` (required types), and stamps `stock_movement.at` / `stock_movement.user_id`.
  - **Quantities**: `batchQty`, `itemQty`.
  - **`itemBatches`**: lot, expiry, quantity, and received by/at through data-model.md `batch.receipt_id` → `stock_receipt.received_by` / `stock_receipt.received_at`. Ordered by expiry, with no-expiry last.
  - **`itemHistory`**: newest first, with each person's name.
  - **`receive(db, userId, lines, supplier, note)`**: creates one `stock_receipt` per data-model.md `stock_receipt.received_at`, `stock_receipt.received_by`, `stock_receipt.supplier` and `stock_receipt.note`. Per line, it creates or reuses the batch per data-model.md:
    - `batch.item_id` is required.
    - `batch.lot_no` is unique per item; reusing a lot needs the same expiry.
    - `batch.expiry_date` is required iff `item.has_expiry`.
    - `batch.unit_cost_centavos` is optional.
    - Each line inserts a `receive` movement with `stock_movement.receipt_id`.
- [X] T016 [P] Write `tests/unit/stock-ledger.test.ts`, porting `test_stock_ledger.py`:
  - sign rules and required reasons;
  - receive creates the batch with received-by and time;
  - the same lot adds to the batch;
  - a missing expiry is refused;
  - `batchQty` equals the sum of movements;
  - the triggers refuse UPDATE/DELETE on `stock_movement`.
- [X] T017 Write `tests/helpers.ts`, mirroring `eb1b2ff:tests/conftest.py`:
  - `makeDb()`: a temporary data folder and migrated database per test, set through `TITOPOS_DATA`.
  - Fixtures: `owner` ("Tito", owner, PIN 9999), `makeUser`, `makeItem`, `receive(item, lot, qty, expiry, by)` and `batchId(db, itemId, lot)`.
  - `setNow(iso)`, to move time for lockouts, expiry and day tests.
- [X] T018 Create the design system tokens and root layout:
  - **`src/app/globals.css`**: `@import "tailwindcss"` plus the `@theme` tokens from research decision 12 (colours, radii, shadows); base text 16 px; visible focus rings; tabular numbers utility; `@media print` hides app chrome.
  - **`src/app/layout.tsx`**: `<html lang="en">`; Figtree (headings) and Inter (text) through `next/font/google`; title "Pharmacy POS".
- [X] T019 [P] Create the shared components in `src/components/`, per research decision 12:
  - `Button.tsx`: primary, secondary, danger and ghost; at least 48 px tall; pending state through `useFormStatus`.
  - `Card.tsx`.
  - `Field.tsx`: label, hint, error, with `aria-describedby`.
  - `Input.tsx`: includes a peso-prefixed variant.
  - `Select.tsx`.
  - `Badge.tsx`: expired, expiring, low, rx, ok.
  - `Table.tsx`: sticky header; amounts right-aligned with tabular numbers.
  - `EmptyState.tsx`.
  - `Banner.tsx`.
  - `Toast.tsx`.
  - `ConfirmDialog.tsx`: native `<dialog>`; states what will happen; optional required reason field; Confirm/Cancel.
  - `PinPad.tsx`: big digit keys; keyboard typing also works.
- [X] T020 Create `src/proxy.ts`. It redirects requests without a session cookie to `/signin`. The open paths are `/signin`, `/setup`, `/sw.js`, `/_next/` and `favicon.ico`. The real checks stay in pages, actions and routes (research decision 14).
- [X] T021 Create the staff app shell in `src/app/(staff)/layout.tsx` with `src/components/AppShell.tsx`:
  - It calls `requireUser()`. Store name from data-model.md `setting.store_name`.
  - **PC**: a left sidebar with lucide icons and labels. Owner-only links (Staff activity, Summary, Write-off, Staff, Backup) are hidden from cashiers.
  - **Below 768 px**: a top bar with a scrolling tab row.
  - The signed-in name, and a sign-out button (`signOut` action).
  - An empty banner slot, filled by US8.
- [X] T022 Implement first-run setup and sign-in:
  - **`src/lib/actions/auth.ts`**:
    - `setupStore`: only when no user exists; creates the first owner per data-model.md `user.name` and `user.role` = owner, and sets `setting.store_name`.
    - `signIn`: the zod-checked user id and PIN, then `auth.signIn` and `startSession`.
    - `signOut`.
  - **`src/app/setup/page.tsx`**.
  - **`src/app/signin/page.tsx`**: active staff names as large buttons, then the `PinPad`. A small client script clears the `owner-pages` cache (research decision 6). With no users, it redirects to `/setup`.
- [X] T023 Implement staff management:
  - **Domain functions** added to `src/lib/auth.ts`: `updateUser` (rename, role, reset PIN) and `setUserActive`, all owner-only (`assertOwner`). They enforce data-model.md `user.name` (unique) and `user.active`, and call `ensureNotLastOwner` before a demotion or deactivation.
  - **Actions** in `src/lib/actions/users.ts`: `saveUser`, `deactivateUser` (through `ConfirmDialog`), `activateUser`.
  - **Pages**: `src/app/(staff)/users/page.tsx`, `src/app/(staff)/users/new/page.tsx`, `src/app/(staff)/users/[id]/edit/page.tsx`.
- [X] T024 Write `tests/integration/auth-flow.test.ts`, porting `test_auth_flow.py` at the domain level:
  - setup creates the owner, and setup is refused once an owner exists;
  - sign-in with the right PIN, and the wrong-PIN message;
  - a cashier is refused by `updateUser`/`setUserActive`;
  - the last owner cannot be deactivated or demoted.

  The old "POST without CSRF token" case is dropped: Server Actions get same-origin protection from Next.js (research decision 14).

**Checkpoint**: `pnpm dev` starts; the owner can set up the store, sign in and add staff; stock can be received in code; `pnpm test` passes. Stories can begin.

---

## Phase 3: User Story 2 - Manage the item list and prices (Priority: P1) 🎯 MVP

**Goal**: The owner adds, edits, re-prices and deactivates items; everyone can search them.

**Independent Test**: Add an item, find it by brand, generic name and barcode, change its price, and confirm an earlier sale line still shows the old price.

- [X] T025 [P] [US2] Write `tests/integration/items.test.ts`, porting `test_items.py`:
  - find an item by `parac`, the brand and the exact barcode;
  - a duplicate barcode is refused with the other item's name;
  - a price of 0 or below is refused;
  - after a price change, an existing `sale_line` keeps its `unit_price_centavos`;
  - a deactivated item is hidden from search but keeps its history;
  - a stale `version` is refused;
  - a cashier is refused by `createItem`/`updateItem`/`setItemActive`.
- [X] T026 [US2] Implement `src/lib/items.ts`:
  - **`searchItems(db, q, {activeOnly, limit, today})`**: exact barcode first, then brand or generic name containing `q` (LIKE with ESCAPE), limit 30. Each result has its price, total quantity and available non-expired quantity.
  - **`createItem`/`updateItem`** (owner): validate data-model.md `item.brand_name`, `item.barcode` (unique; the error names the item already using it), `item.price_centavos` (through `parsePesos`, > 0), `item.reorder_level`, `item.rx_required` and `item.has_expiry`. Both stamp `item.updated_at`/`item.updated_by` and bump `item.version`; `updateItem` refuses a stale `item.version` with the contract message.
  - **`setItemActive`** (owner): per data-model.md `item.active`.
- [X] T027 [US2] Build the item pages:
  - **`src/lib/actions/items.ts`**: `saveItem`, `deactivateItem`, `activateItem`; zod checks; plain errors returned to the form.
  - **`src/app/(staff)/items/page.tsx`**: search box, table with stock totals and Low/Rx badges, an empty state, and an "Add item" button for the owner.
  - **`src/app/(staff)/items/new/page.tsx`** and **`src/app/(staff)/items/[id]/edit/page.tsx`**: share `src/components/ItemForm.tsx`, a client form with `useActionState`, a peso input and inline errors.
  - **`src/app/(staff)/items/[id]/page.tsx`**: a first version with item info and the deactivate/activate `ConfirmDialog` (owner). US3 adds batches and history.

**Checkpoint**: Items and prices are fully managed, in the new design.

---

## Phase 4: User Story 1 - Ring up a sale at the counter (Priority: P1) 🎯 MVP

**Goal**: A cashier sells items for cash; stock comes off the earliest-expiring batch; the sale is saved whole or not at all; the owner can void it.

**Independent Test**: With items and stock loaded, sell several items for cash and check the total, change, sales history and per-batch stock (Story 1 acceptance scenarios 1–6).

- [X] T028 [P] [US1] Write `tests/unit/fefo.test.ts`, porting `test_fefo.py` against data-model.md Key rules 1–2:
  - earliest expiry first, and a split across batches;
  - no-expiry batches last; ties broken by creation order;
  - expired batches skipped;
  - a shortfall reports `needsOverride` with the available quantity;
  - only expired stock left names the batch and its expiry date;
  - an overridden allocation uses non-expired, then expired, then puts the remainder on the earliest batch.
- [X] T029 [P] [US1] Write `tests/integration/sell.test.ts`, porting `test_sell.py`:
  - a completed sale stores the price, total and change, with `sale` movements per batch;
  - "Cash is ₱20.00 short.";
  - an Rx item without confirmation is refused;
  - overselling is blocked, then completes with the owner's PIN and a reason, recording `override_by`;
  - a wrong override PIN counts toward the owner's lockout;
  - **atomicity**: a `TEMP TRIGGER` makes the second `sale` movement insert fail, and no `sale`, `sale_line` or movement rows remain;
  - a void restores the same batches, sets the void fields and stays visible;
  - a second void is refused; a cashier cannot void;
  - **ledger check (SC-004)**;
  - an exact barcode is returned first by `searchItems`.
- [X] T030 [US1] Add `allocateFefo(db, itemId, qty, today, allowOverride) → {allocations, problem}` to `src/lib/stock.ts`, per data-model.md Key rules 1–2.
- [X] T031 [US1] Implement `src/lib/sales.ts`:
  - **`completeSale(db, cashierId, lines, cashReceivedCentavos, rxConfirmed, override?, today?)`**: the owner-PIN check runs **before** `tx` (research decision 13); everything else runs inside one `tx`. It enforces data-model.md:
    - `sale_line.sale_id`, `sale_line.item_id`, `sale_line.qty` (> 0);
    - `sale_line.unit_price_centavos` (copied from `item.price_centavos` now) and `sale_line.line_total_centavos`;
    - `sale.total_centavos`;
    - `sale.cash_received_centavos` (else "Cash is ₱X short.") and `sale.change_centavos`;
    - `sale.rx_confirmed` (required when any item has `item.rx_required`);
    - `sale.sold_at` / `sale.cashier_id`.

    It refuses inactive items, calls `allocateFefo`, and inserts `sale` movements with `stock_movement.sale_line_id`, plus `stock_movement.override_by` / `stock_movement.reason` when overridden. It throws `SaleError(messages, needsOverride)` with the contract messages.
  - **`voidSale(db, saleId, actor, reason)`** (owner): one `tx`. Sets data-model.md `sale.voided_at`, `sale.voided_by` and `sale.void_reason` once (refuses an already-voided sale), and inserts one `void` movement per original `sale` movement, with the same batch and the opposite sign.
  - **`saleDetail`**, and **`recentSales(db, day, limit)`**.
- [X] T032 [US1] Wire selling to the server:
  - **`src/app/sell/lookup/route.ts`**: GET JSON through `searchItems`; zod-checked `q`; requires a session.
  - **`src/lib/actions/sell.ts`**:
    - `completeSale` returns `{ok: true, saleId}` or `{ok: false, errors, needsOverride}`.
    - `voidSale` uses the owner's session; on success it revalidates and redirects.
- [X] T033 [P] [US1] Build the sell screen, per research decision 12 and the contract behaviours:
  - **Components** in `src/components/sell/`: `SellScreen.tsx`, `Cart.tsx`, `OverridePanel.tsx`, `SuccessPanel.tsx`.
  - **Search**: the box keeps focus. Enter on an exact barcode adds 1 unit, then clears and refocuses. Name results appear as tap-to-add cards with a stock pill and the price. `AbortController` cancels stale lookups.
  - **Cart**: qty steppers and remove; a large running total; a cash field showing live change due.
  - **Rx**: the checkbox appears when any Rx item is in the sale.
  - **Override**: the panel (owner select, `PinPad`, reason) appears on an override error.
  - **Success**: the panel offers Print slip and New sale.
  - **Page**: `src/app/(staff)/page.tsx` renders the screen and today's 10 latest sales.
- [X] T034 [P] [US1] Build the sale pages:
  - **`src/app/(staff)/sales/[id]/page.tsx`**: the lines with the batches each drew from; void status with who, when and why; for the owner, a Void `ConfirmDialog` with a required reason.
  - **`src/app/sales/[id]/slip/page.tsx`**: print only; CSS `@page` for 58/80 mm (`?w=`); shows `setting.store_name`, date/time, cashier, lines, total, cash and change; a tiny client component calls `window.print()`.

**Checkpoint**: MVP can be demonstrated: items, selling, void and slips in the new design. Before go-live at the store, also finish US3 (receiving) and US8 (backups, constitution IV).

---

## Phase 5: User Story 3 - Receive stock with batch and expiry (Priority: P2)

**Goal**: Staff record deliveries by batch and expiry; every batch shows who received it.

**Independent Test**: Receive 50 units of a new batch, then the item shows 50 more, and the batch shows its expiry and "Received by <name>".

- [X] T035 [P] [US3] Write `tests/integration/receive.test.ts`, porting `test_receive.py`:
  - two lines create the receipt, batches and movements, and `itemBatches` shows "received by" and the time;
  - a past expiry returns a warning first, then saves on confirm;
  - a missing expiry is refused;
  - a correction adds a `correction` movement with `corrects_id` and leaves the original in history;
  - the history lists the user's name on each row.
- [X] T036 [US3] Add `receiptLines` and `correctReceiptLine(db, userId, movementId, newQty, reason)` to `src/lib/stock.ts`. A correction inserts a `correction` movement for the difference, per data-model.md `stock_movement.corrects_id`, `stock_movement.receipt_id` and `stock_movement.reason`, and refuses a correction that would make the batch negative.
- [X] T037 [US3] Build receiving:
  - **`src/lib/actions/stock.ts`**:
    - `receiveDelivery` returns `{needsConfirm, warnings}` when any expiry is past; the form resubmits with `confirm=1`.
    - `correctReceiptLine`.
  - **`src/app/(staff)/receive/page.tsx`**: a client form with line rows (item picker by name or barcode, lot, expiry, quantity, optional cost), "Add line", supplier and note. After saving it shows the receipt with "Received by <name>".
  - **`src/app/(staff)/receipts/[id]/correct/page.tsx`**.
- [X] T038 [US3] Complete `src/app/(staff)/items/[id]/page.tsx` for FR-017:
  - a batch table (lot, expiry with badge, quantity, received by, received at);
  - the movement history, newest first: date/time, type in plain words, quantity +/−, **staff name**, reason, and a link to the sale or receipt.

  Link each row in `src/app/(staff)/items/page.tsx` to this page.

**Checkpoint**: Stock comes in through the app, with names on every batch.

---

## Phase 6: User Story 4 - See what is expiring and what is running low (Priority: P2)

**Goal**: Lists of expired, expiring-soon and low-stock items; the owner can write off stock.

**Independent Test**: Batches expiring in 30 days, 200 days and last week, plus one item under its reorder level, each appear in the right list.

- [X] T039 [P] [US4] Write `tests/integration/alerts.test.ts`, porting `test_alerts.py`:
  - a batch at 30 days is listed with its days left; one at 200 days is not;
  - one expired last week is listed as expired;
  - no-expiry items and empty batches are excluded;
  - reorder level 20 with quantity 15 is listed as low;
  - a write-off is owner-only, needs a reason, and lowers stock through a `write_off` movement.
- [X] T040 [US4] Implement in `src/lib/reports.ts`:
  - `expiryLists(db, today)`: expired, and expiring within data-model.md `setting.expiry_warn_days`; quantity > 0 only, with days left.
  - `lowStock(db)`: active items with quantity ≤ data-model.md `item.reorder_level`.
- [X] T041 [US4] Add `writeOff(db, actor, batchId, qty, reason)` (owner) to `src/lib/stock.ts`, per data-model.md `stock_movement.type` (`write_off`), `stock_movement.qty` (< 0) and `stock_movement.reason`. It refuses writing off more than the batch holds.
- [X] T042 [US4] Build the alert pages:
  - **`src/app/(staff)/alerts/page.tsx`**: three sections (Expired, Expiring soon, Low stock) with badges and empty states.
  - **`src/app/(staff)/write-off/page.tsx`** (owner): the `writeOff` action in `src/lib/actions/stock.ts`, through `ConfirmDialog`.

**Checkpoint**: Expiry and reorder lists work.

---

## Phase 7: User Story 7 - Owner checks the store from his phone (Priority: P2)

**Goal**: The owner picks any day on his phone and sees what each staff member did, plus stock and alerts. Pages stay readable offline with an "As of" time.

**Independent Test**: Two cashiers sell and one receives stock on one day. As owner on a phone-sized screen, `/owner/day` for that day shows each person's actions and totals; a cashier is refused.

**Depends on**: US4 (`expiryLists`, `lowStock`) for `/owner/alerts`.

- [X] T043 [P] [US7] Write `tests/integration/owner-views.test.ts`, porting `test_owner_views.py`:
  - `staffDayActivity` groups by staff member: sales count and total (voided sales listed separately), voids, receipts, counts, adjustments and write-offs, with Philippine times;
  - a sale at 23:30 Philippine time is on that day, and one at 00:30 is on the next;
  - `staffDayActivity` and `ownerStock` refuse a cashier.
- [X] T044 [US7] Add to `src/lib/reports.ts`:
  - `staffDayActivity(db, actor, phDate)` (owner): uses `phDayBounds`; per user, their sales with totals and their stock movements grouped by type.
  - `ownerStock(db, actor)` (owner): items with batches, quantity and received by.
- [X] T045 [US7] Build the owner pages:
  - **`src/app/owner/layout.tsx`**: calls `requireOwner()`; phone-first single column; an "As of <time>" line; a bottom tab bar (Day, Stock, Alerts) with plain `<a>` links (research decision 6); registers `/sw.js` through a small client component.
  - **`src/app/owner/day/page.tsx`**: defaults to today; previous/next day; a GET date picker; one card per person.
  - **`src/app/owner/stock/page.tsx`**.
  - **`src/app/owner/alerts/page.tsx`**.
- [X] T046 [P] [US7] Write `public/sw.js`, per research decision 6:
  - network-first for `mode: "navigate"` requests under `/owner/`, saving each response in the `owner-pages` cache;
  - cache-first for `/_next/static/`;
  - every other request is left alone.

  `signOut` and the sign-in page clear the cache.

**Checkpoint**: The owner can oversee the store from his phone.

---

## Phase 8: User Story 8 - Backups and restore (Priority: P2)

**Goal**: Automatic daily backups to a separate folder, a visible warning when overdue or failed, and a one-step restore.

**Independent Test**: Make a sale, back up, make another sale, then restore. Only the first sale remains, and a `pre_restore` backup exists.

- [X] T047 [P] [US8] Write `tests/integration/backup.test.ts`, porting `test_backup.py`:
  - "Back up now" writes a file and logs `ok=1`;
  - a missing folder logs `ok=0` with the plain error, `backupStatus` returns the banner text, and a sale still completes;
  - the banner shows when the last success is over 24 h old, and when no folder is set;
  - **restore round trip**: back up, sell, restore, and the second sale is gone while the first remains;
  - a `pre_restore` file exists and appears in the history;
  - scheduled backups prune to `backup_keep`;
  - a cashier is refused by `backupNow`/`restore`.
- [X] T048 [US8] Implement `src/lib/backup.ts`, per research decision 7:
  - **`backupNow(kind)`**: async, with `node:sqlite` `backup()`, to `titopos_YYYYMMDD_HHMMSS_<kind>.db` in data-model.md `setting.backup_dir`. It logs data-model.md `backup_log.started_at`, `backup_log.finished_at`, `backup_log.kind`, `backup_log.path`, `backup_log.ok` and `backup_log.error` (plain reason, word for word from `eb1b2ff:app/backup.py`).
  - **`prune`**: per `setting.backup_keep`.
  - **`listBackups`**.
  - **`backupStatus(db)`**: the banner text or null, per the data-model.md `backup_log` banner rule and a missing `backup_dir`.
  - **`restore(actor, path)`** (owner):
    1. Check the file: it opens, `quick_check` passes and the required tables exist.
    2. Take a `pre_restore` backup.
    3. `closeDb()`, copy the backup to a temporary file, rename it over the live file, and remove the old `-wal`/`-shm`.
    4. `reopenDb()` and migrate. Re-insert the `pre_restore` log row, then `rotateSecret()`.
  - **`due(db)`**, and **`startScheduler()`** (startup + hourly).
- [X] T049 [US8] Wire backups into the app:
  - **`src/instrumentation.ts`**: `register()` calls `startScheduler()` only when `NEXT_RUNTIME === "nodejs"` and `TITOPOS_NO_BACKUPS` is not set.
  - **`src/app/(staff)/layout.tsx`**: fills the banner slot from `backupStatus`: a red `Banner` for everyone, with a "Fix backups" link for the owner.
- [X] T050 [US8] Build the backup pages:
  - **`src/lib/actions/backup.ts`**: `setBackupFolder` (checks the folder exists and is writable with a probe file), `backupNow`, `restoreBackup`.
  - **`src/app/(staff)/backup/page.tsx`**: folder, history table, "Back up now".
  - **`src/app/(staff)/backup/restore/page.tsx`**: pick from the files in `backup_dir`; `ConfirmDialog` with the exact contract text; after restore, go to `/signin`.

**Checkpoint**: Records are protected. Together with US2, US1 and US3, this is the minimum to go live at the store.

---

## Phase 9: User Story 5 - Adjust stock after a physical count (Priority: P3)

**Goal**: Staff enter the counted quantity for a batch; the difference is recorded with a reason; items show who last counted them.

**Independent Test**: Count a batch of 30 as 28 with reason "damaged". The quantity becomes 28, a −2 count movement appears with the name, and the item shows "Last counted by <name>".

- [X] T051 [P] [US5] Write `tests/integration/count.test.ts`, porting `test_count.py`:
  - counting 28 against 30 records `counted_qty=28`, `qty=-2`, the reason and the user;
  - a matching count records `qty=0` and updates "Last counted by";
  - a reason is required when the difference is not zero.
- [X] T052 [US5] Add to `src/lib/stock.ts`:
  - `recordCount(db, userId, batchId, countedQty, reason)`, per data-model.md `stock_movement.counted_qty`, `stock_movement.qty` (counted − system; may be 0 for `count`) and `stock_movement.reason`.
  - `lastCounted(db, itemId)`.
- [X] T053 [US5] Build counting:
  - **`recordCount` action** in `src/lib/actions/stock.ts`.
  - **`src/app/(staff)/count/page.tsx`**: item search; then the batches with their system quantity; then the counted quantity and a reason select (Count correction / Damaged / Lost / Other + note).
  - **"Last counted by <name>, <time>"** shown in `src/app/(staff)/items/[id]/page.tsx` and `src/app/owner/stock/page.tsx`.

**Checkpoint**: Stock counts keep inventory honest, with names.

---

## Phase 10: User Story 6 - Daily sales summary and export (Priority: P3)

**Goal**: Closing-time summary for any date range, and CSV exports.

**Independent Test**: Make three sales and void one. Today's summary shows 2 completed sales, their total, and the void listed separately.

- [X] T054 [P] [US6] Write `tests/integration/reports-export.test.ts`, porting `test_reports_export.py`:
  - the summary counts only completed sales; expected cash is the sum of their totals; voids are separate; the top 10 items are ranked by quantity;
  - the three CSVs start with a UTF-8 BOM, have exactly the columns in contracts/csv-exports.md, use Philippine times, and format pesos as `125.50`;
  - `sales.csv` `batches` reads like `A123:3; B456:1`;
  - a cashier is refused.
- [X] T055 [US6] Implement the summary and CSV writers:
  - **`src/lib/csv.ts`**: quotes fields with commas, quotes or line breaks; CRLF line endings; BOM.
  - **In `src/lib/reports.ts`**: `salesSummary(db, actor, from, to)` (owner), and `salesCsv`, `stockCsv` and `expiryCsv` (owner), matching contracts/csv-exports.md column for column.
- [X] T056 [US6] Build the summary and downloads:
  - **`src/app/(staff)/reports/summary/page.tsx`**: from/to, defaulting to today; totals as stat cards; voids; top items; export buttons.
  - **`src/app/export/[kind]/route.ts`**: GET, owner only; `sales.csv`, `stock.csv` and `expiry.csv`; `Content-Disposition` filename per contracts/csv-exports.md; anything else gets a 404.

**Checkpoint**: All user stories work.

---

## Phase 11: Polish & Cross-Cutting Concerns

- [X] T057 [P] Write `tests/integration/ledger-invariant.test.ts` (SC-004), porting `test_ledger_invariant.py`. A seeded random sequence of receipts, sales, overrides, voids, counts, corrections and write-offs runs, then each batch quantity must equal the sum of its movements, and each sale's `sale` movements must sum to −(its line quantities).
- [X] T058 [P] Write `tests/integration/performance.test.ts` (SC-002): with 5,000 items with batches, `searchItems` for a partial name and for a barcode each return in under 1 s.
- [X] T059 [P] Rewrite `scripts/install-startup.ps1`:
  - checks that `node` is on PATH and `.next/` exists (run `pnpm build` first);
  - registers the Task Scheduler task "TitoPOS", which runs `node node_modules\next\dist\bin\next start -H 0.0.0.0 -p 8000` hidden from the repository folder at user logon, restarting on failure;
  - sets `powercfg /change standby-timeout-ac 0`.
- [X] T060 [P] Rewrite the setup and developer sections of `README.md` for pnpm (`pnpm install`, `pnpm build`, `pnpm start`, `pnpm test`). Keep the staff walkthrough and owner guide, updated to the new screens.
- [X] T061 Check every staff-facing message and button label in `src/` against `specs/001-pharmacy-pos/checklists/wording-review.md`. Messages should match word for word; add any new label to the list, unchecked, for the owner's review (constitution Development Workflow).
- [X] T062 Design pass (quickstart step 14): open every page in the browser at 1280 px and 375 px. Fix:
  - overflow and sideways scrolling;
  - tap targets under 48 px;
  - contrast below WCAG AA, and missing focus rings or labels;
  - console errors.
- [X] T063 Run `pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm build`. Then, on this PC, go through quickstart steps 1–9 and 13–14 in the browser with a throwaway `TITOPOS_DATA`. Replace the Python results in `specs/001-pharmacy-pos/checklists/release-check.md` with these.
- [ ] T064 On the counter PC, run the full quickstart, including:
  - the backup/restore round trip against a real backup on the USB drive, and the unplugged-drive warning;
  - a slip on the store's printer;
  - an offline sale;
  - the owner's phone through Tailscale, including a form over `tailscale serve` (research Risks 2).

  Record the results in `specs/001-pharmacy-pos/checklists/release-check.md`.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none. T001 runs first, because the root `app/` folder must go before Next.js is installed.
- **Foundational (Phase 2)**: needs Setup, and **blocks every story**.
- **US2 (Phase 3)**: needs Foundational.
- **US1 (Phase 4)**: needs Foundational and **US2**, since `searchItems` feeds the sell lookup. Its tests seed items and stock through the helpers.
- **US3 (Phase 5)**: needs Foundational (`receive`) and US2's item detail page (T027).
- **US4 (Phase 6)**: needs Foundational only.
- **US7 (Phase 7)**: needs US4 (`expiryLists`, `lowStock`). The day view is most useful once US1 and US3 exist, but it works on any movements.
- **US8 (Phase 8)**: needs Foundational only.
- **US5 (Phase 9)**: needs US3 (item detail) and US7 (owner stock page) for its display changes. `recordCount` needs only Foundational.
- **US6 (Phase 10)**: needs Foundational. `sales.csv` is meaningful after US1.
- **Polish**: after the stories you ship. T064 needs the counter PC.

### Shared files (do these tasks one at a time, in ID order)

- **`src/lib/stock.ts`**: T015 → T030 → T036 → T041 → T052
- **`src/lib/reports.ts`**: T040 → T044 → T055
- **`src/lib/auth.ts`**: T012 → T023
- **`src/lib/actions/stock.ts`**: T037 → T042 → T053
- **`src/app/(staff)/items/[id]/page.tsx`**: T027 → T038 → T053
- **`src/app/(staff)/items/page.tsx`**: T027 → T038
- **`src/app/owner/stock/page.tsx`**: T045 → T053
- **`src/app/(staff)/layout.tsx`**: T021 → T049

### Within each story

The test task is written first and should fail. Then the domain functions (`src/lib/*.ts`), then the actions and routes, then the pages and client components.

---

## Parallel Opportunities

- **Setup**: T003, T004 and T005 together, after T002.
- **Foundational**:
  - T008, T009, T010 and T011 together after T007.
  - T014 alongside T013.
  - T016 after T015.
  - T019 alongside T018.
- **Once Foundational is done**: US2, US4, US8 and the domain/test half of US3 can proceed in parallel. They share only the files listed above.
- **Inside stories**: each story's test task [P] runs alongside its first domain task. The UI tasks marked [P] (T033, T034, T046) run alongside the action task once its names are fixed.

## Parallel Example: User Story 1

```text
Task: "T028 Write tests/unit/fefo.test.ts"
Task: "T029 Write tests/integration/sell.test.ts"
# then T030 → T031 → T032 in order, with these alongside T032:
Task: "T033 Build the sell screen in src/components/sell/"
Task: "T034 Build the sale detail and slip pages"
```

## Parallel Example: after Foundational

```text
Developer/agent A: Phase 3 US2 → Phase 4 US1
Developer/agent B: Phase 8 US8 (src/lib/backup.ts, backup pages)
Developer/agent C: Phase 6 US4 (expiryLists, lowStock, write-off)
```

---

## Implementation Strategy

### MVP first (demo)

1. Phase 1 Setup, then Phase 2 Foundational.
2. Phase 3 US2 (items), then Phase 4 US1 (selling).
3. **Stop and validate**: quickstart steps 1 and 3–6, plus step 14 (look and feel) on the sell screen. Seed stock through `receive` in code, or after US3.

### First go-live at the store

MVP + **US3** (receiving) + **US8** (backups and restore). The constitution forbids running without backups (principle IV). Then validate quickstart steps 1–7 and 11–12.

### Incremental delivery after go-live

1. US4 (alerts)
2. US7 (owner's phone view, then set up Tailscale)
3. US5 (counts)
4. US6 (summary and exports)
5. Polish

Each step leaves earlier stories working, and `pnpm test` runs after each one.

---

## Notes

- **Data carries over**: `001_init.sql` and the PIN hash format are unchanged, so a database made by the Python build opens in the new app.
- **Removed Python files**: T001 removes them at the start, because a root `app/` folder would stop Next.js from using `src/app/`. The git history keeps the reference.
- **Tests moved to the domain level**: the old HTTP-level role and CSRF tests are replaced by `assertOwner` tests on the domain functions and by Next.js's built-in Server Action origin check. Page wiring is checked in the browser (T062–T064).
- **Commits**: commit after each task or logical group. Stop at any checkpoint to validate the story on its own.
