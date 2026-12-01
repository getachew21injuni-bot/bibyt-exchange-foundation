# BIBYT internal matching engine foundation

This module establishes deterministic, server-side limit-order matching rules for the BIBYT-owned order book.

## Current scope

- Limit orders only; no market orders.
- BASE/USDT pairs, using integer quote/base units (6 and 8 decimal places).
- Price priority first, then time/sequence/ID priority.
- Maker-price execution.
- Partial fills are represented explicitly.
- Self-trading is excluded.
- No external brokerage or Binance order routing.

## Settlement boundary

`matchLimitOrder` is a pure matching calculation. It does not update customer balances, reserve funds, write Firestore documents, or claim that an order has executed. The Worker integration must atomically persist all affected order documents, buyer/seller wallet changes, fill records, wallet ledger entries, trade ledger entries, and audit/activity/notification records using Firestore update-time preconditions. A failed conditional commit must not be reported as a fill.

Before customer orders are enabled, the next integration stage must add:

1. Authenticated customer order create/list/cancel endpoints.
2. Server-side validation against Admin Trade Controls and an allowlist of assets.
3. Atomic reservation of quote funds for buys and base assets for sells.
4. Price-time matching with bounded fill batches and retry-safe order/fill IDs.
5. Atomic settlement and balanced double-entry ledger records.
6. Admin order book, open orders, fills, cancellations, and trade-ledger views.
7. Tests for concurrent submissions, duplicate retries, insufficient funds, partial fills, cancellation races, and Firestore precondition conflicts.

The existing customer countdown/plan-return flow is not reused as an exchange order. No customer funds or existing Firestore records are changed by this foundation.
