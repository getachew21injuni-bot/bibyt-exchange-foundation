# BIBYT order reservation and settlement accounting

This module defines exact wallet accounting deltas for customer-funded BASE/USDT limit orders. It is pure calculation code; it does not write Firestore or move funds.

## Reservation rules
- Buy: reserve limit price × remaining base quantity in USDT.
- Sell: reserve the remaining base quantity in the base asset.
- Cancellation: release only the still-open order's remaining reservation.

## Fill rules
- The buyer's USDT balance is reduced by the maker execution value; the buyer's reserved USDT is reduced by the buyer's own limit-price reservation for the filled quantity. The difference becomes available again.
- The seller's base balance and base reservation are reduced by the filled quantity.
- The buyer receives the base asset and the seller receives the USDT quote amount.
- The calculation rejects self-trades, non-crossing prices, and fills larger than either remaining order.

## Required persistence boundary
The Worker integration must read all order and wallet documents, validate canonical balance/reserved fields, then atomically write all wallet deltas, updated order quantities/statuses, unique fill records, balanced wallet/trade ledger entries, and Admin audit/activity/notifications. Every existing document write must use its Firestore update-time precondition; every new record must use a deterministic ID with create-only semantics. Any conflict must abort the entire fill and retry from fresh reads. Do not enable customer execution until this persistence layer and concurrency tests are complete.
