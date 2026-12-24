import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeFirestoreFields,
  decimalToSignedUnits,
  isSqliteInt64,
  isJavaScriptSafeInteger,
  selectLatestSourceDocuments,
  normalizeFinancialDocument,
  buildCanonicalInsertStatement,
  normalizeWalletDocument,
  analyzeWalletDocuments,
  analyzeCanonicalWalletLedger
} from "../financial-migration-normalizer.js";

test("Firestore integer values remain exact strings beyond Number safe integer", () => {
  const decoded = decodeFirestoreFields({
    balance: { integerValue: "9007199254740993" },
    nested: { mapValue: { fields: { amount: { stringValue: "0.125" } } } }
  });
  assert.equal(decoded.balance, "9007199254740993");
  assert.equal(decoded.nested.amount, "0.125");
});

test("decimal conversion preserves exact asset units and rejects excess precision", () => {
  assert.equal(decimalToSignedUnits("12.345678", 6), 12345678n);
  assert.equal(decimalToSignedUnits("-0.000001", 6), -1n);
  assert.throws(() => decimalToSignedUnits("1.0000001", 6), /precision/);
  assert.equal(decimalToSignedUnits("1e-6", 6), 1n);
  assert.equal(decimalToSignedUnits("1.25e-4", 8), 12500n);
});

test("SQLite signed 64-bit bounds are enforced without Number conversion", () => {
  assert.equal(isSqliteInt64("9223372036854775807"), true);
  assert.equal(isSqliteInt64("9223372036854775808"), false);
  assert.equal(isSqliteInt64("-9223372036854775808"), true);
  assert.equal(isSqliteInt64("-9223372036854775809"), false);
});

test("wallet normalization accepts canonical fields and preserves source timestamps", () => {
  const wallet = normalizeWalletDocument({
    id: "user1_USDT",
    updateTime: "2026-12-20T10:00:00Z",
    sourceDocument: {
      name: "projects/bibyt-exchange/databases/(default)/documents/wallets/user1_USDT",
      updateTime: "2026-12-20T10:00:00Z",
      fields: {
        uid: { stringValue: "user1" },
        asset: { stringValue: "USDT" },
        balance: { doubleValue: 125.75 },
        reserved: { doubleValue: 5.25 }
      }
    }
  });
  assert.equal(wallet.valid, true);
  assert.equal(wallet.balanceUnits, "125750000");
  assert.equal(wallet.reservedUnits, "5250000");
  assert.equal(wallet.decimals, 6);
  assert.equal(wallet.sourceUpdateTime, "2026-12-20T10:00:00Z");
});

test("wallet normalization flags legacy shapes and invalid reservation state", () => {
  const legacy = normalizeWalletDocument({
    id: "legacy",
    data: { uid: "u1", asset: "BTC", balance: "1", reserved: "0", available: "1" }
  });
  assert.equal(legacy.valid, false);
  assert.ok(legacy.errors.includes("legacy_wallet_fields_require_manual_reconciliation"));
  const overReserved = normalizeWalletDocument({
    id: "bad",
    data: { uid: "u2", asset: "USDT", balance: "5", reserved: "6" }
  });
  assert.equal(overReserved.valid, false);
  assert.ok(overReserved.errors.includes("reserved_exceeds_balance"));
});

test("wallet analysis marks duplicate uid/asset records without dropping either source", () => {
  const rows = ["wallet-a", "wallet-b"].map(id => ({
    id, data: { uid: "same-user", asset: "USDT", balance: "10", reserved: "0" }
  }));
  const report = analyzeWalletDocuments(rows);
  assert.equal(report.total, 2);
  assert.equal(report.valid, 0);
  assert.equal(report.invalid, 2);
  assert.equal(report.duplicateGroups, 1);
  assert.ok(report.rows.every(row => row.errors.includes("duplicate_wallet_uid_asset")));
});

test("wallet minor units must also remain safe in JavaScript runtime arithmetic", () => {
  assert.equal(isJavaScriptSafeInteger("9007199254740991"), true);
  assert.equal(isJavaScriptSafeInteger("9007199254740992"), false);
  const wallet = normalizeWalletDocument({
    id: "large",
    data: { uid: "u", asset: "USDT", balance: "9007199254.740992", reserved: "0" }
  });
  assert.equal(wallet.valid, false);
  assert.ok(wallet.errors.includes("balance_exceeds_javascript_safe_integer"));
});

test("latest snapshot selection keeps one version and rejects same-time conflicting versions", () => {
  const result = selectLatestSourceDocuments([
    { source_document_id: "w1", source_update_time: "2026-01-01T00:00:00Z", source_hash: "old", imported_at: "2026-01-01T00:01:00Z" },
    { source_document_id: "w1", source_update_time: "2026-02-01T00:00:00Z", source_hash: "new", imported_at: "2026-02-01T00:01:00Z" },
    { source_document_id: "w2", source_update_time: "2026-02-01T00:00:00Z", source_hash: "a", imported_at: "2026-02-01T00:01:00Z" },
    { source_document_id: "w2", source_update_time: "2026-02-01T00:00:00Z", source_hash: "b", imported_at: "2026-02-01T00:02:00Z" }
  ]);
  assert.equal(result.sourceDocuments, 2);
  assert.equal(result.selected.length, 1);
  assert.equal(result.selected[0].source_hash, "new");
  assert.deepEqual(result.conflicts, [{ id: "w2", updateTime: "2026-02-01T00:00:00Z", hashes: 2 }]);
});

test("financial collection normalization maps wallet requests and deposit index records", () => {
  const request = normalizeFinancialDocument("walletRequests", {
    id: "dep_1",
    data: { uid: "u1", type: "deposit", asset: "USDT", amount: "25.50", status: "pending", network: "TRC20", txid: "tx123", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(request.valid, true);
  assert.equal(request.table, "wallet_requests");
  assert.equal(request.row.request_type, "deposit");
  assert.equal(request.row.amount_text, "25.50");
  const index = normalizeFinancialDocument("depositTxIndex", {
    id: "hash1",
    data: { uid: "u1", requestId: "dep_1", network: "TRC20", txid: "tx123", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(index.valid, true);
  assert.equal(index.table, "deposit_tx_index");
  assert.ok(index.row.source_document_json);
  assert.equal(Object.hasOwn(index.row, "legacy_document_json"), false);
});

test("financial collection normalization maps customer orders, fills, timed trades and trade ledger", () => {
  const order = normalizeFinancialDocument("orders", {
    id: "ord_1",
    data: { uid: "u1", market: "BTC/USDT", side: "buy", status: "open", baseAsset: "BTC", quoteAsset: "USDT", limitPrice: "65000.25", originalQuantity: "0.001", filledQuantity: "0", remainingQuantity: "0.001", reservedAsset: "USDT", reservedAmount: "65.00025", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(order.valid, true);
  assert.equal(order.table, "orders");
  assert.equal(order.row.order_type, "limit");
  const fill = normalizeFinancialDocument("tradeFills", {
    id: "fill_1",
    data: { makerOrderId: "m1", takerOrderId: "t1", buyerUid: "buyer", sellerUid: "seller", market: "BTC/USDT", price: "65000", quantity: "0.001", quoteAmount: "65", status: "settled", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(fill.valid, true);
  assert.equal(fill.table, "trade_fills");
  const trade = normalizeFinancialDocument("activeTrades", {
    id: "qt_1",
    data: { uid: "u1", asset: "BTC", side: "buy", status: "active", amount: 10, entryPrice: 65000, expiresAt: "2026-12-01T00:01:00Z", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(trade.valid, true);
  assert.equal(trade.table, "quick_trades");
  const ledger = normalizeFinancialDocument("tradeLedger", {
    id: "fill_1",
    data: { type: "customer_trade_settlement", fillId: "fill_1", buyerUid: "buyer", sellerUid: "seller", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(ledger.valid, true);
  assert.equal(ledger.table, "trade_ledger");
  assert.equal(ledger.row.uid, null);
});

test("wallet ledger normalization preserves signed deltas and permits legacy missing wallet IDs", () => {
  const result = normalizeFinancialDocument("walletLedger", {
    id: "quick_1",
    data: {
      uid: "u1", type: "quick_trade_loss", asset: "USDT",
      amount: 2.5, signedAmount: -2.5, balanceAfter: 97.5,
      reservedReleased: 10, reservedAfter: 0, status: "completed",
      createdAt: "2026-12-01T00:00:00Z"
    }
  });
  assert.equal(result.valid, true);
  assert.equal(result.table, "wallet_ledger");
  assert.equal(result.row.delta_units, "-2500000");
  assert.equal(result.row.amount_units, "2500000");
  assert.equal(result.row.reserved_delta_units, "-10000000");
  assert.equal(result.row.wallet_id, null);
});

test("transfer and conversion normalization preserves exact amount text and canonical references", () => {
  const transfer = normalizeFinancialDocument("walletTransfers", {
    id: "tr_1",
    data: { senderUid: "u1", recipientUid: "u2", asset: "SOL", amount: "0.125000001", status: "completed", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(transfer.valid, true);
  assert.equal(transfer.table, "wallet_transfers");
  assert.equal(transfer.row.amount_text, "0.125000001");
  const conversion = normalizeFinancialDocument("walletConversions", {
    id: "cv_1",
    data: { uid: "u1", fromAsset: "BTC", toAsset: "USDT", fromAmount: "0.001", toAmount: "65.00", rate: "65000", status: "completed", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(conversion.valid, true);
  assert.equal(conversion.table, "wallet_conversions");
  assert.equal(conversion.row.from_amount_text, "0.001");
  assert.equal(conversion.row.rate_text, "65000");
});

test("valid wallet snapshots map to the canonical D1 wallet columns", () => {
  const result = normalizeFinancialDocument("wallets", {
    id: "u1_USDT",
    sourceDocument: {
      name: "projects/bibyt-exchange/databases/(default)/documents/wallets/u1_USDT",
      createTime: "2026-01-01T00:00:00Z",
      updateTime: "2026-02-01T00:00:00Z",
      fields: {
        uid: { stringValue: "u1" },
        asset: { stringValue: "USDT" },
        balance: { doubleValue: 100.25 },
        reserved: { doubleValue: 5 },
        updatedAt: { timestampValue: "2026-02-01T00:00:00Z" }
      }
    }
  });
  assert.equal(result.valid, true);
  assert.equal(result.table, "wallets");
  assert.equal(result.row.balance_units, "100250000");
  assert.equal(result.row.reserved_units, "5000000");
  assert.equal(result.row.updated_at, "2026-02-01T00:00:00Z");
  assert.ok(result.row.legacy_document_json);
});

test("canonical insert builder only accepts validated rows and uses parameter placeholders", () => {
  const normalized = normalizeFinancialDocument("wallets", {
    id: "u1_USDT",
    data: { uid: "u1", asset: "USDT", balance: "10.5", reserved: "1", updatedAt: "2026-12-01T00:00:00Z" }
  });
  const statement = buildCanonicalInsertStatement(normalized);
  assert.equal(statement.table, "wallets");
  assert.equal(statement.id, "u1_USDT");
  assert.match(statement.sql, /^INSERT INTO wallets /);
  assert.match(statement.sql, /ON CONFLICT\(id\) DO NOTHING$/);
  assert.equal(statement.values.length, Object.keys(normalized.row).length);
  assert.ok(statement.values.includes("10500000"));
  assert.throws(() => buildCanonicalInsertStatement({ ...normalized, valid: false }), /Only valid normalized/);
});

test("wallet ledger normalization retains reserve and release movements separately from balance delta", () => {
  const reserve = normalizeFinancialDocument("walletLedger", {
    id: "trade_1_reserve",
    data: { uid: "u1", type: "quick_trade_reservation", asset: "USDT", amount: 25, signedAmount: 0, balanceAfter: 100, reservedAfter: 25, status: "reserved", tradeId: "trade_1", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(reserve.valid, true);
  assert.equal(reserve.row.delta_units, "0");
  assert.equal(reserve.row.reserved_delta_units, "25000000");
  const release = normalizeFinancialDocument("walletLedger", {
    id: "trade_1_settle",
    data: { uid: "u1", type: "quick_trade_win", asset: "USDT", amount: 2, signedAmount: 2, balanceAfter: 102, reservedAfter: 0, reservedReleased: 25, status: "completed", tradeId: "trade_1", createdAt: "2026-12-01T00:01:00Z" }
  });
  assert.equal(release.valid, true);
  assert.equal(release.row.delta_units, "2000000");
  assert.equal(release.row.reserved_delta_units, "-25000000");
  const cancel = normalizeFinancialDocument("walletLedger", {
    id: "order_1_cancel",
    data: { uid: "u1", type: "trade_order_cancel_release", asset: "USDT", amount: 12.5, balanceAfter: 102, reservedAfter: 0, status: "released", orderId: "order_1", createdAt: "2026-12-01T00:02:00Z" }
  });
  assert.equal(cancel.valid, true);
  assert.equal(cancel.row.delta_units, "0");
  assert.equal(cancel.row.reserved_delta_units, "-12500000");
});

test("wallet ledger rejects unknown records with no explicit balance movement", () => {
  const result = normalizeFinancialDocument("walletLedger", {
    id: "legacy_ledger",
    data: { uid: "u1", type: "unknown_legacy_entry", asset: "USDT", amount: 5, status: "settled", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("missing_balance_delta"));
});

test("financial admin audit events map to immutable D1 financial audit rows", () => {
  const result = normalizeFinancialDocument("adminAuditLogs", {
    id: "audit_1",
    data: {
      actorUid: "admin1",
      action: "wallet.manual_credit",
      targetId: "customer1",
      details: { uid: "customer1", asset: "USDT", amount: "15", adjustmentId: "adj1" },
      createdAt: "2026-12-01T00:00:00Z"
    }
  });
  assert.equal(result.valid, true);
  assert.equal(result.table, "financial_audit");
  assert.equal(result.row.actor_uid, "admin1");
  assert.equal(result.row.target_uid, "customer1");
  assert.equal(result.row.entity_type, "wallet");
  assert.equal(result.row.entity_id, "customer1");
  assert.deepEqual(JSON.parse(result.row.metadata_json), {
    uid: "customer1", asset: "USDT", amount: "15", adjustmentId: "adj1"
  });
  assert.ok(result.row.legacy_document_json);
});

test("non-financial admin audit events are intentionally skipped, not misclassified", () => {
  const result = normalizeFinancialDocument("adminAuditLogs", {
    id: "audit_support",
    data: { actorUid: "admin1", action: "support.ticket_replied", targetId: "ticket1", createdAt: "2026-12-01T00:00:00Z" }
  });
  assert.equal(result.valid, true);
  assert.equal(result.skipped, true);
  assert.equal(result.table, null);
  assert.equal(result.skipReason, "non_financial_audit_record");
});

test("canonical wallet reconciliation reports duplicate wallets and latest ledger mismatches", () => {
  const report = analyzeCanonicalWalletLedger([
    { id: "w1", uid: "u1", asset: "USDT", balance_units: "100000000", reserved_units: "5000000" },
    { id: "w2", uid: "u1", asset: "USDT", balance_units: "100000000", reserved_units: "5000000" },
    { id: "w3", uid: "u2", asset: "BTC", balance_units: "50000000", reserved_units: "0" }
  ], [
    { id: "l1", uid: "u1", wallet_id: "w1", asset: "USDT", balance_after_units: "99000000", reserved_after_units: "5000000", created_at: "2026-12-01T00:00:00Z" },
    { id: "l2", uid: "u1", wallet_id: "w2", asset: "USDT", balance_after_units: "100000000", reserved_after_units: "4000000", created_at: "2026-12-01T00:01:00Z" },
    { id: "l3", uid: "u2", wallet_id: "w3", asset: "BTC", balance_after_units: "50000000", reserved_after_units: "0", created_at: "2026-12-01T00:00:00Z" }
  ]);
  assert.equal(report.wallets, 3);
  assert.equal(report.ledgerEntries, 3);
  assert.equal(report.duplicateWalletGroups, 1);
  assert.equal(report.latestLedgerMismatches, 2);
  assert.equal(report.mismatches[0].walletId, "w1");
  assert.ok(report.mismatches[0].differences.balance);
  assert.ok(report.mismatches[1].differences.reserved);
});

test("canonical wallet reconciliation flags ambiguous uid/asset ledger links", () => {
  const report = analyzeCanonicalWalletLedger([
    { id: "w1", uid: "u1", asset: "USDT", balance_units: "100", reserved_units: "0" },
    { id: "w2", uid: "u1", asset: "USDT", balance_units: "100", reserved_units: "0" }
  ], [
    { id: "l1", uid: "u1", asset: "USDT", wallet_id: null, balance_after_units: "100", reserved_after_units: "0", created_at: "2026-12-01T00:00:00Z" }
  ]);
  assert.equal(report.ambiguousLedgerLinks.length, 2);
  assert.equal(report.latestLedgerMismatches, 0);
});
