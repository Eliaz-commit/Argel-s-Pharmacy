# Staff management and granular access

Owners manage accounts at **Staff > Add staff member** or **Staff > Edit**. The form contains Name,
Login Code, Password, an avatar upload, Active, the permission matrix, and Other Details:
Identification Number, Title, Phone Number, Address, Emergency Contact / Person to Call and Blood Group.

## Login and password transition

Existing IDs become login codes padded to four characters: Tito is `0001` and Ana is `0002`.
Existing PIN credentials remain usable as the login password until an owner sets a new password.
New passwords require 5–128 characters and are salted and hashed with scrypt. Passwords are never
returned in form state or profile responses. Setting a password replaces the account's legacy PIN
for login and owner approvals, and revokes all existing sessions. Editing with a blank password
keeps the existing credential. Disabling an account revokes its sessions; reactivating it does not
revive old cookies. Unknown codes receive the same general credential error as incorrect passwords.
The existing five-attempt account lockout remains in effect.

Owners retain full access. Only owners can create staff, change roles or permissions, reset passwords,
or read other staff members' private profiles. The final active owner cannot be disabled or demoted.

## Permission matrix

Active staff can use the selling screen, view the product catalog and alerts, download inventory,
and view their own same-day sales/slips for till operation. The named permission flags control:

| Checkbox | Pages and actions |
| --- | --- |
| Customers | View, add, edit and deactivate customers at /customers |
| Add / Update Products | Create/edit products and import catalog data |
| Product Deletion | Deactivate/reactivate products; retained stock and sale history stays auditable |
| Suppliers | View, add, edit and deactivate suppliers at /suppliers |
| Inventory Count | Counts and absolute batch stock changes through imports |
| Purchase Invoice — Creation | Receive a delivery and view deliveries the staff member created |
| Purchase Invoice — Full Authority | Includes creation, all delivery records and quantity corrections |
| Sales Discount | Apply a fixed peso discount at checkout |
| Income / Expense | Record and view current-day manual cash entries at /finance |
| Daily Report | View today's sales/activity reports |
| Historical Report | View past sales/activity reports and past manual cash entries |
| Seeing Turnover In Reports | See report amounts and download sales CSV, alongside the required date permission |

New staff start with no optional permissions checked. Existing cashier accounts receive their previous
product import/edit, receipt-creation and count capabilities during migration. Owners can change those
defaults immediately. Stock-only/expiry exports, write-offs, sale voids, staff administration and backup
management remain owner actions. There is no destructive product removal from the historical ledger.

A date range spanning today and previous days requires both Daily Report and Historical Report.
Report access without Seeing Turnover shows counts and quantities while money values are redacted
in server data. CSV sales downloads require turnover permission. Individual sales/slips for other staff
or past days also require the appropriate report date permission and turnover permission. Staff can
always see their own same-day receipts so they can serve customers and print slips.

## New basic business features

Customers and Suppliers provide searchable directories with contact details and active/inactive status.
They are independent permissions. The receiving workflow remains the purchase-invoice equivalent:
creation records products, batches, costs, supplier text and stock, while full authority allows corrections.

Income / Expense records append-only manual income and expense entries with their description,
author and timestamp. It is separate from automatically recorded POS sales. Corrections are compensating
entries, not edits or deletion of history. Past-day manual entries need Historical Report permission.

Sales Discount is a fixed peso amount. The server reloads current permissions, recomputes the subtotal
from product prices and requires a nonnegative discount smaller than the subtotal. It saves the discount
with the sale and prints it on the slip. Sales totals and turnover are net of discount; top-product line
amounts remain gross. The line-based CSV includes sale_discount_total and sale_net_total columns;
these sale-level values repeat on each line of that sale and must not be summed across duplicated sale IDs.

## Backend and database enforcement

`permissions.ts` defines the allowed flags and shared UI checks. `session.ts` reads the active account,
role, permission flags and session version from PostgreSQL on every request. Protected pages and server
actions call requirePermission/requireReport; hiding a link alone never authorizes an action. Sensitive
domain operations also validate permissions where actors are passed. JSON permission flags are validated
against a database allowlist, so unknown keys and nonboolean values are rejected.

`database/004_staff_rbac.sql` stores profiles and permissions on users, adds the new contact/cash tables,
session revocation trigger and staff-change audit records. The existing restricted PostgreSQL runtime role
remains the trusted backend identity. Browsers receive signed HTTP-only cookies, never database credentials.
RBAC is enforced by the backend rather than Supabase-style JWT RLS; direct access to the database is not
provided to staff. Administrative maintenance credentials are kept separate from the runtime connection.

## Avatar and profile privacy

Avatar uploads accept actual JPEG/PNG/WebP images up to 2 MB and 16 megapixels. The server decodes,
resizes to 256 × 256, strips metadata and stores a JPEG in PostgreSQL. SVG and malformed input are rejected.
The image route requires a signed-in user and permits only that staff member or an owner. It returns
private/no-store responses. Personal details are read only by owner-only staff pages; they are not included
in the public sign-in page, the navigation's actor object or the selling page's owner selector.

Authenticated reports are no longer cached for offline viewing. Static assets may be cached; the service
worker clears earlier owner-page caches so permission revocation is not bypassed with saved report HTML.

## Deployment

Back up PostgreSQL, run `pnpm db:migrate`, build with `pnpm exec next build --webpack`, then restart the POS.
The migration preserves existing products, staff identities, PIN hashes, sales and stock movements.
Refresh the browser after deployment. Owners should review the initial cashier permissions and set new
passwords for production use. Existing credentials are not reset automatically by installation.
