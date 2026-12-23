import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuickTradePnl } from "../quick-trade-settlement.js";

test("buy trade is profitable when the recorded exit quote rises", () => {
  const result = calculateQuickTradePnl({ entryPrice: 100, exitPrice: 101, amount: 1000, rate: 12, side: "buy" });
  assert.equal(result.pnl, 120);
  assert.equal(result.result, "win");
});

test("buy trade loses when the recorded exit quote falls", () => {
  const result = calculateQuickTradePnl({ entryPrice: 100, exitPrice: 99, amount: 1000, rate: 12, side: "buy" });
  assert.equal(result.pnl, -120);
  assert.equal(result.result, "loss");
});

test("sell trade reverses the market direction", () => {
  assert.equal(calculateQuickTradePnl({ entryPrice: 100, exitPrice: 99, amount: 1000, rate: 15, side: "sell" }).pnl, 150);
  assert.equal(calculateQuickTradePnl({ entryPrice: 100, exitPrice: 101, amount: 1000, rate: 15, side: "sell" }).pnl, -150);
});

test("unchanged market quote settles at break-even", () => {
  const result = calculateQuickTradePnl({ entryPrice: 100, exitPrice: 100, amount: 100, rate: 12, side: "buy" });
  assert.equal(result.pnl, 0);
  assert.equal(result.result, "even");
});

test("invalid quotes, amount, rate and side are rejected", () => {
  for (const input of [
    { entryPrice: 0, exitPrice: 1, amount: 10, rate: 12, side: "buy" },
    { entryPrice: 1, exitPrice: 0, amount: 10, rate: 12, side: "buy" },
    { entryPrice: 1, exitPrice: 2, amount: 0, rate: 12, side: "buy" },
    { entryPrice: 1, exitPrice: 2, amount: 10, rate: 0, side: "buy" },
    { entryPrice: 1, exitPrice: 2, amount: 10, rate: 12, side: "hold" }
  ]) assert.throws(() => calculateQuickTradePnl(input), error => error.status === 400);
});

test("loss cannot exceed the reserved stake", () => {
  const result = calculateQuickTradePnl({ entryPrice: 100, exitPrice: 1, amount: 100, rate: 150, side: "buy" });
  assert.equal(result.pnl, -100);
  assert.equal(result.result, "loss");
});
