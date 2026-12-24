# BIBYT D1 financial cutover — implementation notes

This branch starts a staged migration from Firestore financial records to Cloudflare D1.

## Current safety boundary

- This migration creates tables only. It imports no customer records.
- It does not alter existing customer or admin financial route handlers; it adds only a separate, permission-gated, read-only export endpoint.
- Firestore remains the live financial source of truth until the complete D1 adapter, importer, reconciliation, and cutover have been reviewed and tested.
- Do not deploy this migration to production by itself.

## Read-only Firestore export endpoint

The Worker branch now includes `GET /admin/financial-migration/export`. It is read-only and exports one Firestore collection page per request. It requires a valid Firebase administrator plus either the explicit `financial.migration.export` permission or `super_admin` access on that administrator's Firestore record.

Allowed collections are `wallets`, `walletLedger`, `walletRequests`, `depositTxIndex`, `walletTransfers`, `walletConversions`, `orders`, `tradeFills`, `activeTrades`, and `tradeLedger`. Page size is limited to 1–100. The response includes document IDs, create/update timestamps, decoded fields for inspection, the original Firestore REST document (to preserve exact encoded numeric values), and the next-page token.

Example request:

```text
GET /admin/financial-migration/export?collection=wallets&pageSize=50
Authorization: Bearer <Firebase ID token>
```

Repeat the request with the returned `nextPageToken` until it is null, then move to the next collection. Keep the token private and do not place exports in a public repository. The endpoint does not write to Firestore or D1 and does not change the financial source of truth. This export endpoint is a transport foundation, not yet the D1 importer or reconciliation engine.

## Data model

The schema covers wallets and reservations, wallet ledger, deposit/withdrawal requests, deposit transaction lookup and duplicate detection, transfers, conversions, customer orders, fills, timed trades, trade ledger, idempotency, and financial audit.

Amounts intended for exact arithmetic are stored as integer minor units in wallets and wallet ledger. Human-readable amounts and original Firestore documents are retained as text/JSON on migration-facing records so source precision and legacy fields can be audited without silently rounding them.

## Required next phases

1. Complete and validate the paginated read-only export, then build a bounded D1 importer that preserves document IDs, update times, and complete source documents.
2. Normalize amounts with the existing asset-decimal rules. Reject ambiguous/legacy wallet shapes and values outside SQLite's signed 64-bit integer range.
3. Import in bounded, idempotent batches. Preserve duplicate wallet and deposit-index documents so reconciliation can report legacy conflicts; never silently discard or overwrite a conflicting D1 record.
4. Reconcile per-wallet balance and reserved amounts against the canonical Firestore wallet documents and ledger history; reconcile requests, transfers, conversions, orders, fills, and timed trades by ID and status.
5. Implement D1 transactional route handlers using `env.BIBYT_DB.batch([...])`. D1 batch executes statements in one transaction; do not issue manual BEGIN/COMMIT statements from a Worker.
6. Run parity tests and a controlled read-only shadow phase before enabling D1 writes or reads for customers.
7. Cut over only after reconciliation passes and a rollback plan is approved.

## Operational note

D1's `batch()` provides an atomic transaction for a group of prepared statements. Every financial mutation must include its wallet update, ledger row, idempotency record, and related entity changes in the same batch. Conditional updates must verify affected-row counts because a zero-row UPDATE does not itself fail the batch.
