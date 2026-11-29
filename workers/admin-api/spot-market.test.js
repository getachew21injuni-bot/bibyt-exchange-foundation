import test from "node:test";
import assert from "node:assert/strict";
import { approvedUsdtPairs, fetchApprovedSpotPrices } from "./spot-market.js";
test("only returns unique valid admin-approved USDT pairs while trading is active", () => {
  assert.deepEqual(approvedUsdtPairs({spotEnabled:true,paused:false,allowedPairs:["BTC/USDT","btc/usdt","ETH/USDT","BTC/USD","BAD PAIR/USDT"]}),["BTC/USDT","ETH/USDT"]);
  assert.deepEqual(approvedUsdtPairs({spotEnabled:false,paused:false,allowedPairs:["BTC/USDT"]}),[]);
  assert.deepEqual(approvedUsdtPairs({spotEnabled:true,paused:true,allowedPairs:["BTC/USDT"]}),[]);
});
test("fetches ticker data once and returns only approved market prices", async () => {
  const requested=[];
  const rows=await fetchApprovedSpotPrices({spotEnabled:true,paused:false,allowedPairs:["BTC/USDT","ETH/USDT"]},async url=>{
    requested.push(String(url));
    return new Response(JSON.stringify([
      {symbol:"BTCUSDT",price:"65000.12"},
      {symbol:"ETHUSDT",price:"3200.5"},
      {symbol:"DOGEUSDT",price:"0.2"}
    ]),{status:200,headers:{"Content-Type":"application/json"}});
  });
  assert.equal(requested.length,1);
  assert.deepEqual(rows.map(x=>x.pair),["BTC/USDT","ETH/USDT"]);
  assert.equal(rows[0].price,65000.12);
  assert.equal(rows[0].available,true);
});
test("marks malformed, unavailable and failed upstream prices unavailable", async () => {
  const rows=await fetchApprovedSpotPrices({spotEnabled:true,paused:false,allowedPairs:["BTC/USDT","ETH/USDT"]},async()=>new Response("{}",{status:503}));
  assert.deepEqual(rows,[{pair:"BTC/USDT",available:false},{pair:"ETH/USDT",available:false}]);
  const malformed=await fetchApprovedSpotPrices({spotEnabled:true,paused:false,allowedPairs:["BTC/USDT"]},async()=>new Response(JSON.stringify({symbol:"BTCUSDT",price:"65000"}),{status:200}));
  assert.deepEqual(malformed,[{pair:"BTC/USDT",available:false}]);
});
