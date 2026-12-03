# Implementation Plan: Pharmacy POS & Item Inventory

**Branch**: `001-pharmacy-pos` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-pharmacy-pos/spec.md`

## Summary

A point-of-sale and inventory web app for one pharmacy:

- **Selling**: cash sales with stock taken from the batch that expires first.
- **Items and stock**: the item list and prices; receiving stock with batch and expiry; counts and adjustments that show the staff member's name.
- **Reports**: expiry and low-stock lists, daily summaries and CSV export.
- **Owner's phone view**: what each staff member did on any day, plus current stock.
- **Backups**: automatic backups with one-step restore.

**Technical approach** (see [research.md](research.md)): a small Python/Flask app runs on the counter PC with all data in one local SQLite file. Staff use it in a browser on the counter PC or on store Wi-Fi. The owner reaches it from his phone anywhere through Tailscale over HTTPS. Selling never needs the internet, and no cloud service is required.

## Technical Context

**Language/Version**: Python 3.13

**Primary Dependencies**: Flask 3.x (pages, forms, sessions, Jinja templates), waitress 3.x (Windows-friendly server). Everything else comes from the standard library: `sqlite3`, `hashlib`, `csv`, `datetime`. Front end: plain HTML/CSS plus a little vanilla JavaScript (sell screen, service worker). No build step.

**Storage**: SQLite (one file, WAL mode, `synchronous=FULL`, foreign keys on) in `%LOCALAPPDATA%\TitoPOS\`; schema changes through numbered SQL migration files.

**Testing**: pytest (unit tests plus integration tests through Flask's test client against a temporary database).

**Target Platform**: The server runs on the store's Windows 10/11 counter PC. Clients are any current browser: Chrome or Edge on the PC; Chrome or Safari on Android or iPhone.

**Project Type**: Web application, server-rendered, single project.

**Performance Goals**: Item search under 1 s with 5,000 items (SC-002); a 3-item sale under 60 s end to end (SC-001); owner's day view under 30 s on a phone (SC-009).

**Constraints**: Works offline for all selling and stock flows (III); a sale is saved completely or not at all (IV); append-only sales and movements (IV); money in integer centavos (I); runs on modest hardware with no paid service.

**Scale/Scope**: 1 store, 2–6 staff, up to 5,000 items, about 300 sales a day, about 8 screens for staff plus 3 owner phone screens.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / Constraint | How the plan meets it | Status |
|---|---|---|
| I. Accurate inventory & pricing | Stock = sum of movements, never edited. Integer centavos. `sale_line.unit_price_centavos` keeps the price charged. Overselling blocked unless an owner override is recorded. | PASS |
| II. Easy for non-technical staff | One sell screen, large buttons, plain-language errors (see [contracts/ui-routes.md](contracts/ui-routes.md)); confirmation pages for void, write-off, restore, deactivate. Wording reviewed by the user before release. | PASS |
| III. Offline-first | Server and data are on the counter PC; no core flow calls the internet. Remote owner access (Tailscale) is optional and never blocks the till. | PASS |
| IV. Protect records (non-negotiable) | One transaction per sale/receipt/void. No UPDATE/DELETE on sales or movements except setting void fields once. Hourly-checked daily backups to a separate folder, overdue/failed banner, one-step restore that backs up current data first. Numbered migrations. | PASS |
| V. Expiry & batch tracking | `batch` with lot and expiry; receiving requires both (expiry when the item has one). FEFO allocation; expired batches blocked unless overridden. 90-day expiry list. Movements link each sale line to its batches. | PASS |
| VI. Small & maintainable | 2 runtime dependencies (Flask, waitress) and 1 dev dependency (pytest), each justified in research.md. No SPA or ORM. Tests for money, stock, batches, expiry, backup. | PASS |
| Tech: modest hardware, no paid cloud | Runs on the existing PC. Tailscale's free plan is a separate app, not a dependency of the code (terms to verify: research.md Risks 1). | PASS |
| Tech: local, open data; CSV export | One SQLite file; CSV exports per [contracts/csv-exports.md](contracts/csv-exports.md). | PASS |
| Tech: currency defined once | `app/money.py` is the only place that parses and formats pesos. | PASS |
| Tech: minimal personal data | No customer data stored; Rx check stores only a yes flag. | PASS |

**Spec conflict resolved**: The spec checklist flagged that the owner's remote access might need a cloud server. Research decision 1 meets it with Tailscale reaching the counter PC, so the constitution needs **no amendment**.

**Post-design re-check (after Phase 1)**: All rows still PASS. [data-model.md](data-model.md) keeps sales and movements append-only (void fields are set once and never cleared) and derives stock only from movements.

## Project Structure

### Documentation (this feature)

```text
specs/001-pharmacy-pos/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   ├── ui-routes.md     # Pages, forms, roles, behaviours
│   └── csv-exports.md   # Export file columns
└── tasks.md             # Phase 2 output (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
app/
├── __init__.py          # create_app(): config, data folder, db, blueprints, backup thread
├── db.py                # connect (pragmas), transaction helper, migration runner
├── migrations/
│   └── 001_init.sql
├── money.py             # parse/format pesos <-> integer centavos
├── timeutil.py          # UTC storage, Philippine-day boundaries
├── auth.py              # PIN hashing, sign-in, role decorators, owner-override check
├── stock.py             # movements, batch quantities, FEFO allocation
├── sales.py             # complete sale, void sale
├── backup.py            # backup, restore, schedule, status
├── reports.py           # daily summary, staff activity, expiry/low-stock, CSV
├── views/
│   ├── sell.py          # sell screen, slip
│   ├── items.py         # items & prices
│   ├── stock.py         # receive, count, adjust, write-off, item history
│   ├── owner.py         # day activity, reports, exports, users, backup/restore
│   └── auth.py          # sign in / out
├── templates/           # Jinja pages (base.html carries the backup banner)
└── static/
    ├── app.css
    ├── sell.js          # scanner input, running total, change due
    └── sw.js            # caches owner pages for offline viewing

tests/
├── unit/                # money, FEFO, stock sums, PIN, time boundaries
└── integration/         # sale, void, receive, count, overrides, roles, backup/restore, exports

run.py                   # waitress entry point (port 8000)
requirements.txt         # flask, waitress
requirements-dev.txt     # pytest
```

**Structure Decision**: A single Python project. The domain logic (`stock.py`, `sales.py`, `backup.py`, `reports.py`) is plain functions over a SQLite connection, so tests call it directly. `views/` holds only the HTTP and form code. No separate front-end project.

## Complexity Tracking

No constitution violations to justify.
