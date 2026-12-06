import test from "node:test";
import assert from "node:assert/strict";
import { matchLimitOrder } from "../internal-matching-engine.js";
import { calculateFillSettlement } from "../internal-order-accounting.js";
import { planCustomerOrderReservation } from "../customer-order-reservation.js";
import { planCustomerOrderCancellation } from "../customer-order-cancellation.js";
import { planCustomerFillWalletUpdate } from "../customer-order-fill-settlement.js";

const order = (id, uid, side, limitPrice, remainingQuantity, createdAt = "2026-12-06T00:00:00.000Z") => ({
  id, uid, side, market: "BTC/USDT", limitPrice, remainingQuantity,
  originalQuantity: remainingQuantity, filledQuantity: "0", status: "open", createdAt
});

test("matching chooses the best resting price and fills at the maker price", () => {
  const incoming = order("incoming-order-000001", "buyer", "buy", "110", "2");
  const resting = [
    order("seller-order-000003", "seller3", "sell", "105", "1", "2026-12-06T00:00:03Z"),
    order("seller-order-000002", "seller2", "sell", "100", "1", "2026-12-06T00:00:02Z"),
    order("seller-order-000001", "seller1", "sell", "100", "1", "2026-12-06T00:00:01Z")
  ];
  const result = matchLimitOrder(incoming, resting);
  assert.deepEqual(result.fills.map(fill => [fill.makerOrderId, fill.price, fill.quantity]), [
    ["seller-order-000001", "100", "1"],
    ["seller-order-000002", "100", "1"]
  ]);
  assert.equal(result.status, "filled");
  assert.equal(result.remainingQuantity, "0");
});

test("matching excludes self-trading and preserves unmatched quantity", () => {
  const incoming = order("incoming-order-000002", "same-customer", "buy", "110", "2");
  const result = matchLimitOrder(incoming, [
    order("own-sell-order-000001", "same-customer", "sell", "90", "2"),
    order("other-sell-order-000001", "other-customer", "sell", "120", "1")
  ]);
  assert.equal(result.fills.length, 0);
  assert.equal(result.status, "open");
  assert.equal(result.remainingQuantity, "2");
});

test("matching reports a partial fill when resting liquidity is smaller", () => {
  const incoming = order("incoming-order-000003", "buyer", "buy", "105", "2");
  const result = matchLimitOrder(incoming, [
    order("seller-order-000004", "seller", "sell", "100", "0.5")
  ]);
  assert.equal(result.fills.length, 1);
  assert.equal(result.status, "partially_filled");
  assert.equal(result.remainingQuantity, "1.5");
});

test("settlement debits buyer USDT and seller BTC and credits both counterparties", () => {
  const buyOrder = order("buy-order-00000001", "buyer", "buy", "110", "2");
  const sellOrder = order("sell-order-0000001", "seller", "sell", "100", "2");
  const result = calculateFillSettlement({
    buyOrder, sellOrder, quantity: "1", executionPrice: "100"
  });
  assert.equal(result.quoteAmount, "100");
  assert.deepEqual(result.wallets, [
    { uid: "buyer", asset: "USDT", balanceDelta: "-100", reservedDelta: "-110" },
    { uid: "buyer", asset: "BTC", balanceDelta: "1", reservedDelta: "0" },
    { uid: "seller", asset: "BTC", balanceDelta: "-1", reservedDelta: "-1" },
    { uid: "seller", asset: "USDT", balanceDelta: "100", reservedDelta: "0" }
  ]);
});

test("buy order reservation checks available funds and reserves limit value", () => {
  const buyOrder = order("buy-order-00000002", "buyer", "buy", "100", "1.5");
  const wallet = { id: "buyer_USDT", uid: "buyer", asset: "USDT", balance: 200, reserved: 20, _updateTime: "v1" };
  const plan = planCustomerOrderReservation({ order: buyOrder, wallet, now: "2026-12-06T01:00:00.000Z" });
  assert.equal(plan.reservation.amount, "150");
  assert.equal(plan.availableBefore, "180");
  assert.equal(plan.walletUpdate.reserved, 170);
  assert.throws(() => planCustomerOrderReservation({
    order: buyOrder,
    wallet: { ...wallet, balance: 100 }
  }), /Insufficient available/);
});

test("cancellation releases only the remaining reserved amount", () => {
  const sellOrder = order("sell-order-0000002", "seller", "sell", "100", "0.75");
  const wallet = { id: "seller_BTC", uid: "seller", asset: "BTC", balance: 2, reserved: 0.75, _updateTime: "v2" };
  const plan = planCustomerOrderCancellation({ order: sellOrder, wallet, now: "2026-12-06T01:00:00.000Z" });
  assert.equal(plan.release.amount, "0.75");
  assert.equal(plan.walletUpdate.reserved, 0);
  assert.equal(plan.availableAfter, "2");
});

test("fill wallet update releases the buyer price improvement", () => {
  const plan = planCustomerFillWalletUpdate({
    wallet: { id: "buyer_USDT", uid: "buyer", asset: "USDT", balance: 1000, reserved: 200, _updateTime: "v3" },
    delta: { uid: "buyer", asset: "USDT", balanceDelta: "-100", reservedDelta: "-110" },
    now: "2026-12-06T01:00:00.000Z"
  });
  assert.equal(plan.balanceAfter, "900");
  assert.equal(plan.reservedAfter, "90");
  assert.equal(plan.walletUpdate.balance, 900);
  assert.equal(plan.walletUpdate.reserved, 90);
});
