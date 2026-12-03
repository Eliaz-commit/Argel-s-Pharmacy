# Pharmacy POS

Point of sale and stock for the pharmacy. It runs on the counter PC; staff use it in a web browser, and
selling works with no internet. Design documents are in [specs/001-pharmacy-pos](specs/001-pharmacy-pos/).

## For staff: a 10-minute walkthrough

**Sign in.** Pick your name and type your PIN. Everything you do is saved with your name.

**Sell** (the first screen)
1. Scan the barcode, or type part of the name (brand or generic) and tap the item. Scan again for one more.
2. Change a quantity with **−** and **+**, or remove a line.
3. Type the cash the customer gave. The change shows in green.
4. If an item needs a prescription, tick **I checked the prescription**.
5. Press **Complete sale**. Tap **Print slip** if the customer wants one.

The system always takes stock from the batch that expires first. It will not sell expired stock or more than
it shows in stock. If that happens, ask the owner: they type their PIN and a reason on your screen.

**Receive a delivery** (Receive)
For each batch in the box, enter the item, the lot number, the expiry date and the quantity, then **Save delivery**.
If you typed a wrong quantity, correct it on the next page. The first entry stays in the history.

**Count the shelf** (Count)
Find the item, count each batch, and type what you counted. If it is different from the system, pick a reason.

**Alerts** lists what has expired (do not sell), what expires within 90 days, and what is running low.

## For the owner

- **Staff**: add staff, reset PINs, deactivate people who leave. Their history stays.
- **Items**: add items, change prices (past sales keep the old price), stop selling an item.
- **Void a sale**: open the sale (Sell screen > latest sales, or Staff activity) and press **Void sale**.
- **Staff activity**: pick any day to see what each person did: sales, voids, deliveries, counts and write-offs.
- **Sales summary**: totals, cash expected in the drawer, voids, top items, and downloads for Excel.
- **Backup**: pick a folder on a USB drive or a second disk. The system backs up every day and shows a red
  warning on every page if a backup is overdue or failed. **Restore** puts back an older copy. The current data
  is backed up first.

## Setting up the counter PC

Needs Windows 10/11 and Python 3.13 (`python --version`). In PowerShell, in this folder:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python run.py
```

Open http://localhost:8000. The first time, it asks for the store name and the owner's name and PIN.
Then go to **Backup** and choose the backup folder.

Data is kept in `%LOCALAPPDATA%\TitoPOS\` (set `TITOPOS_DATA` to use another folder).

To start it automatically when Windows starts, and keep the PC awake while plugged in:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1
```

**Other phones or tablets in the store** can use it at `http://<counter-PC-name>:8000` over the shop's Wi-Fi.
Windows asks to allow Python through the firewall the first time; allow it on **Private** networks only.

## The owner's phone, from anywhere (Tailscale)

1. Install Tailscale on the counter PC and on the owner's phone, and sign in to the same account on both.
   Check that Tailscale's plan terms fit a small business before relying on it.
2. On the counter PC, in PowerShell: `tailscale serve --bg 8000`
3. On the phone, open the `https://<pc-name>.<tailnet>.ts.net` address that command shows, sign in as the
   owner, and use **Add to Home Screen**.

The owner pages (Staff activity, Stock, Alerts) save their last copy on the phone. If the PC is off or the
store's internet is down, the phone shows that copy with the time it was saved.

## For the developer

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest
```

Full manual release check: [specs/001-pharmacy-pos/quickstart.md](specs/001-pharmacy-pos/quickstart.md).
