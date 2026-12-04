-- Pharmacy POS schema. See specs/001-pharmacy-pos/data-model.md.
-- Money is integer centavos. Timestamps are UTC ISO-8601 text.

CREATE TABLE user (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) > 0),
  role TEXT NOT NULL CHECK (role IN ('owner', 'cashier')),
  pin_hash BLOB NOT NULL,
  pin_salt BLOB NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE item (
  id INTEGER PRIMARY KEY,
  brand_name TEXT NOT NULL CHECK (length(trim(brand_name)) > 0),
  generic_name TEXT NOT NULL DEFAULT '',
  strength_form TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '',
  barcode TEXT,
  price_centavos INTEGER NOT NULL CHECK (price_centavos > 0),
  reorder_level INTEGER CHECK (reorder_level IS NULL OR reorder_level >= 0),
  rx_required INTEGER NOT NULL DEFAULT 0 CHECK (rx_required IN (0, 1)),
  has_expiry INTEGER NOT NULL DEFAULT 1 CHECK (has_expiry IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES user(id)
);
CREATE UNIQUE INDEX item_barcode ON item(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX item_brand ON item(brand_name);
CREATE INDEX item_generic ON item(generic_name);

CREATE TABLE stock_receipt (
  id INTEGER PRIMARY KEY,
  received_at TEXT NOT NULL,
  received_by INTEGER NOT NULL REFERENCES user(id),
  supplier TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE batch (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES item(id),
  lot_no TEXT NOT NULL COLLATE NOCASE CHECK (length(trim(lot_no)) > 0),
  expiry_date TEXT,
  receipt_id INTEGER NOT NULL REFERENCES stock_receipt(id),
  unit_cost_centavos INTEGER CHECK (unit_cost_centavos IS NULL OR unit_cost_centavos >= 0),
  UNIQUE (item_id, lot_no)
);

CREATE TABLE sale (
  id INTEGER PRIMARY KEY,
  sold_at TEXT NOT NULL,
  cashier_id INTEGER NOT NULL REFERENCES user(id),
  total_centavos INTEGER NOT NULL CHECK (total_centavos > 0),
  cash_received_centavos INTEGER NOT NULL CHECK (cash_received_centavos >= total_centavos),
  change_centavos INTEGER NOT NULL CHECK (change_centavos = cash_received_centavos - total_centavos),
  rx_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (rx_confirmed IN (0, 1)),
  voided_at TEXT,
  voided_by INTEGER REFERENCES user(id),
  void_reason TEXT,
  CHECK ((voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)
      OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND length(trim(void_reason)) > 0))
);
CREATE INDEX sale_sold_at ON sale(sold_at);
CREATE INDEX sale_cashier ON sale(cashier_id);

CREATE TABLE sale_line (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sale(id),
  item_id INTEGER NOT NULL REFERENCES item(id),
  qty INTEGER NOT NULL CHECK (qty > 0),
  unit_price_centavos INTEGER NOT NULL CHECK (unit_price_centavos > 0),
  line_total_centavos INTEGER NOT NULL CHECK (line_total_centavos = qty * unit_price_centavos)
);
CREATE INDEX sale_line_sale ON sale_line(sale_id);

CREATE TABLE stock_movement (
  id INTEGER PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES batch(id),
  type TEXT NOT NULL CHECK (type IN ('receive', 'sale', 'void', 'count', 'adjust', 'write_off', 'correction')),
  qty INTEGER NOT NULL,
  at TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES user(id),
  reason TEXT NOT NULL DEFAULT '',
  receipt_id INTEGER REFERENCES stock_receipt(id),
  sale_line_id INTEGER REFERENCES sale_line(id),
  corrects_id INTEGER REFERENCES stock_movement(id),
  override_by INTEGER REFERENCES user(id),
  counted_qty INTEGER,
  CHECK ((type = 'receive' AND qty > 0) OR (type = 'sale' AND qty < 0) OR (type = 'void' AND qty > 0)
      OR (type = 'write_off' AND qty < 0) OR (type IN ('adjust', 'correction') AND qty <> 0) OR type = 'count'),
  CHECK (type NOT IN ('count', 'adjust', 'write_off', 'correction', 'void')
      OR length(trim(reason)) > 0 OR (type = 'count' AND qty = 0)),
  CHECK (override_by IS NULL OR length(trim(reason)) > 0)
);
CREATE INDEX movement_batch ON stock_movement(batch_id);
CREATE INDEX movement_user_at ON stock_movement(user_id, at);
CREATE INDEX movement_at ON stock_movement(at);
CREATE INDEX movement_sale_line ON stock_movement(sale_line_id);

-- Append-only records (constitution IV): corrections are new rows, never edits or deletes.
CREATE TRIGGER sale_no_delete BEFORE DELETE ON sale
BEGIN SELECT RAISE(ABORT, 'Sales cannot be deleted. Void the sale instead.'); END;
CREATE TRIGGER sale_line_no_delete BEFORE DELETE ON sale_line
BEGIN SELECT RAISE(ABORT, 'Sale lines cannot be deleted.'); END;
CREATE TRIGGER sale_line_no_update BEFORE UPDATE ON sale_line
BEGIN SELECT RAISE(ABORT, 'Sale lines cannot be changed.'); END;
CREATE TRIGGER movement_no_delete BEFORE DELETE ON stock_movement
BEGIN SELECT RAISE(ABORT, 'Stock movements cannot be deleted.'); END;
CREATE TRIGGER movement_no_update BEFORE UPDATE ON stock_movement
BEGIN SELECT RAISE(ABORT, 'Stock movements cannot be changed.'); END;
CREATE TRIGGER sale_void_only BEFORE UPDATE ON sale
WHEN OLD.voided_at IS NOT NULL OR NEW.voided_at IS NULL
  OR NEW.id IS NOT OLD.id OR NEW.sold_at IS NOT OLD.sold_at OR NEW.cashier_id IS NOT OLD.cashier_id
  OR NEW.total_centavos IS NOT OLD.total_centavos OR NEW.cash_received_centavos IS NOT OLD.cash_received_centavos
  OR NEW.change_centavos IS NOT OLD.change_centavos OR NEW.rx_confirmed IS NOT OLD.rx_confirmed
BEGIN SELECT RAISE(ABORT, 'A sale can only be voided once, and nothing else about it can change.'); END;

CREATE TABLE backup_log (
  id INTEGER PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('scheduled', 'manual', 'pre_restore')),
  path TEXT NOT NULL DEFAULT '',
  ok INTEGER NOT NULL DEFAULT 0 CHECK (ok IN (0, 1)),
  error TEXT NOT NULL DEFAULT ''
);

CREATE TABLE setting (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT INTO setting(key, value) VALUES ('backup_keep', '30'), ('expiry_warn_days', '90'), ('store_name', 'Pharmacy');
