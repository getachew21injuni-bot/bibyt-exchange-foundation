import test from "node:test";
import assert from "node:assert/strict";
import { approvedUsdtPairs, fetchApprovedSpotPrices } from "./spot-market.js";
test("only returns unique valid admin-approved USDT pairs while trading is active", () => {
  assert.deepEqual(approvedUsdtPairs({spotEnabled:true,paused:false,allowedPairs:["BTC/USDT","btc/usdt","ETH/USDT","BTC/USD","BAD PAIR/USDT"]}),["BTC/USDT","ETH/USDT"]);
  assert.deepEqual(approvedUsdtPairs({spotEnabled:false,paused:false,allowedPairs:["BTC/USDT"]}),[]);
  assert.deepEqual(approvedUsdtPairs({spotEnabled:true,paused:true,allowedPairs:["BTC/USDT"]}),[]);
});
test("fetches only approved symbols and validates the returned symbol and price", async () => {
  const requested=[];
  const rows=await fetchApprovedSpotPrices({spotEnabled:true,paused:false,allowedPairs:["BTC/USDT","ETH/USDT"]},async url=>{
    requested.push(String(url));
    const symbol=new URL(url).searchParams.get("symbol");
    return new Response(JSON.stringify({symbol,price:symbol==="BTCUSDT"?"65000.12":"3200.5"}),{status:200,headers:{"Content-Type":"application/json"}});
  });
  assert.equal(requested.length,2);
  assert.deepEqual(rows.map(x=>x.pair),["BTC/USDT","ETH/USDT"]);
  assert.equal(rows[0].price,65000.12);
  assert.equal(rows[0].available,true);
});
test("marks malformed, unavailable and failed upstream prices unavailable", async () => {
  const rows=await fetchApprovedSpotPrices({spotEnabled:true,paused:false,allowedPairs:["BTC/USDT","ETH/USDT"]},async url=>{
    if(new URL(url).searchParams.get("symbol")==="BTCUSDT")return new Response("{}",{status:503});
    return new Response(JSON.stringify({symbol:"WRONG",price:"0"}),{status:200});
  });
  assert.deepEqual(rows,[{pair:"BTC/USDT",available:false},{pair:"ETH/USDT",available:false}]);
});
