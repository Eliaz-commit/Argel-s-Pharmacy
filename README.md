# Pharmacy POS

Point of sale and stock for the pharmacy. It runs on the counter PC; staff use it in a web browser, and
selling works with no internet. Design documents are in [specs/001-pharmacy-pos](specs/001-pharmacy-pos/).

## For staff: a 10-minute walkthrough

**Sign in.** Enter your login code and password. Existing accounts can use their PIN until the owner sets
a password. Everything you do is saved with your name. [Staff permissions guide](docs/staff-rbac.md).

**Sell** (the first screen)
1. Scan the barcode, or type part of the name (brand or generic) and tap the item. Scan again for one more.
2. Change a quantity with **−** and **+**, or remove a line.
3. Type the cash the customer gave. The change shows in green.
4. If an item needs a prescription, tick **I checked the prescription**.
5. Press **Complete sale**. Tap **Print slip** if the customer wants one.

The system always takes stock from the batch that expires first. Expired stock needs the owner's PIN
and a reason. A sale cannot exceed the stock on hand; receive or count stock first if the quantity is wrong.

**Receive a delivery** (Receive)
For each batch in the box, enter the item, the lot number, the expiry date and the quantity, then **Save delivery**.
If you typed a wrong quantity, correct it on the next page. The first entry stays in the history.

**Count the shelf** (Count)
Find the item, count each batch, and type what you counted. If it is different from the system, pick a reason.

**Alerts** lists what has expired (do not sell), what expires within 90 days, and what is running low.

## For the owner

- **Staff**: add profiles, set login codes and passwords, upload avatars, assign individual permissions,
  and deactivate people who leave. Their history stays.
- **Items**: add items, change prices (past sales keep the old price), stop selling an item.
- **Void a sale**: open the sale (Sell screen > latest sales, or Staff activity) and press **Void sale**.
- **Write-off**: remove expired or damaged stock, with a reason. It stays in the item's history.
- **Staff activity**: pick any day to see what each person did: sales, voids, deliveries, counts and write-offs.
- **Sales summary**: totals, cash expected in the drawer, voids, top items, and downloads for Excel.
- **Backup**: pick a folder on a USB drive or a second disk. The system backs up every day and shows a red
  warning on every page if a backup is overdue or failed. **Restore** puts back an older copy. The current data
  is backed up first.

## Setting up the counter PC

Needs Windows 10/11, Node.js 24 (`node --version`) and a running local PostgreSQL server.
Follow [the PostgreSQL setup and migration guide](docs/postgresql.md) to configure private credentials,
create the schema, and migrate the selected products and staff. In PowerShell, in this folder:

```powershell
corepack enable
pnpm install
pnpm db:migrate
pnpm exec next build --webpack
pnpm start
```

Open http://localhost:8000. The first time, it asks for the store name and the owner's name, login code and password.
Then go to **Backup** and choose the backup folder.

Inventory and transactions are kept in PostgreSQL through the server-only `DATABASE_URL` in `.env.local`.
`%LOCALAPPDATA%\TitoPOS\` (or `TITOPOS_DATA`) holds local session keys only. After updating the code,
run `pnpm install`, `pnpm db:migrate` and `pnpm exec next build --webpack`, then restart it.

To start it automatically (with no window) when Windows starts, and keep the PC awake while plugged in:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1
```

**Other phones or tablets in the store** can use it at `http://<counter-PC-name>:8000` over the shop's Wi-Fi.
Windows asks to allow Node.js through the firewall the first time; allow it on **Private** networks only.

## The owner's phone, from anywhere (Tailscale)

1. Install Tailscale on the counter PC and on the owner's phone, and sign in to the same account on both.
   Check that Tailscale's plan terms fit a small business before relying on it.
2. On the counter PC, in PowerShell: `tailscale serve --bg 8000`
3. On the phone, open the `https://<pc-name>.<tailnet>.ts.net` address that command shows, sign in as the
   owner, and use **Add to Home Screen**.

Reports check current permissions against the store PC on every request. Keep the PC reachable;
authenticated financial pages are not saved for offline viewing.

## For the developer

### Product import and export

Staff and owners can open **Items > Import / Export** to download the full inventory as Excel or CSV,
or upload a file and preview row errors before saving valid rows. Uploads are limited to 5 MB and
10,000 rows in one nonempty worksheet. CSV files must use UTF-8 and comma or semicolon separators.

The supplied shop export maps directly: `Barcode`, `Product Name`, `Stock`, `Product Unit`, `Price`,
`Purchase Price`, `Stock Code`, and `Critical Stock`. Remaining source category, tax and sales-list
fields are retained for export; VAT and Price 2 do not alter checkout calculations. Prices are pesos.
Barcodes are text (leading zeros retained); the source export's leading quote is removed.
An existing Barcode or Stock Code updates that item. Conflicting identifiers and duplicate rows fail.
Product Name, positive Price, nonnegative whole Stock and either identifier are required.

**Product details only** leaves quantities unchanged and is suitable for the initial spreadsheet,
which has no batch numbers or expiration dates. **Product details and stock by batch** requires
`Batch Number` and `Expiration Date` (`YYYY-MM-DD`) for expiry-tracked products. `Has Expiry = No`
is supported for products that do not expire. Stock is the absolute quantity for that batch; changes
are appended to the stock ledger with the importing user's ID. Other batches are unchanged. Repeating
the same stock import does not add stock twice. Export a fresh file before making stock edits.
Negative stock must be resolved through stock counts before reimporting. Exports have one row per batch;
rows for multiple batches of one product must have consistent product details. Rows without batches
export with zero stock and can be imported as product details only.

The preview is invalidated if the file, mode or inventory changes. Each valid row saves atomically;
failed rows are listed with spreadsheet row numbers. Existing sale prices and stock history are retained.

For an operator-run catalog import into an existing database (attributed to an active owner ID):

```powershell
pnpm db:import-products "products.xlsx" 1
# Add --apply after reviewing the preview. A PostgreSQL backup is required before applying.
```

Next.js 16 (App Router) with React 19, TypeScript, Tailwind CSS 4 and PostgreSQL through `pg`.
Production has no SQLite fallback. Legacy SQLite is read only by the explicit migration command.

```powershell
pnpm dev         # http://localhost:8000 with hot reload
pnpm test        # Vitest: stock rules, sales, voids, backups, exports
pnpm typecheck
pnpm lint
```

Rules live in `src/lib/` (plain functions over the database); pages and Server Actions in `src/app/` only
call them. Set `TITOPOS_NO_BACKUPS=1` to turn off the daily backup timer while developing.

Full manual release check: [specs/001-pharmacy-pos/quickstart.md](specs/001-pharmacy-pos/quickstart.md).
