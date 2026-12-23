import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateVirtualQuickTradePnl,
  resolveVirtualQuickTradeOutcome,
  calculateTradeBalanceSettlement
} from "../quick-trade-settlement.js";

test("global forced outcome overrides an individual outcome", () => {
  assert.deepEqual(resolveVirtualQuickTradeOutcome({
    globalMode: "win", userMode: "lose", globalWinPercent: 22, userWinPercent: 11, userLossPercent: 44
  }), { mode: "win", winPercent: 22, lossPercent: 44 });
  assert.deepEqual(resolveVirtualQuickTradeOutcome({
    globalMode: "lose", userMode: "win", globalLossPercent: 35, userWinPercent: 18
  }), { mode: "lose", winPercent: 18, lossPercent: 35 });
});

test("individual outcome applies when global mode is Market-Based", () => {
  assert.deepEqual(resolveVirtualQuickTradeOutcome({
    globalMode: "market", userMode: "win", userWinPercent: 17, userLossPercent: 31
  }), { mode: "win", winPercent: 17, lossPercent: 31 });
  assert.deepEqual(resolveVirtualQuickTradeOutcome({
    globalMode: "market", userMode: "inherit", userWinPercent: 17, userLossPercent: 31
  }), { mode: "market", winPercent: 17, lossPercent: 31 });
});

test("forced Win credits the configured result percentage", () => {
  const result = calculateVirtualQuickTradePnl({
    entryPrice: 100, exitPrice: 98, amount: 200, side: "buy",
    outcomeMode: "win", winPercent: 15, lossPercent: 50
  });
  assert.equal(result.pnl, 30);
  assert.equal(result.result, "win");
});

test("forced Loss debits the configured result percentage", () => {
  const result = calculateVirtualQuickTradePnl({
    entryPrice: 100, exitPrice: 102, amount: 200, side: "sell",
    outcomeMode: "lose", winPercent: 15, lossPercent: 35
  });
  assert.equal(result.pnl, -70);
  assert.equal(result.result, "loss");
});

test("Market-Based result follows market movement and trade direction", () => {
  assert.equal(calculateVirtualQuickTradePnl({
    entryPrice: 100, exitPrice: 101, amount: 1000, side: "buy", outcomeMode: "market"
  }).pnl, 10);
  assert.equal(calculateVirtualQuickTradePnl({
    entryPrice: 100, exitPrice: 99, amount: 1000, side: "sell", outcomeMode: "market"
  }).pnl, 10);
  assert.equal(calculateVirtualQuickTradePnl({
    entryPrice: 100, exitPrice: 100, amount: 1000, side: "buy", outcomeMode: "market"
  }).result, "even");
});

test("virtual outcome calculation rejects invalid input", () => {
  assert.throws(() => calculateVirtualQuickTradePnl({
    entryPrice: 0, exitPrice: 100, amount: 100, side: "buy", outcomeMode: "win"
  }), error => error.status === 400);
  assert.throws(() => calculateVirtualQuickTradePnl({
    entryPrice: 100, exitPrice: 101, amount: 100, side: "buy", outcomeMode: "win", winPercent: 101
  }), error => error.status === 400);
});

test("trade balance credits profit and releases only the completed reservation", () => {
  assert.deepEqual(calculateTradeBalanceSettlement({
    balance: 10000, reserved: 1500, amount: 500, pnl: 75
  }), { balanceAfter: 10075, reservedAfter: 1000, availableAfter: 9075 });
});

test("trade balance debits loss and preserves other active reservations", () => {
  assert.deepEqual(calculateTradeBalanceSettlement({
    balance: 10000, reserved: 1500, amount: 500, pnl: -250
  }), { balanceAfter: 9750, reservedAfter: 1000, availableAfter: 8750 });
});

test("trade balance rejects settlement that would underfund remaining reservations", () => {
  assert.throws(() => calculateTradeBalanceSettlement({
    balance: 1000, reserved: 1000, amount: 500, pnl: -600
  }), error => error.status === 409);
});

test("trade balance rejects a settlement without its matching reservation", () => {
  assert.throws(() => calculateTradeBalanceSettlement({
    balance: 1000, reserved: 100, amount: 500, pnl: 50
  }), error => error.status === 409);
});
