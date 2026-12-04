-- Run as the schema owner / PostgreSQL administrator. Browser clients never receive DB credentials.
-- App users authenticate with PIN sessions; owner/staff rules are enforced by requireUser/requireOwner.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='titopos_runtime') THEN
    CREATE ROLE titopos_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO titopos_runtime;
GRANT SELECT ON users,products,categories,batches,stock_receipt,sales,sale_lines,stock_movement,backup_log,setting TO titopos_runtime;
GRANT INSERT, UPDATE ON users,products,categories,stock_receipt,setting TO titopos_runtime;
GRANT INSERT ON sales,sale_lines,stock_movement,backup_log TO titopos_runtime;
GRANT UPDATE(voided_at,voided_by,void_reason) ON sales TO titopos_runtime;
GRANT INSERT(item_id,lot_no,expiry_date,receipt_id,unit_cost_centavos) ON batches TO titopos_runtime;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO titopos_runtime;
-- The stock cache may only be changed by its ledger trigger, never directly by the app login.
ALTER FUNCTION enforce_stock() SECURITY DEFINER SET search_path=public,pg_temp;
REVOKE ALL ON FUNCTION enforce_stock() FROM PUBLIC;
-- No table DELETE/TRUNCATE or schema modification grants. Ledger triggers protect admin mistakes too.
