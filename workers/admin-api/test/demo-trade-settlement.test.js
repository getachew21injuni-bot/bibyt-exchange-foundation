import test from "node:test";
import assert from "node:assert/strict";
import { calculateDemoQuickTradePnl } from "../quick-trade-settlement.js";

test("Demo Market-Based outcome follows buy-side market movement", () => {
  const result = calculateDemoQuickTradePnl({
    entryPrice: 100, exitPrice: 101, amount: 1000, rate: 20, side: "buy", outcomeMode: "market"
  });
  assert.equal(result.result, "win");
  assert.equal(result.pnl, 200);
  assert.equal(result.outcomeMode, "market");
});

test("Demo Market-Based outcome follows sell-side market movement", () => {
  const result = calculateDemoQuickTradePnl({
    entryPrice: 100, exitPrice: 101, amount: 1000, rate: 20, side: "sell", outcomeMode: "market"
  });
  assert.equal(result.result, "loss");
  assert.equal(result.pnl, -200);
});

test("Demo Set Win returns the configured plan payout", () => {
  const result = calculateDemoQuickTradePnl({
    entryPrice: 100, exitPrice: 100, amount: 1000, rate: 20, side: "buy", outcomeMode: "win"
  });
  assert.equal(result.result, "win");
  assert.equal(result.pnl, 200);
});

test("Demo Set Lose caps loss at the invested demo amount", () => {
  const result = calculateDemoQuickTradePnl({
    entryPrice: 100, exitPrice: 100, amount: 100, rate: 250, side: "sell", outcomeMode: "lose"
  });
  assert.equal(result.result, "loss");
  assert.equal(result.pnl, -100);
});

test("Demo settlement rejects an unknown outcome mode", () => {
  assert.throws(() => calculateDemoQuickTradePnl({
    entryPrice: 100, exitPrice: 100, amount: 100, rate: 20, side: "buy", outcomeMode: "fixed"
  }), /outcome mode is invalid/);
});
