# Feature Specification: Pharmacy POS & Item Inventory

**Feature Branch**: `001-pharmacy-pos`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "so basically, I want to create a POS ITEMS website for my uncle's pharmacy store"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ring up a sale at the counter (Priority: P1)

A cashier finds each item the customer is buying (by scanning its barcode or typing part of its name), sets the quantity, sees the running total, takes the cash, and the system shows the change due and saves the sale. Stock goes down automatically, taken from the batch that expires soonest.

**Why this priority**: Selling is the reason the store exists. With only this story and a list of items, the store can already replace its paper or manual process.

**Independent Test**: Load a few items with stock, ring up a sale of several items, pay in cash, and check that the total and change are correct, the sale appears in the sales history, and each item's stock went down by the amount sold.

**Acceptance Scenarios**:

1. **Given** an item with 10 in stock, **When** the cashier sells 3 and completes payment, **Then** the sale is saved with the price charged and the stock shows 7.
2. **Given** an item with two batches (expiring March and June), **When** the cashier sells 1, **Then** it is taken from the March batch and the sale line records that batch.
3. **Given** a sale in progress, **When** the cashier enters cash received less than the total, **Then** the system will not complete the sale and says how much more is needed.
4. **Given** the only remaining batch of an item is expired, **When** the cashier adds that item, **Then** the system blocks it and explains it is expired, unless the owner approves an override (recorded with who and why).
5. **Given** the internet is down, **When** the cashier rings up a sale, **Then** the sale completes normally.
6. **Given** a completed sale, **When** the owner voids it, **Then** it is marked void with who, when and why, the stock is returned to the same batches, and the original sale stays visible in history.

---

### User Story 2 - Manage the item list and prices (Priority: P1)

The owner adds items the store sells: name (brand and generic), strength/form (e.g. 500 mg tablet), unit of sale, barcode if it has one, selling price, and whether it needs a prescription. The owner can change prices and stop selling an item without deleting its history.

**Why this priority**: No sale is possible without items and prices; this ships together with Story 1 as the MVP.

**Independent Test**: Add an item, find it by name, generic name and barcode, change its price, and confirm a sale made before the price change still shows the old price.

**Acceptance Scenarios**:

1. **Given** no item named "Paracetamol 500mg tablet", **When** the owner adds it with a price, **Then** cashiers can find it by typing "parac" or the generic name.
2. **Given** an item sold yesterday at ₱5.00, **When** the owner changes its price to ₱6.00, **Then** new sales charge ₱6.00 and yesterday's sale still shows ₱5.00.
3. **Given** an item with past sales, **When** the owner deactivates it, **Then** it no longer appears when selling but its sales history remains.
4. **Given** a barcode already assigned to another item, **When** the owner enters it for a new item, **Then** the system refuses and names the item that already uses it.

---

### User Story 3 - Receive stock with batch and expiry (Priority: P2)

When a delivery arrives, staff record each item received: quantity, batch/lot number, expiry date, and (optionally) supplier and cost. Stock goes up by that amount under that batch.

**Why this priority**: Without receiving, stock counts drift and expiry tracking is impossible; it is needed soon after selling starts.

**Independent Test**: Receive 50 units of an item under a new batch with an expiry date, then check the item shows 50 more in stock and the batch appears with its expiry.

**Acceptance Scenarios**:

1. **Given** an item with 0 stock, **When** staff receive 50 units of batch "A123" expiring 2027-06-30, **Then** stock shows 50 and batch A123 is listed with that expiry and the name of the staff member who received it.
2. **Given** a receipt form, **When** staff enter an expiry date already in the past, **Then** the system warns and asks for confirmation before saving.
3. **Given** a receipt was entered with the wrong quantity, **When** staff correct it, **Then** a correcting entry is recorded and the original entry remains visible.

---

### User Story 4 - See what is expiring and what is running low (Priority: P2)

The owner opens a screen that lists batches already expired, batches expiring within 90 days, and items at or below their reorder level, so they can pull, return, discount or reorder stock.

**Why this priority**: Prevents selling expired medicine and running out of fast movers; depends on Story 3 data.

**Independent Test**: With batches expiring in 30 days, 200 days and last week, and one item below its reorder level, open the screen and confirm each appears in the right list.

**Acceptance Scenarios**:

1. **Given** a batch expiring in 30 days, **When** the owner opens the expiry list, **Then** it appears under "expiring soon" with days remaining.
2. **Given** an item with reorder level 20 and 15 in stock, **When** the owner opens the low-stock list, **Then** it appears with its current count.
3. **Given** expired stock is found, **When** the owner records it as written off, **Then** stock goes down through a recorded write-off with the reason.

---

### User Story 5 - Adjust stock after a physical count (Priority: P3)

Staff count what is on the shelf and enter the real quantity for a batch; the system records the difference as an adjustment with a reason (damaged, lost, count correction).

**Why this priority**: Keeps stock honest over time, but the store can run for a while without it.

**Independent Test**: Set a batch's counted quantity lower than the system's, give a reason, and check stock matches the count and the adjustment shows in the item's history.

**Acceptance Scenarios**:

1. **Given** the system shows 30 of a batch, **When** staff enter a counted quantity of 28 with reason "damaged", **Then** stock shows 28 and a −2 adjustment is recorded with who, when and why.
2. **Given** cashier Ana counted an item on Tuesday, **When** anyone views that item's stock, **Then** it shows "Last counted by Ana" with the date and time.

---

### User Story 6 - Daily sales summary and export (Priority: P3)

At closing, the owner sees today's sales: number of sales, total amount, cash expected in the drawer, voided sales, and top items. Any date range can be viewed, and sales, stock and expiry lists can be exported to a spreadsheet file.

**Why this priority**: Useful for closing up and bookkeeping, but not needed to sell.

**Independent Test**: Make three sales and void one, then open today's summary and check the counts and totals match.

**Acceptance Scenarios**:

1. **Given** three completed sales and one voided sale today, **When** the owner opens today's summary, **Then** it shows 3 sales, their total, and lists the void separately.
2. **Given** any date range, **When** the owner exports sales, **Then** a spreadsheet file is produced with one row per sale line.

---

### User Story 7 - Owner checks the store from his phone (Priority: P2)

The owner, away from the store, opens the system on his phone, picks a day such as last Monday, and sees what each staff member did: sales made, voids, stock received and adjustments. He can also check current stock, what is expiring and what is running low.

**Why this priority**: The owner wants to oversee the store without being there or using a PC; it relies on sales and stock data from Stories 1–3.

**Independent Test**: Have two cashiers each make sales and one receive stock on a given day, then sign in as owner from a phone off the store's network, choose that day, and check each person's activity and totals match.

**Acceptance Scenarios**:

1. **Given** cashier Ana made 12 sales and cashier Ben made 8 on Monday, **When** the owner opens Monday's activity on his phone, **Then** he sees each person's sales count and total, and can open any sale to see its lines.
2. **Given** the store's internet was down for an hour, **When** the owner checks during the outage, **Then** he sees data as of the last update with the time it was last updated, and the missing sales appear once the connection returns.
3. **Given** a cashier signs in, **When** they try to open the owner's activity view, **Then** access is refused.

---

### User Story 8 - Backups and restore (Priority: P2)

The system backs up all data automatically on a regular schedule to a separate location (e.g. a USB drive or second folder), warns visibly when a backup is overdue or failed, and lets the owner restore from a chosen backup in one step.

**Why this priority**: Sales and stock records are the store's books; losing them cannot be undone (constitution principle IV).

**Independent Test**: Make a sale, take a backup, make another sale, restore the backup, and confirm only the first sale is present.

**Acceptance Scenarios**:

1. **Given** no backup has succeeded for more than 1 day, **When** anyone opens the system, **Then** a visible warning says so and how to fix it.
2. **Given** a backup file, **When** the owner chooses restore and confirms, **Then** all data returns to the state at that backup.

---

### Edge Cases

- Selling more than is in stock: the system blocks it, showing the quantity available; the owner may override, and the override is recorded.
- A sale spans two batches (e.g. selling 5 when the earliest batch has 3): it takes 3 from the first and 2 from the next, and records both.
- Power cut or browser closed mid-sale: the sale is either fully saved or not saved at all; no half-sales and no stock change without a sale.
- Item has no barcode: it can be found by name search.
- Item with no expiry date (e.g. some supplies): it is tracked without expiry and excluded from expiry lists.
- Price set to zero or negative: refused.
- Prescription-only item sold: the cashier is reminded it needs a prescription before the sale can finish (see FR-019).
- Two staff edit the same item at once: the second save is told the item changed and shown the latest values.
- Backup location missing (USB unplugged): backup fails, and the warning appears; selling continues.

## Requirements *(mandatory)*

### Functional Requirements

**Items and prices**

- **FR-001**: Owner MUST be able to add, edit and deactivate items with: brand name, generic name, strength/form, unit of sale, optional barcode, selling price, optional reorder level, prescription-required flag, and whether it has an expiry date.
- **FR-002**: Barcodes MUST be unique across items.
- **FR-003**: Prices MUST be exact to the centavo, greater than zero, and shown in Philippine pesos (₱).
- **FR-004**: Item search MUST match on partial brand name, generic name or barcode.

**Selling**

- **FR-005**: Cashiers MUST be able to build a sale by scanning or searching items, changing quantities, and removing lines before payment.
- **FR-006**: The system MUST show the running total and, after cash is entered, the change due; it MUST NOT complete a sale if cash received is less than the total.
- **FR-007**: Each completed sale MUST record date/time, cashier, each line's item, quantity, unit price charged, batch(es) drawn from, total, and cash received.
- **FR-008**: Sales MUST deduct stock from the earliest-expiring non-expired batch first, splitting across batches when needed.
- **FR-009**: The system MUST block selling expired batches and selling more than is in stock, unless the owner approves an override, which is recorded with who and why.
- **FR-010**: A completed sale MUST be saved entirely or not at all.
- **FR-011**: The system MUST produce a printable sales slip for each sale.
- **FR-012**: Owner MUST be able to void a completed sale with a reason; a void returns stock to the original batches, and the sale stays in history marked void. Sales are never deleted.
- **FR-013**: Discounts (including senior citizen / PWD) are out of scope for v1; every line sells at the item's current price.

**Stock**

- **FR-014**: Staff MUST be able to receive stock per item with quantity, batch/lot number, expiry date (when the item has one), and optional supplier and unit cost.
- **FR-015**: Every stock change (sale, void, receipt, adjustment, write-off, correction) MUST be recorded as a movement with type, quantity, batch, who, when and reason; stock MUST NOT be edited directly.
- **FR-016**: Staff MUST be able to record a physical count for a batch; the difference is saved as an adjustment with a reason.
- **FR-017**: Each item MUST show its current stock in total and per batch, and its movement history. Every inventory line MUST show the name of the staff member responsible: each batch shows who received it and when, each item shows who last counted it and when, and each movement in the history shows who made it.

**Alerts and reports**

- **FR-018**: The system MUST list expired batches, batches expiring within 90 days, and items at or below reorder level.
- **FR-019**: When a prescription-required item is in a sale, the system MUST show a "check the prescription" reminder that the cashier must confirm before the sale can finish; the sale records that it was confirmed. No prescription details are stored.
- **FR-020**: The system MUST show a daily summary (sales count, total, expected cash, voids, top items) and allow any date range.
- **FR-021**: Sales, items/stock and expiry lists MUST be exportable to a spreadsheet (CSV) file.

**Users and access**

- **FR-022**: Each person MUST sign in with their own name and PIN; every sale and stock change records who did it.
- **FR-023**: There MUST be two roles: **Owner** (everything, including prices, voids, overrides, users, backup/restore) and **Cashier** (sell, look up items, receive stock, record counts).

**Reliability and data**

- **FR-024**: Selling, receiving and adjusting stock MUST work with no internet connection.
- **FR-025**: The system MUST back up all data automatically at least daily to a location separate from the main data, MUST warn visibly when a backup is overdue or has failed, and MUST let the owner restore a chosen backup in one confirmed step.
- **FR-026**: Staff MUST be able to use the system in a web browser at the store. The owner MUST be able to sign in from his own phone, from anywhere with internet, without needing a PC, to see sales, staff activity and inventory (FR-028). If the store's internet is down, selling continues (FR-024) and the owner's view catches up once the connection returns, showing when it was last updated.
- **FR-028**: The owner MUST be able to pick any day (e.g. last Monday) and see what each staff member did that day: their sales, voids, stock receipts, counts and adjustments, with times and amounts.
- **FR-029**: The owner MUST be able to view current stock, batches, expiry and low-stock lists from his phone, on a layout that fits a phone screen.
- **FR-027**: Destructive actions (void, write-off, restore, deactivate) MUST ask for confirmation and say what will happen; error messages MUST say what went wrong and what to do, in plain language.

### Key Entities

- **Item**: something the store sells. Brand and generic name, strength/form, unit, barcode, current price, reorder level, prescription-required, has-expiry, active/inactive.
- **Batch**: a lot of one item received together. Lot number, expiry date, quantity on hand (derived from movements), received by (staff) and when, optional supplier and cost.
- **Stock Movement**: one change to a batch's quantity. Type (sale, void, receipt, adjustment, write-off, correction), quantity (+/−), who, when, reason, link to the sale or receipt that caused it.
- **Sale**: one customer transaction. Date/time, cashier, lines, prescription-check confirmed (if any Rx item), total, cash received, change, status (completed/voided with who/when/why).
- **Sale Line**: one item in a sale. Item, quantity, unit price charged, batch(es) drawn from.
- **Stock Receipt**: one delivery entry. Date, staff, supplier (optional), lines of item + batch + quantity + expiry + cost.
- **User**: a staff member. Name, PIN, role (Owner/Cashier), active/inactive.
- **Backup**: a saved copy of all data. Date/time, location, success/failure.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A cashier can complete a 3-item cash sale in under 60 seconds.
- **SC-002**: Finding an item by name or barcode shows results in under 1 second with 5,000 items in the list.
- **SC-003**: A new staff member can ring up a sale correctly after a walkthrough of 10 minutes or less, with no other help.
- **SC-004**: After any mix of sales, voids, receipts and adjustments, the stock shown for every batch equals receipts minus sales plus voids plus/minus adjustments, with zero discrepancies.
- **SC-005**: No expired batch is sold without a recorded owner override.
- **SC-006**: The store can sell for a full day with no internet connection, with no lost sales.
- **SC-007**: Restoring from the latest backup returns all data from that backup with zero missing sales or stock records, in under 5 minutes.
- **SC-009**: Away from the store, the owner can open any day's staff activity on his phone in under 30 seconds, and sales made while the store had internet appear within 5 minutes.
- **SC-008**: Closing-time summary takes under 2 minutes to read and matches cash counted, apart from real cash-handling errors.

## Assumptions

- The store is in the Philippines; currency is the peso (₱) with centavos.
- No discounts in v1 (senior citizen / PWD discounts are handled outside the system for now).
- The store has an internet connection most of the time; it may drop, so selling must not depend on it.
- Payment is cash only for the first version; GCash/Maya, cards and customer credit (utang) are out of scope for now.
- The system prints a simple sales slip, not a BIR-registered official receipt or sales invoice; official receipts stay on the store's current process.
- A single store; no multi-branch support.
- Barcode scanners that act like a keyboard are supported; no special hardware integration.
- Customer records are not needed to make a sale; none are kept except what discounts or prescriptions legally require.
- Items are sold in one unit each (e.g. per tablet or per box); selling the same item in both pieces and boxes is out of scope for v1 (add the box as its own item if needed).
- Supplier management, purchase orders, returns to supplier, and accounting are out of scope.
- Dangerous-drug (S2) logbook requirements are out of scope for v1.
- Expiry warning window defaults to 90 days, per the constitution.
- Existing item data, if any, will be entered by hand; bulk import from a spreadsheet is out of scope for v1.
