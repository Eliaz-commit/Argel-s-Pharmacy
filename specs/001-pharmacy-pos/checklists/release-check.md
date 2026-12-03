# Release check: Pharmacy POS

**Purpose**: Record of the release run required by the constitution (a sale, a stock receipt and a backup/restore, end to end).
**Feature**: [spec.md](../spec.md) · Steps: [quickstart.md](../quickstart.md)

## Automated tests (2026-12-03, development PC)

- [x] `python -m pytest`: 114 passed. Covers money, stock rules (earliest-expiring batch first), the stock balance check, voids, overrides, roles, receiving, counts, alerts, staff activity, backup/restore, exports and 5,000-item search speed.

## Browser run-through (2026-12-03, development PC, throwaway data folder)

- [x] First-run setup creates the owner and store name; the backup banner shows until a folder is set.
- [x] Add item (Biogesic 500 mg tablet, ₱5.00, reorder 20, barcode): listed and flagged Low at 0 stock.
- [x] Receive one delivery with two batches (one picked from the list, one by barcode): delivery page shows "Received by Tito".
- [x] Sell by scanning the barcode + Enter: item added, search cleared. Qty 35, cash ₱200: total ₱175.00, change ₱25.00.
- [x] Sale detail shows batch A: 30 and batch B: 5 (earliest expiry first). No browser console errors.
- [x] Owner Staff activity at phone size (375 px): day, total, per-person card, sale link, "Received: 2".
- [x] Offline copy: service worker registers and saves `/owner/day` on the next load.

## Still to do on the counter PC before go-live

- [ ] quickstart.md steps 1–13 with the real staff accounts.
- [ ] Backup to the real USB drive, then restore from it (step 11), and the unplugged-drive warning (step 12).
- [ ] Print a slip on the store's printer (58 or 80 mm).
- [ ] Unplug the internet and make a sale (step 10).
- [ ] Owner's phone through Tailscale (`tailscale serve --bg 8000`), including the saved copy when the PC is off.
- [ ] Owner reviews the wording in [wording-review.md](wording-review.md).
