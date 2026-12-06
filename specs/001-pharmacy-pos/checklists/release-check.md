# Release check: Pharmacy POS

**Purpose**: Record of the release run required by the constitution (a sale, a stock receipt and a backup/restore, end to end).
**Feature**: [spec.md](../spec.md) · Steps: [quickstart.md](../quickstart.md)

## Automated checks (2026-12-03, development PC, Next.js build)

- [x] `pnpm test`: 16 files, 130 tests passed. Covers money, stock rules (earliest-expiring batch first), the stock balance check, voids, overrides, roles, receiving, counts, alerts, staff activity, backup/restore, exports and 5,000-item search speed.
- [x] `pnpm typecheck`, `pnpm lint`: no issues. `pnpm build`: succeeds.

## Browser run-through (2026-12-03, `next start`, throwaway data folder)

- [x] First-run setup creates the owner and store name; wrong input keeps the typed values; the backup banner shows until a folder is set.
- [x] Add item: a zero price is refused with a clear message; Biogesic and an Rx item (Amoxil) saved; toast shown.
- [x] Receive: one line picked from the list, one by barcode; a past expiry date gives a warning and "Save anyway"; delivery saved with the staff name. Correcting a line needs a reason; the original stays in the history.
- [x] Sell: barcode + Enter adds the item; search by name; the Rx tick is required; short cash is refused; overselling asks for the owner's PIN; a wrong PIN is refused and cleared; with the right PIN the sale saves with the correct change. Stock came from the unexpired batch (earliest expiry first; the expired batch was skipped).
- [x] Slip shows "This is not an official receipt." and opens the print dialog. Void needs a reason and puts the stock back.
- [x] Count: a difference without a reason is refused; with a reason it is saved with the name and time. Write-off of the expired batch, with confirmation.
- [x] Backup: "Back up now" with no folder fails with a clear message and is logged; a missing folder is refused; saving a real folder backs up at once and clears the banner. Restore signs everyone out and shows the restored copy.
- [x] Sales summary and the three CSV downloads (with the BOM for Excel); an unknown export gives 404.
- [x] Staff: added a cashier; a short PIN is refused. The cashier sees no owner links, gets "Only the owner can open this page." (403) on every owner page and export, and sees no Edit, Stop selling or Void buttons.
- [x] Owner phone pages at 375 px: Staff activity, Stock and Alerts, no sideways scrolling; every stock change shows who did it. No staff page scrolls sideways at 375 px (wide tables scroll inside their card).
- [x] Offline copy: the service worker saves the owner pages; with the server stopped, Staff activity still opens from the phone's copy.
- [x] No browser console errors apart from the 403/404 test requests.

## Still to do on the counter PC before go-live (T064)

- [ ] quickstart.md steps 1–13 with the real staff accounts.
- [ ] `scripts/install-startup.ps1`: the task starts the app with no window at logon, and restarts it if it stops.
- [ ] Backup to the real USB drive, then restore from it (step 11), and the unplugged-drive warning (step 12).
- [ ] Print a slip on the store's printer (58 or 80 mm).
- [ ] Unplug the internet and make a sale (step 10).
- [ ] Owner's phone through Tailscale (`tailscale serve --bg 8000`), including a form and the saved copy when the PC is off.
- [ ] Owner reviews the wording in [wording-review.md](wording-review.md).
