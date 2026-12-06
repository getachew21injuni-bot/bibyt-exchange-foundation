import test from "node:test";
import assert from "node:assert/strict";
import { planCustomerOrderReservation } from "../customer-order-reservation.js";

const buy = { id:"customer-order-0001", uid:"buyer", market:"BTC/USDT", side:"buy", limitPrice:"100", remainingQuantity:"0.5" };
const sell = { id:"customer-order-0002", uid:"seller", market:"BTC/USDT", side:"sell", limitPrice:"100", remainingQuantity:"0.5" };
const wallet = (overrides={}) => ({ id:"buyer_USDT", uid:"buyer", asset:"USDT", balance:100, reserved:10, _updateTime:"2026-12-01T10:00:00Z", ...overrides });

test("plans a buy reservation against available USDT and leaves total balance unchanged", () => {
  const result = planCustomerOrderReservation({ order:buy, wallet:wallet(), now:"2026-12-01T10:01:00Z" });
  assert.equal(result.reservation.amount,"50");
  assert.equal(result.availableBefore,"90");
  assert.equal(result.expectedUpdateTime,"2026-12-01T10:00:00Z");
  assert.deepEqual(result.walletUpdate,{ uid:"buyer", asset:"USDT", balance:100, reserved:60, updatedAt:"2026-12-01T10:01:00Z" });
});

test("plans a sell reservation against base-asset availability", () => {
  const result = planCustomerOrderReservation({ order:sell, wallet:wallet({id:"seller_BTC",uid:"seller",asset:"BTC",balance:2,reserved:0.25}) });
  assert.equal(result.reservation.amount,"0.5");
  assert.equal(result.walletUpdate.balance,2);
  assert.equal(result.walletUpdate.reserved,0.75);
});

test("rejects insufficient available funds without changing wallet values", () => {
  assert.throws(() => planCustomerOrderReservation({ order:buy, wallet:wallet({balance:50,reserved:1}) }), e => e.status===409 && /Insufficient/.test(e.message));
});

test("rejects mismatched owner, asset, missing version and legacy wallet shape", () => {
  assert.throws(() => planCustomerOrderReservation({order:buy,wallet:wallet({uid:"other"})}), e=>e.status===403);
  assert.throws(() => planCustomerOrderReservation({order:buy,wallet:wallet({asset:"BTC"})}), e=>e.status===409);
  assert.throws(() => planCustomerOrderReservation({order:buy,wallet:wallet({_updateTime:null})}), e=>e.status===409);
  assert.throws(() => planCustomerOrderReservation({order:buy,wallet:wallet({available:90})}), e=>e.status===409);
});

test("rejects corrupt reserved totals and missing wallets", () => {
  assert.throws(() => planCustomerOrderReservation({order:buy,wallet:wallet({balance:10,reserved:11})}), e=>e.status===409);
  assert.throws(() => planCustomerOrderReservation({order:buy,wallet:null}), e=>e.status===409);
});

test("rejects order and wallet identity gaps", () => {
  assert.throws(() => planCustomerOrderReservation({order:{...buy,uid:""},wallet:wallet()}), /validated customer order/);
  assert.throws(() => planCustomerOrderReservation({order:buy,wallet:wallet({id:""})}), e=>e.status===409);
});

test("reserves SOL sell orders using nine-decimal wallet precision", () => {
  const solOrder = { ...sell, market:"SOL/USDT", remainingQuantity:"0.123456789" };
  const solWallet = wallet({ id:"seller_SOL", uid:"seller", asset:"SOL", balance:1, reserved:0.1 });
  const result = planCustomerOrderReservation({ order:solOrder, wallet:solWallet });
  assert.equal(result.reservation.amount, "0.123456789");
  assert.equal(result.walletUpdate.reserved, 0.223456789);
});
