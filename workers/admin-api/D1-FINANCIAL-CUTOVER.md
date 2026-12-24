# BIBYT D1 financial cutover — implementation notes

This branch starts a staged migration from Firestore financial records to Cloudflare D1.

## Current safety boundary

- The schema creates the financial tables plus an immutable migration staging table. The importer can stage raw Firestore snapshots, but it does not populate canonical financial tables or import live balances.
- It does not alter existing customer or admin financial route handlers; it adds separate permission-gated export, staging-import, status, and wallet-precheck endpoints.
- Firestore remains the live financial source of truth until the complete D1 adapter, importer, reconciliation, and cutover have been reviewed and tested.
- Do not deploy this migration to production by itself.

## Read-only Firestore export endpoint

The Worker branch now includes `GET /admin/financial-migration/export`. It is read-only and exports one Firestore collection page per request. It requires a valid Firebase administrator plus either the explicit `financial.migration.export` permission or `super_admin` access on that administrator's Firestore record.

Allowed collections are `wallets`, `walletLedger`, `walletRequests`, `depositTxIndex`, `walletTransfers`, `walletConversions`, `orders`, `tradeFills`, `activeTrades`, `tradeLedger`, and financial actions from `adminAuditLogs`. Page size is limited to 1–100 (default 25). The response includes document IDs, create/update timestamps, the original Firestore REST document (to preserve exact encoded numeric values without duplicating large receipt payloads), and the next-page token.

Example request:

```text
GET /admin/financial-migration/export?collection=wallets&pageSize=50
Authorization: Bearer <Firebase ID token>
```

Repeat the request with the returned `nextPageToken` until it is null, then move to the next collection. Keep the token private and do not place exports in a public repository. The export endpoint does not write to Firestore or D1 and does not change the financial source of truth.

The branch also includes `POST /admin/financial-migration/import`. It accepts 1–25 exported records per request (request body limit 5 MB) and requires the separate `financial.migration.import` permission (or `super_admin`). It validates that each original Firestore document path matches the selected collection and ID, hashes the complete original Firestore document, and stores an immutable snapshot in `financial_migration_source`. Repeated identical snapshots are idempotently ignored; changed versions are retained rather than overwritten. If multiple different snapshots share the same Firestore update timestamp, the response reports them in `sameUpdateTimeConflicts`.

This is a staging import only. It does not populate canonical `wallets`, `wallet_ledger`, orders, or other live financial tables, and it does not switch any customer reads or writes to D1. The export/import transport and staging table still require integration tests and a controlled local D1 validation before production use.

A read-only `GET /admin/financial-migration/status` endpoint reports staged snapshot/document counts by collection, same-timestamp source conflicts, open migration issues grouped by collection and issue code, and row counts in the canonical D1 financial tables. It is diagnostic only and does not perform reconciliation or mutate records. The importer normalizes wallet/trade audit actions into `financial_audit` and intentionally skips unrelated support/account audit events.

A read-only `GET /admin/financial-migration/analyze-wallets` endpoint selects the latest unambiguous staged snapshot for each wallet document and checks exact decimal conversion, asset precision, legacy `available`/`total` fields, reservation bounds, duplicate `(uid, asset)` records, and JavaScript-safe integer ranges. It refuses to return a partial analysis when more than 5,000 wallet snapshots are staged. This is a precheck, not a canonical import or a final balance/ledger reconciliation.

The pure normalizer module now maps the staged Firestore collection shapes for wallets, wallet ledger, wallet requests, deposit transaction indexes, transfers, conversions, customer orders, trade fills, active timed trades, and trade ledger into the D1 table field names. It preserves the full original source JSON and reports missing/invalid required fields. Records that cannot be normalized safely must be written to `financial_migration_issues`; they must not be silently dropped or inserted with fabricated balances. These normalizers are covered by focused Node tests but are not yet connected to a canonical-table importer.

## Data model

The schema covers wallets and reservations, wallet ledger (including amount units separate from balance deltas), deposit/withdrawal requests, deposit transaction lookup and duplicate detection, transfers, conversions, customer orders, fills, timed trades, trade ledger, idempotency, financial audit, immutable source snapshots, and a migration issue register.

Amounts intended for exact arithmetic are stored as integer minor units in wallets and wallet ledger. Human-readable amounts and original Firestore documents are retained as text/JSON on migration-facing records so source precision and legacy fields can be audited without silently rounding them.

## Required next phases

1. Run the export/import and normalizer tests locally; preserve document IDs, update times, and complete source documents.
2. Run the wallet precheck. Normalize amounts with the existing asset-decimal rules; reject ambiguous/legacy wallet shapes and values outside both SQLite's signed 64-bit and JavaScript's safe-integer ranges.
3. Connect the tested normalizers to a bounded, idempotent canonical importer. Preserve duplicate wallet and deposit-index documents so reconciliation can report legacy conflicts; never silently discard or overwrite a conflicting D1 record.
4. Reconcile per-wallet balance and reserved amounts against the canonical Firestore wallet documents and ledger history; reconcile requests, transfers, conversions, orders, fills, and timed trades by ID and status.
5. Implement D1 transactional route handlers using `env.BIBYT_DB.batch([...])`. D1 batch executes statements in one transaction; do not issue manual BEGIN/COMMIT statements from a Worker.
6. Run parity tests and a controlled read-only shadow phase before enabling D1 writes or reads for customers.
7. Cut over only after reconciliation passes and a rollback plan is approved.

## Operational note

D1's `batch()` provides an atomic transaction for a group of prepared statements. Every financial mutation must include its wallet update, ledger row, idempotency record, and related entity changes in the same batch. Conditional updates must verify affected-row counts because a zero-row UPDATE does not itself fail the batch.
