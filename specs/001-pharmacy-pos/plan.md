# Implementation Plan: Pharmacy POS & Item Inventory

**Branch**: `001-pharmacy-pos` | **Date**: 2026-12-03 (re-planned the same day) | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-pharmacy-pos/spec.md`

## Summary

A point-of-sale and inventory web app for one pharmacy:

- **Selling**: cash sales with stock taken from the batch that expires first.
- **Items and stock**: the item list and prices; receiving stock with batch and expiry; counts and adjustments that show the staff member's name.
- **Reports**: expiry and low-stock lists, daily summaries and CSV export.
- **Owner's phone view**: what each staff member did on any day, plus current stock.
- **Backups**: automatic backups with one-step restore.

**Re-plan (2026-12-03)**: The first build used Python/Flask with server-rendered pages. The user found its design poor and wants the stack they already use on their Akyat PH project: **Next.js + React + TypeScript + Tailwind CSS**. The spec is unchanged. The data design is unchanged: the same SQLite schema, the same rules, and the same offline-first setup on the counter PC (not Supabase). The app gets its **own pharmacy look**, not Akyat PH's colours. The Python version stays in git history (commit `eb1b2ff`) as the reference for behaviour and tests.

**Technical approach** (see [research.md](research.md)): one Next.js app runs on the counter PC with all data in one local SQLite file, read through Node's built-in `node:sqlite`. Staff use it in a browser on the counter PC or on store Wi-Fi. The owner reaches it from his phone anywhere through Tailscale over HTTPS. Selling never needs the internet, and no cloud service is required.

## Technical Context

**Language/Version**: TypeScript 6 on Node.js 24 LTS (24.22 is installed on this PC). Package manager: pnpm.

**Primary Dependencies**:
- Runtime: `next` 16.5+ (App Router, Server Components, Server Actions), `react` and `react-dom` 19, `lucide-react` (icons), `zod` (form input checks), `server-only` (keeps database code out of the browser bundle).
- Built-ins, no package needed: `node:sqlite` (database and online backup), `node:crypto` (scrypt PIN hashes, HMAC-signed session cookie), and `next/font` (fonts bundled at build time, so nothing loads from the internet at runtime).
- Dev: `typescript`, `tailwindcss` 4 with `@tailwindcss/postcss`, `eslint` with `eslint-config-next`, `vitest`, and the React/Node type packages.

Each package is justified in research.md decision 2.

**Storage**: SQLite (one file, WAL mode, `synchronous=FULL`, foreign keys on) in `%LOCALAPPDATA%\TitoPOS\`. Schema changes go through numbered SQL migration files. `001_init.sql` is carried over unchanged from the Python build.

**Testing**: Vitest. Unit tests cover money, time and PINs. Integration tests call the domain functions in `src/lib/` against a temporary SQLite file: sales, voids, receiving, counts, overrides, role rules, staff activity, backup and restore, exports, the ledger balance check, and 5,000-item search speed. They port the 114 Python tests.

**Target Platform**: The server runs on the store's Windows 10/11 counter PC (`next start`, port 8000). Clients are any current browser: Chrome or Edge on the PC; Chrome or Safari on Android or iPhone.

**Project Type**: Web application. One Next.js project at the repository root, not a monorepo.

**Performance Goals**:
- Item search under 1 s with 5,000 items (SC-002).
- A 3-item sale under 60 s end to end (SC-001).
- Owner's day view under 30 s on a phone (SC-009).

**Constraints**:
- All selling and stock flows work offline (III).
- A sale is saved completely or not at all (IV).
- Sales and movements are append-only (IV).
- Money is kept in integer centavos (I).
- Runs on modest hardware with no paid service.
- Transaction bodies are synchronous, with no `await` inside, so requests sharing the one connection never interleave (research decision 13).

**Scale/Scope**: 1 store, 2–6 staff, up to 5,000 items, about 300 sales a day, about 14 staff screens plus 3 owner phone screens.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / Constraint | How the plan meets it | Status |
|---|---|---|
| I. Accurate inventory & pricing | Stock = sum of movements, never edited. Integer centavos; `src/lib/money.ts` never uses floating-point maths for amounts. `sale_line.unit_price_centavos` keeps the price charged. Overselling is blocked unless an owner override is recorded. | PASS |
| II. Easy for non-technical staff | New design system (research decision 12): large touch targets, one sell screen, plain-language errors, and confirmation dialogs that say what will happen for void, write-off, restore and deactivate. All wording carries over from the reviewed list ([checklists/wording-review.md](checklists/wording-review.md)). | PASS |
| III. Offline-first | Server, data, fonts and icons all live on the counter PC. No core flow calls the internet. Remote owner access (Tailscale) is optional and never blocks the till. | PASS |
| IV. Protect records (non-negotiable) | One synchronous `BEGIN IMMEDIATE` transaction per sale, receipt or void. The database triggers from `001_init.sql` block UPDATE/DELETE on sales and movements, except setting void fields once. Hourly-checked daily backups to a separate folder, an overdue/failed banner, and one-step restore that backs up the current data first. Numbered migrations. | PASS |
| V. Expiry & batch tracking | Unchanged: `batch` with lot and expiry; FEFO allocation; expired batches blocked unless overridden; 90-day expiry list; movements link each sale line to its batches. | PASS |
| VI. Small & maintainable | More dependencies and a build step than the Python build. This deviation is justified under Complexity Tracking below. Mitigations: one project (no monorepo), no ORM, no state library, no component kit; database code is plain functions over `node:sqlite`; tests for money, stock, batches, expiry and backup. | PASS (justified) |
| Tech: modest hardware, no paid cloud | Node 24 + a production Next.js build on the existing PC. Tailscale is a separate app, not a code dependency. | PASS |
| Tech: local, open data; CSV export | One SQLite file; CSV exports per [contracts/csv-exports.md](contracts/csv-exports.md), unchanged. | PASS |
| Tech: currency defined once | `src/lib/money.ts` is the only place that parses and formats pesos. | PASS |
| Tech: minimal personal data | No customer data stored; the Rx check stores only a yes flag. | PASS |

**Earlier conflict, still resolved**: The owner's remote access uses Tailscale to reach the counter PC, so no cloud server is needed and the constitution needs **no amendment**. Supabase (as in Akyat PH) was offered and declined by the user because the till would stop without internet.

**Post-design re-check (after Phase 1)**: All rows still PASS. [data-model.md](data-model.md) is unchanged. It keeps sales and movements append-only, with void fields set once and never cleared, and derives stock only from movements. Role rules now live in the domain functions (contracts/ui-routes.md), so they are covered by tests rather than by page wiring alone.

## Project Structure

### Documentation (this feature)

```text
specs/001-pharmacy-pos/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output (unchanged by the re-plan)
├── quickstart.md        # Phase 1 output
├── contracts/
│   ├── ui-routes.md     # Pages, actions, roles, behaviours
│   └── csv-exports.md   # Export file columns (unchanged)
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── layout.tsx                 # <html>, fonts, globals.css
│   ├── globals.css                # Tailwind v4 + the pharmacy @theme tokens
│   ├── signin/page.tsx            # pick name + PIN pad
│   ├── setup/page.tsx             # first run: store name + first owner
│   ├── (staff)/                   # top bar + nav + backup banner; requires sign-in
│   │   ├── layout.tsx
│   │   ├── page.tsx               # Sell screen (client component inside)
│   │   ├── sales/[id]/page.tsx    # sale detail, void
│   │   ├── items/…                # list, new, [id] detail/history, [id]/edit
│   │   ├── receive/…              # delivery form, receipts/[id]/correct
│   │   ├── count/page.tsx
│   │   ├── alerts/page.tsx
│   │   ├── write-off/page.tsx     # owner
│   │   ├── users/…                # owner: staff list, new, [id]/edit
│   │   ├── backup/…               # owner: folder, back up now, restore
│   │   └── reports/summary/page.tsx  # owner
│   ├── owner/                     # phone-first pages, cached by the service worker
│   │   ├── layout.tsx             # "As of" line, bottom tab bar, SW registration
│   │   ├── day/page.tsx
│   │   ├── stock/page.tsx
│   │   └── alerts/page.tsx
│   ├── sales/[id]/slip/page.tsx   # print-only slip, no app chrome
│   └── export/[kind]/route.ts     # CSV downloads (owner)
├── components/                    # Button, Card, Field, Badge, Table, ConfirmDialog, PinPad, Toast, …
├── lib/                           # server-only domain code (plain functions, tested)
│   ├── db.ts                      # connection singleton, pragmas, tx(), migrate()
│   ├── migrations/001_init.sql    # copied unchanged from the Python build
│   ├── money.ts  time.ts          # pesos <-> centavos; UTC storage, Philippine day
│   ├── auth.ts   session.ts       # scrypt PINs, lockout, roles; signed session cookie
│   ├── items.ts  stock.ts         # items, movements, FEFO, receive, count, write-off
│   ├── sales.ts  reports.ts       # complete/void sale; activity, summary, alerts
│   ├── backup.ts csv.ts           # backup/restore/scheduler; CSV with BOM
│   └── actions/                   # Server Actions: parse with zod, call lib, revalidate
├── instrumentation.ts             # starts the hourly backup check once per server start
└── proxy.ts                       # no session cookie -> redirect to /signin

public/sw.js                       # caches /owner/* pages for offline viewing
tests/                             # Vitest: unit/ and integration/ (temp SQLite per test)
scripts/install-startup.ps1        # Task Scheduler entry for `next start` on port 8000
package.json  pnpm-lock.yaml  tsconfig.json  next.config.ts  postcss.config.mjs  vitest.config.ts
```

The Python sources (`app/`, `run.py`, `requirements*.txt`, `pyproject.toml`, the pytest `tests/`) are removed first, because Next.js would treat a root `app/` folder as its app directory. They stay in git history (`eb1b2ff`) as the porting reference.

**Structure Decision**: One Next.js project, following Akyat PH's `apps/web` layout (`src/app`, `src/components`, `src/lib`, `proxy.ts`), but without its monorepo. The domain logic in `src/lib/` is plain synchronous functions over a `node:sqlite` connection, ported one-to-one from the Python modules so tests can call them directly. Pages are Server Components that read through `lib`. Changes go through Server Actions that check input with zod, call `lib`, and revalidate. Only the sell screen, PIN pad, confirm dialogs and toasts are client components.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| VI: more dependencies (Next.js, React, Tailwind, lucide, zod, Vitest) and a build step | The user maintains this app and already works in this exact stack on Akyat PH. They rejected the first build's design. A component-based UI with a design system is the most direct way to a consistent, polished look they can keep up. | **Restyling the Flask/Jinja app**: no new dependencies, but it stays in a stack the maintainer doesn't use, and the user asked for React. **React SPA + the Python API**: two languages and two projects to run. **Next.js + Supabase like Akyat PH**: breaks offline selling (III); declined by the user. |
