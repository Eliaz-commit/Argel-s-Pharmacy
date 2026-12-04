# PostgreSQL production setup

## Database schema

`database/001_schema.sql` creates `users`, `categories`, `products`, `batches`, `stock_receipt`,
`sales`, `sale_lines`, `stock_movement`, `backup_log` and `setting`.
IDs are identity integers, money is integer centavos in BIGINT columns, dates use DATE,
timestamps use TIMESTAMPTZ, PIN hashes use BYTEA, and spreadsheet metadata uses JSONB.
Foreign keys preserve relationships. Unique indexes protect barcodes, SKUs, staff names and batch lots.

Batch `on_hand` is a database-maintained cache of the append-only movement ledger.
A movement locks and updates its batch; CHECK(on_hand >= 0) rejects overselling even with an owner PIN.
The application runtime cannot update the cache directly. Sales and stock transactions share one
checked-out PostgreSQL connection. An advisory transaction lock serializes counter transactions.
Expired stock still requires an owner's PIN; quantities cannot become negative.

## Authentication and permissions

The app retains its PIN/session authentication. This local deployment uses application RBAC and
a restricted PostgreSQL runtime role, rather than exposing PostgreSQL or a Supabase client to browsers.

| Action | Staff | Owner |
| --- | --- | --- |
| View products, sell, receive, count | Yes | Yes |
| Product import/export | Yes | Yes |
| Individual product price edits | No | Yes |
| Staff accounts, PIN resets, role changes | No | Yes |
| Voids, write-offs, financial reports, backups | No | Yes |
| Schema changes or live database restore | No | Operator maintenance |

Every page, action and download checks `requireUser`, `requireOwner` or `getCurrentUser` on the server.
`database/002_permissions.sql` revokes public access and grants `titopos_runtime` only the required
table/column/sequence privileges. It cannot DELETE/TRUNCATE history, modify schema, or directly change
batch quantities. The runtime role is trusted server infrastructure: it can access PIN hashes to
authenticate, and must never be supplied to end users. Owner actions remain checked in server code.
Use a separate schema-owner credential for maintenance; do not run the app as `postgres`.

Keep PostgreSQL bound to localhost and authenticate with SCRAM passwords. Other shop devices connect
to the Next.js app on port 8000, not the database port. No firewall opening for PostgreSQL is needed.
If deployed on Supabase later, deny all anon/authenticated direct table access unless a separate
Supabase Auth/RLS integration is implemented. Existing PIN sessions are not Supabase JWT identities.

## Install and connect locally

Install PostgreSQL 18 for Windows from https://www.postgresql.org/download/windows/ including the
server and command line tools. Keep the `postgres` administrator password private. Start its Windows
service automatically and listen on localhost:5432. `pg_dump` and `pg_restore` should match the server.

In psql connected to the default `postgres` database as administrator:

```sql
CREATE DATABASE titopos;
```

Copy `.env.example` to `.env.local`, replace both passwords, and generate the session key using the
command in that file. Percent-encode special characters in connection URLs. The two URLs initially
need distinct credentials: `DATABASE_ADMIN_URL` is the schema owner; `DATABASE_URL` is the app login
created below. These variables are server-only; never prefix them with NEXT_PUBLIC_. `.env.local`
is ignored by Git. Next.js loads it automatically; the CLI commands explicitly load the same file.

```powershell
pnpm install
pnpm db:migrate
```

Then, connected to `titopos` as administrator, create the restricted app login with a strong password
matching DATABASE_URL (use psql's `\password titopos_app` to enter it without SQL history):

```sql
CREATE ROLE titopos_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT titopos_runtime TO titopos_app;
```

Use `DATABASE_ADMIN_URL` only in the local maintenance environment. Exclude it from any separate
production web hosting environment. `DATABASE_URL` must point to `titopos_app`, not a schema owner.

## Migrate the existing catalog and staff

The selected source is the demo database configured in `.claude/launch.json`. It contains 1,014
spreadsheet products plus two existing demo items and two staff accounts. The owner selected
**products and staff only**, with no demo sales or stock. The source stays intact.

Preview:

```powershell
pnpm db:import-sqlite "C:\Users\Elijah\AppData\Local\Temp\claude\s\216141956926\scratchpad\posdemo-next\titopos.db" --catalog-only
```

Stop the old POS before cutover. Back up its data folder, then apply to the new empty database:

```powershell
pnpm db:import-sqlite "C:\Users\Elijah\AppData\Local\Temp\claude\s\216141956926\scratchpad\posdemo-next\titopos.db" --catalog-only --apply
pnpm exec next build --webpack
pnpm start
```

The importer preserves product/staff IDs and PIN hashes, copies store settings, reconstructs categories
from Product Group, resets sequences, verifies row counts and ledger quantities, and commits once.
It refuses a nonempty destination. It never reads an old database automatically at app startup.
Without --catalog-only it can migrate all history, but refuses legacy negative stock history.
Do not attempt that option for the current demo without explicitly resolving its history first.

Sign in with the existing owner PIN, rotate demo PINs before operational use, choose a PostgreSQL
backup folder, add actual batch/expiry information through Receive, and verify one sale and void.
The old backup path and demo lockout state are not required for production cutover.

## New spreadsheet imports

Use **Items > Import / Export**. The source workbook's sixteen headers are mapped directly.
Choose **Product details only** for the supplied file because it lacks batch numbers and expiration
dates. Its row 1014 (`PRODUCT NAME`, price zero) fails validation; 1,014 valid products were previously
loaded into SQLite and are included by the migration above. Do not reimport quantities as new deliveries.

For bulk stock updates, add Batch Number and Expiration Date (YYYY-MM-DD). Preview, review failed row
numbers, then import valid rows. Quantities replace each batch's current stock through new ledger
adjustments. Other batches remain unchanged. Export a fresh file before adjusting quantities.

## Backups, restore and rollback

The Backup page now invokes `pg_dump --format=custom` and validates the archive with `pg_restore --list`.
Configure PG_DUMP_PATH and PG_RESTORE_PATH if the tools are not on PATH. Failed or overdue backups
still show a banner. Old SQLite .db files are not PostgreSQL archives.

Restore with the POS stopped: `pnpm db:restore "<full path of the .dump file>"` (the Backup page shows
the exact command for each file). It refuses to run while anything is connected to the POS database,
renames the current database to `<name>_before_restore_<timestamp>`, creates a fresh one, restores the
archive into it with `pg_restore --no-owner --exit-on-error` using `DATABASE_ADMIN_URL`, and prints
product, staff and sales counts. If the restore fails, the new database is dropped and the old name is
put back, so nothing changes. To undo a finished restore, stop the POS and rename the kept database back.
No live restore button replaces a database while staff are selling.

If cutover fails before any real PostgreSQL sales, stop the new server and return to the preserved
SQLite release and data folder. Once production sales exist in PostgreSQL, reconcile those before any
rollback; restarting old SQLite code alone would lose those transactions.

## Verification

`pnpm test` runs domain and integration tests against PGlite (a PostgreSQL engine), not SQLite.
`pnpm typecheck`, `pnpm lint`, and the webpack production build check the async call sites and UI.
Local PostgreSQL connection, runtime grants and pg_dump should also be checked on the installed server
before accepting production transactions. Never use the PGlite test injection as a production database.

For ongoing local checks, run `pnpm db:check`. Add `--verify-backup` to write and validate an archive
inside the ignored `.local-postgres` folder. This verification copy does not replace a backup folder
on a second drive. The Windows PostgreSQL service is installed with automatic startup.
