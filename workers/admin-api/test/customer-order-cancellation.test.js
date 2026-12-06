import test from "node:test";
import assert from "node:assert/strict";
import { planCustomerOrderCancellation } from "../customer-order-cancellation.js";

const order = { id:"ord_customer-order-0001", uid:"buyer", market:"BTC/USDT", side:"buy", limitPrice:"100", remainingQuantity:"0.3" };
const wallet = (overrides={}) => ({ id:"buyer_USDT", uid:"buyer", asset:"USDT", balance:100, reserved:40, _updateTime:"2026-12-01T10:00:00Z", ...overrides });

test("releases only the remaining buy-order reservation and preserves total balance", () => {
  const result = planCustomerOrderCancellation({ order, wallet:wallet(), now:"2026-12-01T10:01:00Z" });
  assert.equal(result.release.amount,"30");
  assert.equal(result.expectedUpdateTime,"2026-12-01T10:00:00Z");
  assert.equal(result.availableAfter,"90");
  assert.deepEqual(result.walletUpdate,{ uid:"buyer", asset:"USDT", balance:100, reserved:10, updatedAt:"2026-12-01T10:01:00Z" });
});

test("releases only remaining base quantity for a partially filled sell order", () => {
  const sell={...order,side:"sell",remainingQuantity:"0.25"};
  const result=planCustomerOrderCancellation({order:sell,wallet:wallet({id:"buyer_BTC",asset:"BTC",balance:2,reserved:0.5})});
  assert.equal(result.release.amount,"0.25");
  assert.equal(result.walletUpdate.balance,2);
  assert.equal(result.walletUpdate.reserved,0.25);
});

test("rejects mismatched owner, asset, legacy wallet, missing version and insufficient reservation", () => {
  assert.throws(()=>planCustomerOrderCancellation({order,wallet:wallet({uid:"other"})}),e=>e.status===403);
  assert.throws(()=>planCustomerOrderCancellation({order,wallet:wallet({asset:"BTC"})}),e=>e.status===409);
  assert.throws(()=>planCustomerOrderCancellation({order,wallet:wallet({available:60})}),e=>e.status===409);
  assert.throws(()=>planCustomerOrderCancellation({order,wallet:wallet({_updateTime:null})}),e=>e.status===409);
  assert.throws(()=>planCustomerOrderCancellation({order,wallet:wallet({reserved:20})}),e=>e.status===409);
});

test("rejects invalid order or missing wallet", () => {
  assert.throws(()=>planCustomerOrderCancellation({order:{...order,uid:""},wallet:wallet()}),/customer order/);
  assert.throws(()=>planCustomerOrderCancellation({order,wallet:null}),e=>e.status===409);
});

test("releases a SOL order reservation using nine-decimal precision", () => {
  const solOrder = {...order, market:"SOL/USDT", side:"sell", remainingQuantity:"0.123456789"};
  const result = planCustomerOrderCancellation({
    order:solOrder,
    wallet:wallet({id:"buyer_SOL",asset:"SOL",balance:1,reserved:0.223456789})
  });
  assert.equal(result.release.amount,"0.123456789");
  assert.equal(result.walletUpdate.reserved,0.1);
});
