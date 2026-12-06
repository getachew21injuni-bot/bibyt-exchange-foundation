import test from "node:test";
import assert from "node:assert/strict";
import { planCustomerFillWalletUpdate, planCustomerFillOrderUpdate } from "../customer-order-fill-settlement.js";

const wallet=(overrides={})=>({id:"buyer_USDT",uid:"buyer",asset:"USDT",balance:100,reserved:50,_updateTime:"v1",...overrides});
const order=(overrides={})=>({id:"ord_customer-order-0001",uid:"buyer",market:"BTC/USDT",side:"buy",limitPrice:"100",originalQuantity:"1",filledQuantity:"0.25",remainingQuantity:"0.75",reservedAsset:"USDT",status:"partially_filled",_updateTime:"v2",...overrides});

test("applies fill debit and reservation release without changing other wallet funds",()=>{
 const result=planCustomerFillWalletUpdate({wallet:wallet(),delta:{uid:"buyer",asset:"USDT",balanceDelta:"-30",reservedDelta:"-30"},now:"t"});
 assert.equal(result.balanceAfter,"70");
 assert.equal(result.reservedAfter,"20");
 assert.equal(result.walletUpdate.balance,70);
 assert.equal(result.walletUpdate.reserved,20);
 assert.equal(result.expectedUpdateTime,"v1");
});

test("applies credits and rejects invalid wallet deltas or identity",()=>{
 const credited=planCustomerFillWalletUpdate({wallet:wallet({id:"seller_USDT",uid:"seller",balance:5,reserved:1}),delta:{uid:"seller",asset:"USDT",balanceDelta:"30",reservedDelta:"0"}});
 assert.equal(credited.balanceAfter,"35");
 assert.equal(credited.reservedAfter,"1");
 assert.throws(()=>planCustomerFillWalletUpdate({wallet:wallet({balance:20,reserved:10}),delta:{uid:"buyer",asset:"USDT",balanceDelta:"-30",reservedDelta:"-30"}}),e=>e.status===409);
 assert.throws(()=>planCustomerFillWalletUpdate({wallet:wallet({uid:"other"}),delta:{uid:"buyer",asset:"USDT",balanceDelta:"0",reservedDelta:"0"}}),e=>e.status===403);
 assert.throws(()=>planCustomerFillWalletUpdate({wallet:wallet({_updateTime:null}),delta:{uid:"buyer",asset:"USDT",balanceDelta:"0",reservedDelta:"0"}}),e=>e.status===409);
});

test("updates filled and remaining quantities exactly after a partial fill",()=>{
 const result=planCustomerFillOrderUpdate({order:order(),fillQuantity:"0.25",now:"t"});
 assert.equal(result.remainingQuantity,"0.5");
 assert.equal(result.filledQuantity,"0.5");
 assert.equal(result.updatedOrder.status,"partially_filled");
 assert.equal(result.updatedOrder.reservedAmount,"50");
});

test("marks full fill and rejects stale or excessive fill requests",()=>{
 const result=planCustomerFillOrderUpdate({order:order({filledQuantity:"0.5",remainingQuantity:"0.5"}),fillQuantity:"0.5"});
 assert.equal(result.remainingQuantity,"0");
 assert.equal(result.updatedOrder.status,"filled");
 assert.equal(result.updatedOrder.reservedAmount,"0");
 assert.throws(()=>planCustomerFillOrderUpdate({order:order({_updateTime:null}),fillQuantity:"0.1"}),e=>e.status===409);
 assert.throws(()=>planCustomerFillOrderUpdate({order:order(),fillQuantity:"1"}),e=>e.status===409);
});

test("settles SOL order quantities and wallet balances at nine decimals", () => {
 const solOrder = order({
   id:"ord_sol_customer-0001", market:"SOL/USDT", side:"sell", limitPrice:"100",
   originalQuantity:"0.123456789", filledQuantity:"0", remainingQuantity:"0.123456789",
   reservedAsset:"SOL", reservedAmount:"0.123456789", status:"open"
 });
 const walletResult = planCustomerFillWalletUpdate({
   wallet:wallet({id:"seller_SOL",uid:"seller",asset:"SOL",balance:1,reserved:0.123456789}),
   delta:{uid:"seller",asset:"SOL",balanceDelta:"-0.123456789",reservedDelta:"-0.123456789"}
 });
 assert.equal(walletResult.balanceAfter, "0.876543211");
 assert.equal(walletResult.reservedAfter, "0");
 const orderResult = planCustomerFillOrderUpdate({order:solOrder,fillQuantity:"0.123456789"});
 assert.equal(orderResult.remainingQuantity, "0");
 assert.equal(orderResult.updatedOrder.status, "filled");
});
