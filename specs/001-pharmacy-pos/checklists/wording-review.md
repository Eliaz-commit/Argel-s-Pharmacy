# Wording review: staff-facing messages

**Purpose**: The owner (or a staff member) reads each message the system shows, before release (constitution, Development Workflow).
Tick each one that is clear, or write the better wording next to it. `{...}` is filled in by the system (a name, amount or date).
Messages are listed by the file they come from in `src/`. Button labels and page text are in `src/app/` and `src/components/`.

## Signing in and staff (src/lib/auth.ts, src/lib/actions/auth.ts, src/lib/actions/users.ts, src/lib/session.ts)

- [ ] Pick your name first.
- [ ] The PIN must be 4 to 6 digits.
- [ ] Wrong PIN. Please try again.
- [ ] Too many wrong PINs for {name}. Try again in {n} minute(s).
- [ ] That staff member cannot sign in. Ask the owner.
- [ ] Please enter the store name.
- [ ] The two PINs are different. Please type them again.
- [ ] The store is already set up. Please sign in.
- [ ] Your owner account is ready. Next: set a backup folder, add your staff and items.
- [ ] Please enter a name.
- [ ] Pick a role: Owner or Cashier.
- [ ] There is already a staff member named {name}.
- [ ] That staff member no longer exists.
- [ ] {name} can now sign in.
- [ ] Saved {name}.
- [ ] Deactivate {name}?
- [ ] {name} will no longer be able to sign in. Their past sales and stock records stay, with their name.
- [ ] {name} is deactivated.
- [ ] {name} can sign in again.
- [ ] This is the only owner left. Add another owner first.
- [ ] Only the owner can approve this.
- [ ] Only the owner can do this.
- [ ] Only the owner can open this page.
- [ ] This is done once. You will be the owner, with access to everything.

## Items (src/lib/items.ts, src/lib/actions/items.ts)

- [ ] Please enter the item name.
- [ ] Price: {money message}
- [ ] The price must be more than ₱0.00.
- [ ] Reorder level must be a whole number, like 20, or left blank.
- [ ] Barcode {barcode} is already used by {item}.
- [ ] That item no longer exists.
- [ ] Someone else changed this item while you were editing. The latest details are shown below. Please make your change again.
- [ ] Added {name}.
- [ ] Saved {name}.
- [ ] Stop selling {item}?
- [ ] It will no longer appear on the sell screen. Its stock and sales history stay, and you can reactivate it later.
- [ ] Stop selling it
- [ ] {item} is no longer sold.
- [ ] {item} can be sold again.

## Money (src/lib/money.ts)

- [ ] Please enter an amount.
- [ ] “{text}” is not an amount. Type numbers only, like 125.50.
- [ ] The amount cannot be negative.
- [ ] Use at most 2 digits after the decimal point, like 125.50.

## Selling and voids (src/lib/sales.ts, src/lib/actions/sell.ts, src/components/sell/)

- [ ] Results appear here as you type. A scanned barcode goes straight into the sale.
- [ ] No item found. Check the spelling, or ask the owner to add it.
- [ ] Clear this sale?
- [ ] Add at least one item to the sale.
- [ ] One of the lines is not valid. Remove it and add the item again.
- [ ] Quantities must be 1 or more.
- [ ] One of the items is no longer sold. Remove it from the sale.
- [ ] {item} has no stock recorded. Receive it first.
- [ ] {item} batch {lot} expired on {date}. Ask the owner to approve, or remove it.
- [ ] Only {n} left of {item}. Ask the owner to approve selling more.
- [ ] Please give a reason for the owner's approval.
- [ ] Please confirm you checked the prescription.
- [ ] I checked the prescription
- [ ] Cash is {amount} short.
- [ ] Cash received: {money message}
- [ ] Could not reach the till. Check that the counter PC is on, then try again. The sale was not saved.
- [ ] Something went wrong. Reload the page and try again.
- [ ] Please sign in again.
- [ ] Sale #{n} saved.
- [ ] Void sale #{n}?
- [ ] This sale of {amount} by {name} on {date} will be marked void and its items put back into stock. It stays in the sales history.
- [ ] Void this sale
- [ ] Why is it being voided?
- [ ] Please give a reason for the void.
- [ ] That sale does not exist.
- [ ] This sale was already voided.
- [ ] Sale #{n} is voided and its stock is back.
- [ ] This is not an official receipt.

## Stock: receive, correct, count, write off (src/lib/stock.ts, src/lib/actions/stock.ts, src/app/(staff)/)

- [ ] One line per batch. Type part of the item name and pick it from the list, or scan its barcode. Leave unused lines empty.
- [ ] Add at least one item to receive.
- [ ] Line {n}: pick the item from the list, or scan its barcode.
- [ ] Line {n} ({item}): the quantity must be a whole number above 0.
- [ ] Line {n} ({item}): cost: {money message}
- [ ] Pick an item for every line.
- [ ] {item}: enter the batch/lot number.
- [ ] {item}: the quantity must be a whole number above 0.
- [ ] {item}: enter the expiry date.
- [ ] {item}: the expiry date is not a valid date.
- [ ] {item}: batch {lot} is already recorded with expiry {date}. Check the lot number or the date.
- [ ] These have an expiry date that has already passed: {item} batch {lot} (expiry {date}). Check the dates. If they are right, press Save anyway.
- [ ] Save anyway
- [ ] Saved delivery #{n}. If a quantity is wrong, correct it below.
- [ ] The correct quantity must be a whole number, 0 or more.
- [ ] That delivery line does not exist.
- [ ] The quantity is already {n}. Nothing to correct.
- [ ] Some of this batch has already been sold, so the quantity cannot go that low. Do a stock count instead.
- [ ] Corrected. The original quantity stays in the item's history.
- [ ] Count what is on the shelf for each batch and enter the number. If it is different from the system, pick a reason.
- [ ] No batches received for this item yet.
- [ ] Pick a batch.
- [ ] Enter how many you counted, as a whole number (0 if none).
- [ ] The counted quantity must be a whole number, 0 or more.
- [ ] You counted {n} more/fewer than the system says. Please give a reason.
- [ ] Counted batch {lot}: {n}. The system had {n}, so stock changed by {+/-n}.
- [ ] Counted batch {lot}: {n}. Matches the system.
- [ ] Expired, damaged or recalled stock. Find the item first.
- [ ] This item has no stock to write off.
- [ ] The quantity must be a whole number above 0.
- [ ] Please give a reason, for example: expired.
- [ ] The quantity to write off must be a whole number above 0.
- [ ] This batch only has {n}. You cannot write off more than that.
- [ ] Write off this stock?
- [ ] {n} of {item} batch {lot} will be removed from stock as written off, with your name and the reason. It stays in the item's history.
- [ ] Wrote off {n} of {item} batch {lot}.
- [ ] Please give a reason.
- [ ] The change cannot be zero.

## Backups and exports (src/lib/backup.ts, src/lib/actions/backup.ts, src/app/export/)

- [ ] Backups are not set up yet. The owner must choose a backup folder.
- [ ] No backup folder is set. The owner must choose one on the Backup page.
- [ ] The folder {folder} does not exist. Plug in the drive, or check the spelling.
- [ ] Cannot save files in {folder}. Pick another folder.
- [ ] Backup folder {folder} not found. Is the USB drive plugged in?
- [ ] Backup to {folder} failed ({reason}). Check that the drive is plugged in and has free space.
- [ ] The backup copy did not check out. Try again, or use another drive.
- [ ] Backed up to {file}.
- [ ] Backup folder saved. Backed up to {file}.
- [ ] Pick a backup from the list.
- [ ] Restore this backup?
- [ ] This replaces all data with the copy from {date} ({file}). Anything recorded after that will no longer show. Current data is backed up first, so this can be undone by restoring that copy.
- [ ] That backup file is missing.
- [ ] That file cannot be opened. It may be damaged, or it is not a backup.
- [ ] That file is not a backup of this system.
- [ ] That backup file is damaged. Pick another one.
- [ ] Nothing was restored, because a copy of the current data could not be saved first. {reason}
- [ ] Restored {file}. Please sign in again.
- [ ] That export does not exist.

## Owner's phone and general pages (src/app/owner/, public/sw.js, src/app/*.tsx)

- [ ] As of {date}. If the store PC cannot be reached, this is the last copy your phone saved.
- [ ] Nobody recorded anything on this day.
- [ ] The store PC cannot be reached, and this page was not saved on your phone before. Check that the PC is on and connected, then try again.
- [ ] That page does not exist.
- [ ] Something went wrong. Go back and try again. If it keeps happening, tell the owner.

## Not shown to staff (programming checks only)

- Unknown stock change type: {type}.
- A {type} must add/remove stock.
