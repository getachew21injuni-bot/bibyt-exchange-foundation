import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateOrderReservation,
  calculateCancellationRelease,
  calculateFillSettlement
} from "../internal-order-accounting.js";

const buy = { uid:"buyer", market:"BTC/USDT", side:"buy", limitPrice:"105", remainingQuantity:"2" };
const sell = { uid:"seller", market:"BTC/USDT", side:"sell", limitPrice:"100", remainingQuantity:"1.25" };

test("buy reserves limit price times quantity in USDT", () => {
  assert.deepEqual(calculateOrderReservation(buy), { uid:"buyer", asset:"USDT", amount:"210" });
});

test("sell reserves base quantity", () => {
  assert.deepEqual(calculateOrderReservation(sell), { uid:"seller", asset:"BTC", amount:"1.25" });
});

test("cancellation releases only the remaining reservation", () => {
  assert.deepEqual(calculateCancellationRelease(sell), {
    uid:"seller", asset:"BTC", amount:"1.25", balanceDelta:"0", reservedDelta:"-1.25"
  });
});

test("fill settlement debits reserved buyer quote at limit and credits maker price", () => {
  const result = calculateFillSettlement({ buyOrder:buy, sellOrder:sell, quantity:"1.25", executionPrice:"100" });
  assert.equal(result.quoteAmount, "125");
  assert.deepEqual(result.wallets, [
    { uid:"buyer", asset:"USDT", balanceDelta:"-125", reservedDelta:"-131.25" },
    { uid:"buyer", asset:"BTC", balanceDelta:"1.25", reservedDelta:"0" },
    { uid:"seller", asset:"BTC", balanceDelta:"-1.25", reservedDelta:"-1.25" },
    { uid:"seller", asset:"USDT", balanceDelta:"125", reservedDelta:"0" }
  ]);
});

test("settlement rejects self-trades, non-crossing prices and oversized fills", () => {
  assert.throws(() => calculateFillSettlement({ buyOrder:buy, sellOrder:{...sell,uid:"buyer"}, quantity:"1", executionPrice:"100" }), /own orders/);
  assert.throws(() => calculateFillSettlement({ buyOrder:{...buy,limitPrice:"99"}, sellOrder:sell, quantity:"1", executionPrice:"100" }), /cross/);
  assert.throws(() => calculateFillSettlement({ buyOrder:buy, sellOrder:sell, quantity:"2", executionPrice:"100" }), /remaining quantity/);
});

test("SOL order reservation and fills retain nine-decimal quantities", () => {
  const solBuy = { uid:"sol-buyer", market:"SOL/USDT", side:"buy", limitPrice:"100", remainingQuantity:"0.123456789" };
  const solSell = { uid:"sol-seller", market:"SOL/USDT", side:"sell", limitPrice:"99", remainingQuantity:"0.123456789" };
  assert.deepEqual(calculateOrderReservation(solSell), {
    uid:"sol-seller", asset:"SOL", amount:"0.123456789"
  });
  const settlement = calculateFillSettlement({
    buyOrder:solBuy, sellOrder:solSell, quantity:"0.123456789", executionPrice:"99"
  });
  assert.equal(settlement.quantity, "0.123456789");
  assert.equal(settlement.quoteAmount, "12.222222");
  assert.equal(settlement.wallets[1].balanceDelta, "0.123456789");
  assert.equal(settlement.wallets[2].reservedDelta, "-0.123456789");
});
