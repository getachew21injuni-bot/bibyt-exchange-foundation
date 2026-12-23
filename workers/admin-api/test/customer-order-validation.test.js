import test from "node:test";
import assert from "node:assert/strict";
import { isTradingEnabledByAdmin, validateCustomerLimitOrderRequest } from "../customer-order-validation.js";

const controls = { enabled:true, allowedAssets:["BTC","ETH"], minOrderUsdt:10, maxOrderUsdt:100000 };
const request = (overrides={}) => ({
  uid:"customer-uid",
  controls,
  body:{ clientOrderId:"customer-order-0001", market:"BTC/USDT", side:"buy", limitPrice:"50000", quantity:"0.001", ...overrides }
});

test("normalizes a valid customer limit order with exact decimal amounts",()=>{
  assert.deepEqual(validateCustomerLimitOrderRequest(request()),{
    id:"customer-order-0001",uid:"customer-uid",market:"BTC/USDT",baseAsset:"BTC",quoteAsset:"USDT",
    side:"buy",limitPrice:"50000",originalQuantity:"0.001",remainingQuantity:"0.001",quoteAmount:"50"
  });
});

test("supports sell orders and normalizes market and side casing",()=>{
  const result=validateCustomerLimitOrderRequest(request({market:"eth/usdt",side:"SELL",limitPrice:"20",quantity:"1"}));
  assert.equal(result.market,"ETH/USDT");
  assert.equal(result.side,"sell");
  assert.equal(result.baseAsset,"ETH");
});

test("rejects malformed references, markets, sides and decimal precision",()=>{
  assert.throws(()=>validateCustomerLimitOrderRequest(request({clientOrderId:"short"})),/reference/);
  assert.throws(()=>validateCustomerLimitOrderRequest(request({market:"BTC/EUR"})),/BASE\/USDT/);
  assert.throws(()=>validateCustomerLimitOrderRequest(request({side:"market"})),/side/);
  assert.throws(()=>validateCustomerLimitOrderRequest(request({limitPrice:"1.0000001"})),/precision/);
  assert.throws(()=>validateCustomerLimitOrderRequest(request({quantity:"0"})),/positive/);
});

test("requires enabled controls and an explicitly allowed asset",()=>{
  assert.throws(()=>validateCustomerLimitOrderRequest({...request(),controls:{...controls,enabled:false}}),e=>e.status===403);
  assert.throws(()=>validateCustomerLimitOrderRequest(request({market:"SOL/USDT"})),e=>e.status===400);
});

test("enforces individual customer trading permissions on the server",()=>{
  assert.throws(()=>validateCustomerLimitOrderRequest({...request(),userControls:{uid:"customer-uid",tradingEnabled:false}}),e=>e.status===403&&/account is paused/.test(e.message));
  assert.equal(validateCustomerLimitOrderRequest({...request(),userControls:{uid:"customer-uid",tradingEnabled:true}}).id,"customer-order-0001");
  assert.equal(validateCustomerLimitOrderRequest(request()).id,"customer-order-0001");
});

test("enforces configured quote notional limits",()=>{
  assert.throws(()=>validateCustomerLimitOrderRequest(request({quantity:"0.0001"})),e=>e.status===400);
  assert.throws(()=>validateCustomerLimitOrderRequest(request({quantity:"3"})),e=>e.status===400);
});

test("requires an authenticated customer and valid control bounds",()=>{
  assert.throws(()=>validateCustomerLimitOrderRequest({...request(),uid:""}),/authenticated/);
  assert.throws(()=>validateCustomerLimitOrderRequest({...request(),controls:{...controls,maxOrderUsdt:1}}),e=>e.status===400);
});

test("accepts nine-decimal SOL quantity when SOL is enabled", () => {
  const result = validateCustomerLimitOrderRequest({
    uid:"sol-customer",
    controls:{...controls,allowedAssets:["SOL"],minOrderUsdt:1},
    body:{clientOrderId:"sol-customer-order-01",market:"SOL/USDT",side:"buy",limitPrice:"100",quantity:"0.123456789"}
  });
  assert.equal(result.originalQuantity,"0.123456789");
  assert.equal(result.quoteAmount,"12.345679");
});

test("trading permissions fail closed when global admin controls are missing",()=>{
  assert.equal(isTradingEnabledByAdmin({controls:null}),false);
  assert.equal(isTradingEnabledByAdmin({controls:{}}),false);
});

test("Quick Trade requires both explicit global admin switches",()=>{
  assert.equal(isTradingEnabledByAdmin({controls:{enabled:true,quickTradesEnabled:false},quickTrade:true}),false);
  assert.equal(isTradingEnabledByAdmin({controls:{enabled:false,quickTradesEnabled:true},quickTrade:true}),false);
  assert.equal(isTradingEnabledByAdmin({controls:{enabled:true,quickTradesEnabled:true},quickTrade:true}),true);
});

test("per-user false blocks trading while legacy or unset permissions inherit global access",()=>{
  const enabled={enabled:true,quickTradesEnabled:true};
  assert.equal(isTradingEnabledByAdmin({controls:enabled,userControls:{tradingEnabled:false}}),false);
  assert.equal(isTradingEnabledByAdmin({controls:enabled,userControls:{tradingEnabled:true}}),true);
  assert.equal(isTradingEnabledByAdmin({controls:enabled,userControls:{uid:"legacy-user"}}),true);
  assert.equal(isTradingEnabledByAdmin({controls:enabled,userControls:{tradingEnabled:null}}),true);
  assert.equal(isTradingEnabledByAdmin({controls:enabled}),true);
});
