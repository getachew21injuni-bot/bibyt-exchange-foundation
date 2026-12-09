import test from "node:test";
import assert from "node:assert/strict";
import { getBinanceConversionPrice } from "../conversion-pricing.js";

function fakeFetch(prices) {
  return async url => {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("symbol")) return { ok:true, async json(){return Object.entries(prices).map(([symbol,price])=>({symbol,price:String(price)}));} };
    const pair=parsed.searchParams.get("symbol"), price=prices[pair];
    return { ok:price!==undefined, async json(){return price===undefined?{}:{price:String(price)};} };
  };
}

test("uses a direct asset/USDT market from the live ticker snapshot",async()=>assert.equal(await getBinanceConversionPrice("BTC",fakeFetch({BTCUSDT:65000})),65000));
test("routes through a live BTC market when direct USDT pair is absent",async()=>assert.equal(await getBinanceConversionPrice("TOKEN",fakeFetch({TOKENBTC:0.00001,BTCUSDT:65000})),0.65));
test("supports an inverse USDT market",async()=>assert.equal(await getBinanceConversionPrice("TOKEN",fakeFetch({USDTTOKEN:2})),0.5));
test("supports an inverse cross market",async()=>assert.equal(await getBinanceConversionPrice("TOKEN",fakeFetch({BTCTOKEN:100000,BTCUSDT:65000})),0.65));
test("calculates BTC to ETH using two live USDT valuations",async()=>{const prices={BTCUSDT:65000,ETHUSDT:3250};const btc=await getBinanceConversionPrice("BTC",fakeFetch(prices));const eth=await getBinanceConversionPrice("ETH",fakeFetch(prices));assert.equal(btc/eth,20);});
test("supports a multi-hop live route",async()=>assert.equal(await getBinanceConversionPrice("TOKEN",fakeFetch({TOKENBNB:0.01,BNBUSDC:600,USDCUSDT:1})),6));

test("continues to another Binance host when the first ticker snapshot is partial",async()=>{
  const fetchImpl=async url=>{
    const host=new URL(url).hostname;
    const prices=host==="data-api.binance.vision"?{ETHUSDT:3000}:{BTCUSDT:60000};
    if(!new URL(url).searchParams.has("symbol")) return {ok:true,async json(){return Object.entries(prices).map(([symbol,price])=>({symbol,price:String(price)}));}};
    const pair=new URL(url).searchParams.get("symbol"),price=prices[pair];
    return {ok:price!==undefined,async json(){return price===undefined?{}:{price:String(price)};}};
  };
  assert.equal(await getBinanceConversionPrice("BTC",fetchImpl),60000);
});

test("uses Binance exchange metadata to route assets with an unfamiliar quote asset",async()=>{
  const prices={TOKENXYZ:2,XYZUSDT:3};
  const pairMetadata={TOKENXYZ:["TOKEN","XYZ"],XYZUSDT:["XYZ","USDT"]};
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname.endsWith("/exchangeInfo")) return {ok:true,async json(){return {symbols:Object.entries(pairMetadata).map(([symbol,[baseAsset,quoteAsset]])=>({symbol,baseAsset,quoteAsset,status:"TRADING",isSpotTradingAllowed:true}))};}};
    if(!parsed.searchParams.has("symbol")) return {ok:true,async json(){return Object.entries(prices).map(([symbol,price])=>({symbol,price:String(price)}));}};
    const pair=parsed.searchParams.get("symbol"),price=prices[pair];
    return {ok:price!==undefined,async json(){return price===undefined?{}:{price:String(price)};}};
  };
  assert.equal(await getBinanceConversionPrice("TOKEN",fetchImpl),6);
});

test("rejects assets without a real market route",async()=>assert.rejects(getBinanceConversionPrice("UNKNOWN",fakeFetch({})),error=>error.status===409&&/no available Binance spot conversion route/i.test(error.message)));
test("rejects malformed symbols",async()=>assert.rejects(getBinanceConversionPrice("BAD/COIN",fakeFetch({})),error=>error.status===400));
