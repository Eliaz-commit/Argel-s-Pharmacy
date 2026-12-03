# Wording review: staff-facing messages

**Purpose**: The owner (or a staff member) reads each message the system shows, before release (constitution, Development Workflow).
Tick each one that is clear, or write the better wording next to it. `{...}` is filled in by the system (a name, amount or date).
Button labels and page text are in `app/templates/`.


## app/__init__.py

- [ ] This page was open too long. Go back, reload the page and try again.

## app/auth.py

- [ ] The PIN must be 4 to 6 digits.
- [ ] Please enter a name.
- [ ] Pick a role: Owner or Cashier.
- [ ] There is already a staff member named {name}.
- [ ] That staff member cannot sign in. Ask the owner.
- [ ] Too many wrong PINs for {u['name']}. Try again in {mins} minute{'s' if mins > 1 else ''}.
- [ ] Too many wrong PINs for {u['name']}. Try again in {LOCK_MINUTES} minutes.
- [ ] Wrong PIN. Please try again.
- [ ] Only the owner can approve this.
- [ ] This is the only owner left. Add another owner first.
- [ ] Only the owner can open this page.

## app/backup.py

- [ ] No backup folder is set. The owner must choose one on the Backup page.
- [ ] Backup folder {folder_text} not found. Is the USB drive plugged in?
- [ ] The backup copy did not check out. Try again, or use another drive.
- [ ] That backup file is missing.
- [ ] That file cannot be opened. It may be damaged, or it is not a backup.
- [ ] That file is not a backup of this system.
- [ ] That backup file is damaged. Pick another one.
- [ ] Nothing was restored, because a copy of the current data could not be saved first. 

## app/items.py

- [ ] Please enter the item name.
- [ ] The price must be more than ₱0.00.
- [ ] Reorder level must be a whole number, like 20, or left blank.
- [ ] Barcode {barcode} is already used by {label(other)}.
- [ ] That item no longer exists.
- [ ] Someone else changed this item while you were editing. The latest details are shown below. Please make your change again.

## app/money.py

- [ ] Please enter an amount.
- [ ] “{text}” is not an amount. Type numbers only, like 125.50.
- [ ] The amount cannot be negative.
- [ ] Use at most 2 digits after the decimal point, like 125.50.

## app/sales.py

- [ ] One of the items is no longer sold. Remove it from the sale.
- [ ] {label(item)} has no stock recorded. Receive it first.
- [ ] {label(item)} batch {b['lot_no']} expired on {timeutil.fmt_date(b['expiry_date'])}. Ask the owner to approve, or remove it.
- [ ] Only {problem['available']} left of {label(item)}. Ask the owner to approve selling more.
- [ ] Please confirm you checked the prescription.
- [ ] Cash is {format_pesos(total - cash)} short.

## app/stock.py

- [ ] Unknown stock change type: {type}.
- [ ] Pick a batch.
- [ ] A {type.replace('_', '-')} must {'add' if SIGN[type] > 0 else 'remove'} stock.
- [ ] The change cannot be zero.
- [ ] Please give a reason.
- [ ] Please give a reason for the owner's approval.
- [ ] The counted quantity must be a whole number, 0 or more.
- [ ] The count is {'+' if diff > 0 else ''}{diff} different from the system. Please give a reason.
- [ ] The quantity to write off must be a whole number above 0.
- [ ] This batch only has {have}. You cannot write off more than that.
- [ ] The correct quantity must be a whole number, 0 or more.
- [ ] That delivery line does not exist.
- [ ] The quantity is already {current}. Nothing to correct.
- [ ] Some of this batch has already been sold, so the quantity cannot go that low. Do a stock count instead.
- [ ] {label}: the expiry date is not a valid date.
- [ ] Add at least one item to receive.
- [ ] Pick an item for every line.
- [ ] {label}: enter the batch/lot number.
- [ ] {label}: the quantity must be a whole number above 0.
- [ ] {label}: enter the expiry date.
- [ ] {label}: batch {lot} is already recorded with expiry {existing['expiry_date'] or 'none'}. Check the lot number or the date.

## app/views/auth.py

- [ ] Pick your name first.
- [ ] Please enter the store name.
- [ ] The two PINs are different. Please type them again.
- [ ] Your owner account is ready. Next: set a backup folder, add your staff and items.
- [ ] {form['name'].strip()} can now sign in.
- [ ] Saved {name}.
- [ ] Deactivate {u['name']}?
- [ ] {u['name']} will no longer be able to sign in. Their past sales and stock records stay, with their name.
- [ ] {u['name']} is deactivated.
- [ ] {u['name']} can sign in again.

## app/views/items.py

- [ ] Added {form['brand_name'].strip()}.
- [ ] Saved {form['brand_name'].strip()}.
- [ ] Stop selling {items.label(item)}?
- [ ] It will no longer appear on the sell screen. Its stock and sales history stay, and you can reactivate it later.
- [ ] Stop selling it
- [ ] {items.label(item)} is no longer sold.
- [ ] {items.label(item)} can be sold again.

## app/views/owner.py

- [ ] The folder {folder or '(blank)'} does not exist. Plug in the drive, or check the spelling.
- [ ] Pick a backup from the list.
- [ ] Restore this backup?
- [ ] This replaces all data with the copy from {timeutil.fmt(timeutil.iso(made))} ({chosen.name}). Anything recorded after that will no longer show. Current data is backed up first, so this can be undone by restoring that copy.
- [ ] Restored {chosen.name}. Please sign in again.
- [ ] That export does not exist.

## app/views/sell.py

- [ ] Void sale #{sale_id}?
- [ ] This sale of {money.format_pesos(sale['total_centavos'])} by {sale['cashier']} on {timeutil.fmt(sale['sold_at'])} will be marked void and its items put back into stock. It stays in the sales history.
- [ ] Void this sale
- [ ] Why is it being voided?
- [ ] Sale #{sale_id} is voided and its stock is back.

## app/views/stock.py

- [ ] Line {n}: pick the item from the list, or scan its barcode.
- [ ] Line {n} ({items.label(item)}): the quantity must be a whole number above 0.
- [ ] Line {n} ({items.label(item)}): cost: {e}
- [ ] {items.label(item)} batch {lot} (expiry {expiry})
- [ ] Saved delivery #{receipt_id}. If a quantity is wrong, correct it below.
- [ ] Corrected. The original quantity stays in the item's history.
- [ ] Write off this stock?
- [ ] {qty_text} of {b['label']} batch {b['lot_no']} will be removed from stock as written off, with your name and the reason. It stays in the item's history.
- [ ] Wrote off {qty_text} of {b['label']} batch {b['lot_no']}.
- [ ] Enter how many you counted, as a whole number (0 if none).
- [ ] Counted batch {batch['lot_no']}: {counted}. 
