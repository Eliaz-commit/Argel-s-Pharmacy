<!--
Sync Impact Report (temporary; remove before commit)
- Version change: (template, unversioned) → 1.0.0
- Modified principles: none renamed (initial fill of 6 principles from template slots)
- Added sections: Core Principles I–VI, Technical Constraints, Development Workflow, Governance
- Removed sections: none (template slots 5 principles → 6; SECTION_2/3 named)
- Follow-up TODOs: none. Ratification date set to today (adoption date).
-->
# Tito's Pharmacy POS & Inventory Constitution

A simple, reliable point-of-sale and item inventory system for a small, family-run pharmacy.

## Core Principles

### I. Accurate Inventory and Pricing
Stock counts and prices MUST always be correct. Every sale, receipt, return, adjustment, or
write-off MUST change stock through a recorded movement; stock MUST NOT be edited without a
trace. Prices MUST be stored as exact amounts (integer centavos or a decimal type, never binary
floating point). A sale MUST record the price charged at that time, so later price changes never
alter past sales. Stock MUST NOT go negative without an explicit, recorded override.
Rationale: wrong stock or prices cost real money and, in a pharmacy, can hurt customers.

### II. Easy for Non-Technical Staff
Common tasks (ring up a sale, look up an item, receive stock, adjust stock) MUST be doable by
someone with no training beyond a short walkthrough, using plain language, large controls, and
minimal steps. Destructive or irreversible actions MUST ask for confirmation and say what will
happen. Error messages MUST say what went wrong and what to do next, with no jargon or codes.
Rationale: staff turnover and varied tech comfort mean the tool must explain itself.

### III. Offline-First and Resilient
Selling and stock changes MUST work with no internet connection. The system MUST NOT depend on
a network service for any core flow; any sync or remote feature MUST be optional and MUST fail
gracefully without blocking the till. Power loss or a crash mid-sale MUST leave data consistent
(a sale is saved completely or not at all).
Rationale: poor connectivity is the norm; the store must never stop selling because of it.

### IV. Protect Sales and Stock Records (NON-NEGOTIABLE)
No silent data loss. Writes MUST be atomic and durable. Sales and stock-movement records MUST be
append-only: corrections are made by new compensating entries, and deletes are soft (voided,
with who/when/why). The system MUST create automatic, regular backups to a location separate
from the primary data, MUST provide a simple one-step restore, and MUST warn staff visibly when
a backup is overdue or has failed. Schema changes MUST include a data migration that preserves
existing records.
Rationale: sales history and stock records are the business's books; losing them is
unrecoverable.

### V. Expiry and Batch Tracking
Stock MUST be tracked by batch (lot number) with an expiry date for items that have one.
Receiving stock MUST capture batch number, expiry date, and quantity. Sales MUST deduct from
the earliest-expiring non-expired batch first (FEFO) unless a staff member overrides. Expired
batches MUST NOT be sellable without an explicit override, and the system MUST surface items
nearing expiry (default: within 90 days) and already expired. Every sale line MUST record which
batch(es) it drew from, so recalls can be traced.
Rationale: selling expired medicine is a safety and legal risk; batch traceability enables
recalls.

### VI. Small and Maintainable
Build only what the pharmacy needs now (YAGNI). Prefer the simplest design, few dependencies,
and mature, well-supported tools; every new dependency or layer MUST be justified in the plan.
Code MUST be readable by a single developer returning after months away. Core logic involving
money, stock, batches, and expiry MUST have automated tests.
Rationale: one family-run store cannot afford a complex system to run and repair.

## Technical Constraints

- The system MUST run on the store's existing, modest hardware (an ordinary PC or tablet) with
  no always-on server or paid cloud service required.
- Data MUST be stored locally in a single, well-known, easily backed-up location, in an open
  format (e.g. SQLite) so it can be exported and is never locked in.
- Stock, sales, and expiry data MUST be exportable to CSV.
- Amounts are in the store's local currency; currency and rounding rules MUST be defined once
  and reused everywhere.
- Personal customer data MUST be limited to what is needed; none is required to complete a sale.

## Development Workflow

- Work follows Spec Kit: specify → plan → tasks → implement, with the constitution checked at
  the plan stage.
- Changes touching money, stock movements, batches, expiry, backup, or restore MUST include
  tests, and restore MUST be exercised against a real backup before release.
- Each release MUST be tried by running a sale, a stock receipt, and a backup/restore end to end.
- Staff-facing wording and flows MUST be reviewed by the user (or a representative staff member)
  before release.

## Governance

This constitution supersedes other practices. Amendments MUST be written down in this file with
a rationale, and existing data MUST be migrated if a change affects it. Versioning follows
semantic versioning: MAJOR for removing or redefining a principle, MINOR for adding a principle
or materially expanding guidance, PATCH for clarifications. Every plan and review MUST check
compliance with these principles; any deviation MUST be justified in writing in the plan.

**Version**: 1.0.0 | **Ratified**: 2026-12-03 | **Last Amended**: 2026-12-03
