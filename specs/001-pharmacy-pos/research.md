# Research: Pharmacy POS & Item Inventory

**Feature**: [spec.md](spec.md) | **Date**: 2026-12-03

Each decision resolves an open question from the plan's Technical Context.

## 1. Where the system runs (and the owner's remote access)

- **Decision**: The app runs on the **counter PC** as a small local web server with its data in one SQLite file on that PC. Staff use it in a web browser: on the counter PC itself, or on any phone/tablet on the store's Wi-Fi. The owner reaches the same app from his phone, anywhere, through **Tailscale** (a free private network app on the counter PC and his phone), served over HTTPS with `tailscale serve`.
- **Rationale**:
  - Selling never touches the internet: the till talks to its own PC (constitution III, spec FR-024).
  - Data stays local in an open format (constitution Technical Constraints).
  - No always-on cloud server and nothing to pay for, so the conflict flagged in the spec checklist is resolved **without amending the constitution**.
  - The app is never exposed to the public internet; only devices signed into the uncle's Tailscale account can reach it.
  - No sync code: the owner sees the live data directly.
- **Trade-offs**: The counter PC must be on and online for the owner to see live data. When it is not, the owner's phone shows the last pages it loaded, labelled with the time they were loaded (see decision 6), which is what spec FR-026 and Story 7 scenario 2 ask for.
- **Alternatives considered**:
  - *Hosted cloud app (e.g. a hosted database plus web host), PWA with offline queue for the till*: needs a paid or quota-limited cloud service, sync and conflict handling for sales and stock, and amending constitution III and the Technical Constraints. Much more code, for a store with one counter.
  - *Local app plus a one-way push of data to a cloud mirror*: keeps selling local, but adds a second store of data, sync code and a hosted service, all to cover the times the counter PC is off.
  - *Cloudflare Tunnel*: free and allowed for business use, but publishes the app on a public URL, so security rests entirely on the app's own login. Kept as the fallback if Tailscale's terms don't fit (see Risks).

## 2. Language and framework

- **Decision**: **Python 3.13** (already installed on this PC) with **Flask** (server-rendered pages using Jinja templates) and **waitress** as the server on Windows.
- **Rationale**: Python's standard library already has `sqlite3`, the SQLite online-backup API, `hashlib.scrypt` for PINs, `csv` and `decimal`. Flask plus waitress are two mature, well-documented dependencies. Server-rendered HTML forms keep the front end to plain HTML/CSS with a small script for the sell screen. That is easy for one developer coming back after months away (constitution VI).
- **Alternatives considered**: *Node 24* with built-in `node:sqlite` (also installed): `node:sqlite` is newer and less proven than Python's `sqlite3`, and it still needs a web framework and a template engine. *A React/SPA front end*: a build step and a second project, not needed for forms and lists. *Django*: more framework than this store needs.

## 3. Storage, atomic sales, and stock

- **Decision**: One SQLite file in WAL mode with `foreign_keys=ON` and `synchronous=FULL`. Money is stored as **integer centavos**. Stock is never a stored number. It is the sum of `stock_movement` rows per batch, and every change inserts movements. A sale, its lines and its movements are written in **one transaction** (`BEGIN IMMEDIATE`).
- **Rationale**: Covers constitution I and IV and spec FR-010 and FR-015. With `synchronous=FULL`, power loss after commit cannot lose the sale; before commit, nothing was written. A store of this size (thousands of items, hundreds of sales a day) makes summing movements fast, with an index on `(batch_id)`.
- **Alternatives considered**: A stored `qty_on_hand` column updated alongside movements: faster reads, but two sources of truth that can drift. Add one only if summing ever proves slow.

## 4. FEFO batch allocation

- **Decision**: When a sale line is added, the server takes the item's non-expired batches with stock > 0, sorted by expiry (earliest first; no-expiry batches last), and allocates the quantity across them in order. If the batches don't cover the quantity, or only expired stock is left, the line needs an **owner override** (owner PIN plus a reason), saved on the movement.
- **Rationale**: Constitution V and spec FR-008/FR-009. Allocation runs inside the sale transaction, so two tills cannot sell the same unit.

## 5. Sign-in and roles

- **Decision**: Staff pick their name and enter a 4–6 digit PIN. PINs are stored as scrypt hashes with a per-user salt. The session is a signed Flask cookie (secret key generated on first run and kept next to the database). Cashiers are signed out after 12 hours. Overrides ask for the **owner's PIN** at the moment of override, so a cashier's sale can get approval without switching users. After 5 wrong PINs in a row, that user is locked for 5 minutes.
- **Rationale**: Spec FR-022/FR-023. PIN entry is fast at a counter. Remote access already needs the Tailscale account, so the PIN is a second barrier rather than the only one.

## 6. Owner's phone view, including offline

- **Decision**: The owner pages (day activity, stock, expiry, low stock) use a mobile-first layout. A small **service worker** caches each owner page when it loads. Each page prints "As of <time>", so when the counter PC can't be reached, the phone shows the last copy with that time. Service workers need HTTPS; `tailscale serve` provides it with a free certificate on the `*.ts.net` name.
- **Rationale**: Meets spec FR-026, FR-029, SC-009 and Story 7 scenario 2 in about 30 lines of JavaScript, with no sync code.

## 7. Backups and restore

- **Decision**: A background thread in the server takes a backup with SQLite's online backup API (`Connection.backup`) at startup and every hour if the last success was more than 24 hours ago, plus a **"Back up now"** button. Backups go to a folder set by the owner (default: a USB drive or a second disk), keeping the last 30 daily files. Each attempt is logged. A red banner on every page shows when the last success is over 24 hours old or the last attempt failed. **Restore** (owner only, with confirmation) first backs up the current data, then copies the chosen backup into the live database using the same API.
- **Rationale**: Constitution IV, spec FR-025, SC-007. Uses the standard library only.
- **Note**: For off-site safety, the owner may point the backup folder at a cloud-synced folder (e.g. Google Drive for Desktop). That's optional and needs no code.

## 8. Barcode scanners, printing, CSV

- **Decision**:
  - **Barcode scanners**: USB scanners that act as keyboards type into the sell screen's search box. An exact barcode match adds the item at once.
  - **Sales slip**: a print page sized for 58 mm and 80 mm thermal printers with CSS `@page`, printed through the browser's print dialog.
  - **CSV export**: uses Python's `csv` module with a UTF-8 BOM so Excel opens peso signs correctly.
- **Rationale**: No hardware drivers or extra libraries (spec Assumptions).

## 9. Dates, time zone, and "a day"

- **Decision**: Store timestamps as UTC ISO-8601 text. A "day" in reports and the owner's activity view means 00:00–23:59 Philippine time, a fixed UTC+08:00 offset (the Philippines has no daylight saving time), so no time-zone package is needed on Windows.
- **Rationale**: Sales made near midnight fall on the correct business day, and the meaning of a day stays fixed if the PC clock's zone changes.

## 10. Testing

- **Decision**: **pytest**:
  - **Unit tests** for money, FEFO allocation, stock sums, PIN hashing and the void reversal.
  - **Integration tests** through Flask's test client against a temporary SQLite file: full sale, void, receive, count, overrides, role checks, backup then restore.
- **Rationale**: Constitution VI and the Development Workflow (money/stock/batch/expiry/backup must have tests).

## 11. Running on the counter PC

- **Decision**: `run.py` starts waitress on port 8000, listening on the local network. A Windows Task Scheduler task runs it at logon. The app writes its data folder to `%LOCALAPPDATA%\TitoPOS\` (database, secret key, settings) unless `TITOPOS_DATA` is set.
- **Rationale**: Starts by itself after a reboot or power cut. One well-known folder to back up.

## Risks and things to verify before go-live

1. **Tailscale terms**: confirm the free plan allows this use for a small business. If not, use their low-cost paid tier, or switch to Cloudflare Tunnel with Cloudflare Access (free) protecting the URL. The app code is the same either way.
2. **Counter PC must stay on** during store hours for live owner access. Set Windows to never sleep while plugged in.
3. **Wi-Fi devices**: phones/tablets used as extra tills need the store's Wi-Fi up (not internet). If Wi-Fi drops, the counter PC itself still sells.
4. **Thermal printer**: test the slip layout on the store's actual printer, if it has one.
