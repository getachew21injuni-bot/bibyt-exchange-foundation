import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeFirestoreFields,
  decimalToSignedUnits,
  isSqliteInt64,
  normalizeWalletDocument,
  analyzeWalletDocuments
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
  assert.throws(() => decimalToSignedUnits("1e-6", 6), /plain decimal/);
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
