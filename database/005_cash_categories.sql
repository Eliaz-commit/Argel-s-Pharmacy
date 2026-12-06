-- Income / expense categories for the analytics. Existing entries become "Other"; nothing else changes.
ALTER TABLE cash_entries ADD COLUMN category text NOT NULL DEFAULT 'Other' CHECK(length(category) BETWEEN 1 AND 60);
