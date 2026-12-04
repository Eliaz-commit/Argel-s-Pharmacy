-- The migration ledger is included in full backups, but the app cannot modify it.
GRANT SELECT ON schema_migrations TO titopos_runtime;
