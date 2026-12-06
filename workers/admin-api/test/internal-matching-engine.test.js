import test from "node:test";
import assert from "node:assert/strict";
import {
  decimalToUnits,
  unitsToDecimal,
  quoteUnitsForFill,
  assetDecimals,
  matchLimitOrder
} from "../internal-matching-engine.js";

const order = (id, side, price, quantity, extra = {}) => ({
  id, uid: "user-" + id, market: "BTC/USDT", side,
  limitPrice: price, remainingQuantity: quantity,
  status: "open", createdAt: "2026-12-01T10:00:00.000Z", ...extra
});

test("decimal conversion preserves exact integer units", () => {
  assert.equal(decimalToUnits("12.340000", 6), 12340000n);
  assert.equal(unitsToDecimal(12340000n, 6), "12.34");
  assert.throws(() => decimalToUnits("1.0000001", 6), /precision/);
  assert.throws(() => decimalToUnits("1e3", 6), /exponent/);
});

test("quote settlement amount uses exact integer arithmetic and half-up rounding", () => {
  assert.equal(quoteUnitsForFill(6500000000n, 125000000n), 8125000000n);
  assert.equal(quoteUnitsForFill(1n, 50000000n), 1n);
});

test("incoming buy matches best-priced asks first at maker prices", () => {
  const result = matchLimitOrder(order("taker", "buy", "105", "2", { uid: "buyer" }), [
    order("ask-2", "sell", "102", "1", { uid: "seller-2" }),
    order("ask-1", "sell", "100", "1", { uid: "seller-1" }),
    order("ask-high", "sell", "106", "5", { uid: "seller-3" })
  ]);
  assert.equal(result.status, "filled");
  assert.equal(result.remainingQuantity, "0");
  assert.deepEqual(result.fills.map(fill => fill.price), ["100", "102"]);
  assert.deepEqual(result.fills.map(fill => fill.quantity), ["1", "1"]);
});

test("equal-price orders use time priority, then sequence and ID", () => {
  const result = matchLimitOrder(order("taker", "buy", "100", "1", { uid: "buyer" }), [
    order("later", "sell", "100", "1", { uid: "late", createdAt: "2026-12-01T10:02:00.000Z" }),
    order("seq-2", "sell", "100", "1", { uid: "second", sequence: 2 }),
    order("seq-1", "sell", "100", "1", { uid: "first", sequence: 1 })
  ]);
  assert.equal(result.fills[0].makerOrderId, "seq-1");
});

test("partial fills leave both incoming and resting remainders accurate", () => {
  const result = matchLimitOrder(order("taker", "buy", "100", "3", { uid: "buyer" }), [
    order("ask", "sell", "99", "1.25", { uid: "seller" })
  ]);
  assert.equal(result.status, "partially_filled");
  assert.equal(result.remainingQuantity, "1.75");
  assert.deepEqual(result.restingUpdates, [{ id: "ask", remainingQuantity: "0", status: "filled" }]);
});

test("incoming sell matches highest bids first", () => {
  const result = matchLimitOrder(order("taker", "sell", "90", "2", { uid: "seller" }), [
    order("bid-low", "buy", "91", "1", { uid: "low" }),
    order("bid-high", "buy", "95", "1", { uid: "high" })
  ]);
  assert.deepEqual(result.fills.map(fill => fill.price), ["95", "91"]);
  assert.deepEqual(result.fills.map(fill => fill.buyerUid), ["high", "low"]);
});

test("non-crossing orders remain open and self-trading is excluded", () => {
  const result = matchLimitOrder(order("taker", "buy", "99", "1", { uid: "same" }), [
    order("self", "sell", "90", "1", { uid: "same" }),
    order("above", "sell", "100", "1", { uid: "other" })
  ]);
  assert.equal(result.status, "open");
  assert.equal(result.fills.length, 0);
  assert.equal(result.remainingQuantity, "1");
});

test("unrelated markets and inactive orders are not eligible", () => {
  const result = matchLimitOrder(order("taker", "buy", "100", "1", { uid: "buyer" }), [
    order("other-market", "sell", "90", "1", { uid: "seller", market: "ETH/USDT" }),
    order("cancelled", "sell", "90", "1", { uid: "seller-2", status: "cancelled" })
  ]);
  assert.equal(result.fills.length, 0);
});

test("duplicate order IDs and malformed orders are rejected", () => {
  assert.throws(() => matchLimitOrder(order("taker", "buy", "100", "1"), [
    order("taker", "sell", "99", "1", { uid: "seller" })
  ]), /Duplicate/);
  assert.throws(() => matchLimitOrder(order("bad", "buy", "0", "1"), []), /positive/);
});

test("SOL customer orders preserve all nine native-asset decimals", () => {
  assert.equal(assetDecimals("SOL"), 9);
  const result = matchLimitOrder({
    ...order("sol-taker", "buy", "100", "0.123456789", { uid: "sol-buyer", market: "SOL/USDT" })
  }, [{
    ...order("sol-maker", "sell", "100", "0.123456789", { uid: "sol-seller", market: "SOL/USDT" })
  }]);
  assert.equal(result.status, "filled");
  assert.equal(result.fills[0].quantity, "0.123456789");
  assert.equal(result.fills[0].quoteAmount, "12.345679");
});
