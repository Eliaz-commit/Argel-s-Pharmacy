# Research: Pharmacy POS & Item Inventory

**Feature**: [spec.md](spec.md) | **Date**: 2026-12-03 (re-planned the same day for Next.js)

Each decision resolves an open question from the plan's Technical Context. Decisions 1, 3, 4 and 9 are unchanged from the first plan. Decisions 2, 5–8, 10 and 11 were rewritten for the new stack, and 12–14 are new.

## 1. Where the system runs (and the owner's remote access)

- **Decision**: The app runs on the **counter PC** as a small local web server with its data in one SQLite file on that PC. Staff use it in a web browser: on the counter PC itself, or on any phone/tablet on the store's Wi-Fi. The owner reaches the same app from his phone, anywhere, through **Tailscale** (a free private network app on the counter PC and his phone), served over HTTPS with `tailscale serve`.
- **Rationale**:
  - Selling never touches the internet: the till talks to its own PC (constitution III, spec FR-024).
  - Data stays local in an open format (constitution Technical Constraints).
  - There is no always-on cloud server and nothing to pay for, so the constitution needs no amendment.
  - The app is never exposed to the public internet; only devices signed into the uncle's Tailscale account can reach it.
  - No sync code: the owner sees the live data directly.
- **Trade-offs**: The counter PC must be on and online for the owner to see live data. When it is not, the owner's phone shows the last pages it loaded, labelled with the time they were loaded (decision 6), which is what spec FR-026 and Story 7 scenario 2 ask for.
- **Alternatives considered**:
  - *Supabase, as in Akyat PH*: offered at re-plan and declined by the user. The till would stop selling without internet, unused free projects get paused, and it would need sync or a constitution III amendment.
  - *Local app plus a one-way push of data to a cloud mirror*: keeps selling local, but adds a second store of data, sync code and a hosted service, all to cover the times the counter PC is off.
  - *Cloudflare Tunnel*: free and allowed for business use, but it publishes the app on a public URL, so security rests entirely on the app's own login. Kept as the fallback if Tailscale's terms don't fit (see Risks).

## 2. Language, framework and packages

- **Decision**: **TypeScript on Node.js 24 with Next.js 16 (App Router) and React 19, styled with Tailwind CSS 4**: the same stack as the user's Akyat PH web app (`apps/web`). Packages:

  | Package | Why it is needed |
  |---|---|
  | `next` (16.5 or later) | Pages, routing, Server Components, Server Actions, production server. 16.4.0 (Akyat PH's version) reports a known security advisory at build time, so use the current 16.x. |
  | `react`, `react-dom` 19 | Required by Next.js. |
  | `lucide-react` | Icons for navigation, buttons, alerts and empty states, as in Akyat PH. Icons are bundled, so nothing loads from the internet. |
  | `zod` | Checks every form input at the trust boundary (Server Actions and the lookup route), as in Akyat PH. |
  | `server-only` | Build error if database code is ever imported into a browser component. |
  | dev: `typescript`, `tailwindcss`, `@tailwindcss/postcss`, `eslint`, `eslint-config-next`, `@types/*` | Standard Next.js toolchain. |
  | dev: `vitest` | Test runner (decision 10). |

- **Rationale**: The user rejected the first build's look and maintains this app in the stack they already use on Akyat PH. React components and a Tailwind design system make a consistent, polished UI much easier to build and keep up than hand-written CSS over Jinja pages. Everything else the app needs comes from Node itself: `node:sqlite`, `node:crypto` and `node:fs`.
- **Verified on this PC (2026-12-03)**:
  - Node 24.22.3 and pnpm 12.10.1 are installed.
  - `node:sqlite` loads with no experimental warning and reports SQLite 3.54.1.
  - It runs the existing `001_init.sql` unchanged (9 tables, triggers), rolls back `BEGIN IMMEDIATE` transactions and takes online backups with `backup()`.
  - A Next.js 16 page using `node:sqlite` builds and serves correctly.
- **Alternatives considered**:
  - *Restyle the Flask/Jinja app*: fewest changes, but the user asked for React and works in TypeScript.
  - *React (Vite) SPA calling the existing Python code as an API*: two languages and two servers to run on the counter PC.
  - *The Akyat PH monorepo layout (pnpm workspaces + Turborepo)*: one app needs no workspaces (constitution VI).
  - *`better-sqlite3`*: mature, but a native module that needs a compiled binary for each Node version. `node:sqlite` is built in and passed every check above. Keep `better-sqlite3` as the fallback if `node:sqlite` ever falls short; its synchronous API is nearly the same.
  - *An ORM (Prisma or Drizzle)*: hides the triggers and transactions the records rules depend on; plain SQL is clearer here.
  - *A component kit (shadcn/ui)*: more files and dependencies than about a dozen small components need. Akyat PH doesn't use one either.

## 3. Storage, atomic sales, and stock

- **Decision**: One SQLite file in WAL mode with `foreign_keys=ON` and `synchronous=FULL`. Money is stored as **integer centavos**. Stock is never a stored number. It is the sum of `stock_movement` rows per batch, and every change inserts movements. A sale, its lines and its movements are written in **one transaction** (`BEGIN IMMEDIATE`). The schema (`001_init.sql`, with its append-only triggers) is carried over unchanged.
- **Rationale**: Covers constitution I and IV and spec FR-010 and FR-015. With `synchronous=FULL`, power loss after commit cannot lose the sale; before commit, nothing was written. For a store of this size (thousands of items, hundreds of sales a day), summing movements stays fast with an index on `(batch_id)`.
- **Alternatives considered**: *A stored `qty_on_hand` column updated alongside movements*: faster reads, but two sources of truth that can drift. Add one only if summing ever proves slow.

## 4. FEFO batch allocation

- **Decision**: When a sale line is added, the server takes the item's non-expired batches with stock > 0, sorted by expiry (earliest first; no-expiry batches last), and allocates the quantity across them in order. If the batches don't cover the quantity, or only expired stock is left, the line needs an **owner override** (owner PIN plus a reason), saved on the movement.
- **Rationale**: Constitution V and spec FR-008/FR-009. Allocation runs inside the sale transaction, so two tills cannot sell the same unit.

## 5. Sign-in, sessions and roles

- **Decision**:
  - **Sign-in**: staff pick their name and enter a 4–6 digit PIN on an on-screen PIN pad. After 5 wrong PINs in a row, that user is locked for 5 minutes.
  - **PINs**: stored as scrypt hashes (`node:crypto` `scryptSync`, N=2^14, r=8, p=1, 32 bytes) with a per-user salt in `pin_salt`. This is the same format as the Python build, so a database created there opens unchanged.
  - **Session**: an httpOnly, `SameSite=Lax` cookie holding the user id and sign-in time, signed with HMAC-SHA256. The signing key is generated on first run as `secret_key.txt` next to the database. The cookie is marked `Secure` when the request came over HTTPS (Tailscale). Sessions expire after 12 hours.
  - **Checks on every request**: the user is looked up each time, so a deactivated user is signed out at once.
  - **Overrides**: they ask for the **owner's PIN** at that moment, so a cashier's sale can get approval without switching users.
  - **Role rules**: owner-only operations are enforced inside the domain functions (`lib/`), which take the acting user, not only on the pages. Tests then cover them directly.
- **Rationale**: Spec FR-022/FR-023. PIN entry is fast at a counter. Remote access already needs the Tailscale account, so the PIN is a second barrier rather than the only one.
- **Alternatives considered**: *Auth.js, iron-session or Supabase Auth*: built for email/OAuth logins, with more dependency than about 40 lines of HMAC code over `node:crypto` for a name-plus-PIN login.

## 6. Owner's phone view, including offline

- **Decision**:
  - **Layout**: the owner pages (`/owner/day`, `/owner/stock`, `/owner/alerts`) are phone-first, with a bottom tab bar. Each page prints "As of <time>".
  - **Offline copy**: a hand-written service worker in `public/sw.js`, registered by the owner layout, keeps a copy:
    - **Network-first** for full page loads (`mode: "navigate"`) under `/owner/`.
    - **Cache-first** for the hashed, never-changing files under `/_next/static/` (scripts, CSS, fonts), so a cached page still looks right offline.
  - **Links**: the owner pages link to each other with plain `<a>` (full page loads), not Next's `<Link>`. Client-side navigation fetches React payloads that the cache doesn't hold.
  - **Clearing**: signing out, or opening the sign-in page, clears the cache.
  - **HTTPS**: service workers need it. `tailscale serve` provides it with a free certificate on the `*.ts.net` name.
- **Rationale**: Meets spec FR-026, FR-029, SC-009 and Story 7 scenario 2 with about 40 lines of JavaScript and no sync code.
- **Alternatives considered**: *A PWA library (Serwist / next-pwa)*: build integration and precaching the app doesn't need for three pages.

## 7. Backups and restore

- **Decision**:
  - **Backups**: taken with `node:sqlite`'s online `backup(db, path)`.
  - **Schedule**: `src/instrumentation.ts` starts a timer once per server start (Node runtime only, not during tests). It runs a check at startup and then every hour, and backs up when the last success is more than 24 hours old. There is also a **"Back up now"** button.
  - **Where**: backups go to a folder chosen by the owner (a USB drive or a second disk). The last 30 scheduled files are kept, and every attempt is logged in `backup_log`.
  - **Warning**: a red banner on every staff page shows when no folder is set, the last success is over 24 hours old, or the last attempt failed.
  - **Restore** (owner only, with confirmation):
    1. Check the chosen file: it opens, `PRAGMA quick_check` passes and the required tables exist.
    2. Take a `pre_restore` backup of the current data.
    3. Close the app's connection.
    4. Copy the backup to a temporary file next to the database, then rename it over the live file. Remove the old `-wal`/`-shm` files.
    5. Reopen, run migrations, and sign everyone out.
- **Rationale**: Constitution IV, spec FR-025, SC-007. The server is one process with one synchronous connection, so closing it, swapping the file and reopening is simple and leaves no half-copied state visible.
- **Note**: For off-site safety, the owner may point the backup folder at a cloud-synced folder (e.g. Google Drive for Desktop). That's optional and needs no code.

## 8. Barcode scanners, item lookup, printing, CSV

- **Decision**:
  - **Barcode scanners**: USB scanners act as keyboards and type into the sell screen's search box. Enter with an exact barcode match adds the item at once.
  - **Item lookup**: a **GET route handler** (`/sell/lookup?q=`) returning JSON. The sell screen cancels stale requests with `AbortController`. Search-as-you-type does not use Server Actions, because Next.js runs one Server Action at a time per page.
  - **Sales slip**: `/sales/[id]/slip`, a print-only page sized for 58 mm and 80 mm thermal printers with CSS `@page`, printed through the browser's print dialog.
  - **CSV export**: a GET route handler `/export/[kind]` (owner only). It uses a ~15-line CSV writer in `lib/csv.ts` (quotes fields with commas, quotes or line breaks; CRLF line endings) and a UTF-8 BOM, so Excel shows peso signs correctly. Columns per [contracts/csv-exports.md](contracts/csv-exports.md).
- **Rationale**: No hardware drivers or extra libraries (spec Assumptions).

## 9. Dates, time zone, and "a day"

- **Decision**: Store timestamps as UTC ISO-8601 text. A "day" in reports and the owner's activity view means 00:00–23:59 Philippine time, a fixed UTC+08:00 offset (the Philippines has no daylight saving time). Display formatting uses `Intl.DateTimeFormat` with `Asia/Manila`; Node ships the time-zone data.
- **Rationale**: Sales made near midnight fall on the correct business day, and the meaning of a day stays fixed if the PC clock's zone changes.

## 10. Testing

- **Decision**: **Vitest** in the Node environment:
  - **Unit tests**: money parsing and formatting, Philippine day boundaries, PIN hashing and lockout, session signing.
  - **Integration tests**: call the `lib/` domain functions against a temporary SQLite file per test. They cover a full sale, the FEFO split, overrides, voids, receiving and corrections, counts, write-offs, role rules, staff activity, the summary, expiry and low-stock lists, backup then restore, CSV output, the ledger balance check and 5,000-item search speed.
  - **Porting**: the 114 Python tests (commit `eb1b2ff`) are ported case by case. Shared fixtures (owner "Tito" with PIN 9999, `makeItem`, `receive`) mirror the old `conftest.py`.
  - **Config**: `vitest.config.ts` maps `@/` to `src/` and replaces `server-only` with an empty module, because that package throws outside Next's server build.
  - **Other checks**: `pnpm typecheck` and `pnpm lint` are part of the check. The pages and Server Actions are thin. They are checked by the browser release run in [quickstart.md](quickstart.md).
- **Rationale**: Constitution VI and the Development Workflow (money, stock, batches, expiry and backup must have tests). Vitest is the usual Next.js unit-test runner.
- **Alternatives considered**: *Playwright end-to-end tests*: a large dependency with browser downloads. The release run in the browser covers the page wiring for a store this size. Add it later if page bugs slip through. *`node:test`*: no dependency, but it needs extra loader setup for the `@/` path alias.

## 11. Running on the counter PC

- **Decision**:
  - **Install**: once, with internet: `pnpm install` then `pnpm build`. `next/font` downloads the fonts here and bundles them.
  - **Run**: `pnpm start` runs `next start -H 0.0.0.0 -p 8000`. After the build, no internet is needed.
  - **Start at logon**: a Windows Task Scheduler task starts the server hidden at logon. The script also stops the PC from sleeping while plugged in.
  - **Data**: kept in `%LOCALAPPDATA%\TitoPOS\` (database, signing key) unless `TITOPOS_DATA` is set. This is the same folder as the Python build.
- **Rationale**: It starts by itself after a reboot or power cut, and there is one well-known folder to back up.

## 12. Look and feel: own pharmacy design system

- **Decision**: A small design system set in `src/app/globals.css` as Tailwind v4 `@theme` tokens. It is deliberately different from Akyat PH's forest-green "Cordillera Canopy".
  - **Colours**: a clean clinical look.

    | Token | Value | Use |
    |---|---|---|
    | `brand` / `brand-hover` / `brand-soft` | `#0f6cbd` / `#0b5a9e` / `#e8f1fb` | Primary buttons, active nav, links |
    | `mint` / `mint-soft` | `#0e9384` / `#e6f6f4` | Money in hand, change due, success |
    | `canvas` / `card` / `sunken` | `#f4f6f9` / `#ffffff` / `#eef2f6` | Page, cards, table headers |
    | `ink` / `body` / `muted` / `line` | `#0f172a` / `#334155` / `#64748b` / `#e2e8f0` | Text levels and borders |
    | `danger`, `warn`, `rx` | `#d92d20`, `#b54708`, `#6d28d9` | Expired or errors, expiring or low, prescription tag |

  - **Type**: Figtree for headings and Inter for text (both through `next/font`, bundled at build). Tabular numbers for every amount and quantity. The sale total is 40 px bold; change due is 28 px in mint.
  - **Size and touch**: base text 16 px; controls at least 48 px tall, and 56 px on the sell screen; visible focus rings. Text contrast meets WCAG AA.
  - **Layout**:
    - Staff pages on PC: a left sidebar with lucide icons and labels; owner-only links are hidden from cashiers.
    - Staff pages on tablet or phone: a top bar and a scrolling tab row.
    - Owner phone pages: a bottom tab bar (Day, Stock, Alerts).
  - **Components** (`src/components/`): Button (primary, secondary, danger, ghost; with a pending state), Card, Field (label, hint, error), Input with a peso prefix, Badge (expired, expiring, low, Rx, OK), Table with a sticky header, EmptyState (icon + one line of help), ConfirmDialog (native `<dialog>` that says what will happen), PinPad, Toast, and Banner.
  - **Sell screen**:
    - Left: the search box (always focused, scanner-ready) and result cards showing name, generic, strength, a stock pill and the price.
    - Right: a sticky cart panel with qty steppers, a large total, a cash field and change due, the Rx checkbox, and a full-width **Complete sale** button.
    - Success is a panel with **Print slip** and **New sale**.
  - **Wording**: every staff-facing message is kept word for word from the Python build (already listed for review in [checklists/wording-review.md](checklists/wording-review.md)).
- **Rationale**: The user's reason for the re-plan is the design. Shared tokens and components give every page the same polished look and keep constitution II (large controls, plain language, confirmations) built in.
- **Alternatives considered**: *Akyat PH's tokens*: declined by the user ("own pharmacy look"). *Dark mode*: not needed (YAGNI).

## 13. Next.js data patterns and the single connection

- **Decision**:
  - **One connection**: `lib/db.ts` opens one `DatabaseSync` connection per server process, kept on `globalThis` so dev hot reloads don't open more.
  - **Reads**: pages are Server Components that call `lib/` directly. They are dynamic, because they read the session cookie.
  - **Changes**: every change is a Server Action in `lib/actions/`. It gets the signed-in user, checks the form with zod, calls the domain function, then `revalidatePath` and redirects or returns the plain-language errors.
  - **Transactions**: `tx(db, fn)` takes a **synchronous** callback with no `await` inside (`node:sqlite` is synchronous), so no other request can run in the middle of a transaction. Slow work happens before the transaction opens: the owner-PIN check for overrides (scrypt) and backups. A wrong override PIN therefore still counts toward the lockout.
- **Rationale**: This is the same shape as the Python build (domain functions over a connection, thin views), so the port is one-to-one and the tests carry over.

## 14. Forms and request safety

- **Decision**:
  - **CSRF**: every change goes through a Server Action. Next.js accepts those only as POST from the same origin, comparing `Origin` with the host, so no hand-made CSRF token is needed. Route handlers are GET-only and change nothing (lookup, CSV export).
  - **Sign-in gate**: `src/proxy.ts` sends requests without a session cookie to `/signin`. The open paths are `/signin`, `/setup`, `/sw.js` and `/_next/`. The real checks (`requireUser`, `requireOwner`) run in layouts, actions and route handlers, as Next.js recommends. The proxy is only a shortcut.
  - **Errors**: shown in plain language next to the form, never as a code or stack trace (constitution II).
- **Rationale**: Uses the framework's built-in protection instead of the hand-rolled token the Flask build needed.

## Risks and things to verify before go-live

1. **Tailscale terms**: confirm the free plan allows this use for a small business. If not, use their low-cost paid tier, or switch to Cloudflare Tunnel with Cloudflare Access (free) protecting the URL. The app code is the same either way.
2. **Server Actions behind `tailscale serve`**: confirm that forms work on the `https://<pc>.<tailnet>.ts.net` address. If Next.js rejects them as cross-origin, add that address to `serverActions.allowedOrigins` in `next.config.ts`.
3. **Counter PC must stay on** during store hours for live owner access. Set Windows to never sleep while plugged in.
4. **Wi-Fi devices**: phones and tablets used as extra tills need the store's Wi-Fi up (not internet). If Wi-Fi drops, the counter PC itself still sells.
5. **Thermal printer**: test the slip layout on the store's actual printer, if it has one.
6. **First install needs internet** (`pnpm install`, fonts at `pnpm build`). Do it before the PC goes to the store, and after any update.
