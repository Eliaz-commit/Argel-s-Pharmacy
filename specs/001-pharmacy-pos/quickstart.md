# Quickstart: Run and Validate the Pharmacy POS

**Feature**: [spec.md](spec.md) | **Design**: [plan.md](plan.md), [data-model.md](data-model.md), [contracts/](contracts/)

## Prerequisites

- Windows 10/11 PC with Python 3.13 (`python --version`)
- Optional: USB barcode scanner, thermal receipt printer, a USB drive for backups
- Optional for remote owner access: Tailscale installed on the PC and the owner's phone, both signed in to the same account

## Set up and run

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt -r requirements-dev.txt
python run.py
```

Open http://localhost:8000.

On first run the app asks to create the **owner** account (name and PIN) and the backup folder. Data lives in `%LOCALAPPDATA%\TitoPOS\` (or `$env:TITOPOS_DATA`).

## Automated checks

```powershell
python -m pytest
```

Expected: all tests pass, including the money, FEFO, ledger, void, override, role, backup and restore tests named in [data-model.md](data-model.md) "Key rules".

## Manual end-to-end validation (constitution: run before each release)

1. **Items** (Story 2). As owner, add *Biogesic 500 mg tablet*, generic *Paracetamol*, ₱5.00, reorder level 20, has expiry. Add *Amoxil 500 mg capsule*, ₱12.00, Rx required. Search "parac", "biog" and the barcode: each finds the item.
2. **Receive** (Story 3). As cashier *Ben*, receive Biogesic lot A (30, expires in 60 days) and lot B (50, expires in 1 year). Open the item: 80 in stock, each lot shows "Received by Ben" with the time.
3. **Sell with FEFO** (Story 1). As cashier *Ana*, sell 35 Biogesic for ₱200 cash. The total is ₱175.00 and the change ₱25.00. The sale detail shows lot A: 30 and lot B: 5. The item shows 45.
4. **Rx reminder**. Add Amoxil to a sale. Completing it is refused until "I checked the prescription" is ticked.
5. **Blocks and override**. Try to sell 46 Biogesic (45 on hand): it is blocked, saying 45 are available. Enter the owner's PIN and a reason: the sale completes. Lot B goes to 0 and lot A to −1, and the movement shows the override by the owner.
6. **Void** (FR-012). As owner, void the step-3 sale with a reason. Lot A goes back to 29 and lot B to 5. The sale stays in history marked void, with who, when and why.
7. **Count** (Story 5). As Ana, count lot B as 4 with reason "damaged". A −1 adjustment is recorded, lot B shows 4, and the item shows "Last counted by Ana".
8. **Alerts** (Story 4). Lot A appears under "expiring soon". Biogesic appears under low stock if at or below 20.
9. **Owner day view** (Story 7). On a phone, open `/owner/day` for today. Ana's and Ben's actions are listed separately with times and totals. Signed in as Ana, the same page is refused.
10. **Offline**. Unplug the internet (keep the PC on). Make a sale: it completes. On the phone, the owner day view shows the last copy with its "As of" time.
11. **Backup and restore** (Story 8). Click "Back up now", make one more sale, then restore that backup. The extra sale is gone; everything before it is intact. A `pre_restore` backup exists.
12. **Backup warning**. Point the backup folder at a missing drive and click "Back up now". The red banner appears on every page, and selling still works.
13. **Export** (FR-021). Download `sales.csv`, `stock.csv` and `expiry.csv`. Each opens in Excel with ₱ amounts and the columns in [contracts/csv-exports.md](contracts/csv-exports.md).

## Remote owner access (after validation)

```powershell
tailscale serve --bg 8000
```

The owner opens the `https://<pc-name>.<tailnet>.ts.net` address on his phone, signs in, and taps "Add to Home Screen". Set Windows power options so the PC never sleeps while plugged in. Add a Task Scheduler task that runs `.venv\Scripts\pythonw.exe run.py` at logon.
