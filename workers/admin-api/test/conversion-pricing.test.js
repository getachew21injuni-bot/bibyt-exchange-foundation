import test from "node:test";
import assert from "node:assert/strict";
import { getBinanceConversionPrice } from "../conversion-pricing.js";

function fakeFetch(prices) {
  return async url => {
    const pair = new URL(url).searchParams.get("symbol");
    const price = prices[pair];
    return {
      ok: price !== undefined,
      async json() { return price === undefined ? {} : { price: String(price) }; }
    };
  };
}

test("uses a direct asset/USDT market when available", async () => {
  assert.equal(await getBinanceConversionPrice("BTC", fakeFetch({ BTCUSDT: 65000 })), 65000);
});

test("routes through a live BTC market when direct USDT pair is absent", async () => {
  assert.equal(await getBinanceConversionPrice("TOKEN", fakeFetch({ TOKENBTC: 0.00001, BTCUSDT: 65000 })), 0.65);
});

test("supports an inverse USDT market", async () => {
  assert.equal(await getBinanceConversionPrice("TOKEN", fakeFetch({ USDTTOKEN: 2 })), 0.5);
});

test("supports an inverse cross market", async () => {
  assert.equal(await getBinanceConversionPrice("TOKEN", fakeFetch({ BTCTOKEN: 100000, BTCUSDT: 65000 })), 0.65);
});

test("rejects assets without a real market route", async () => {
  await assert.rejects(
    getBinanceConversionPrice("UNKNOWN", fakeFetch({})),
    error => error.status === 409 && /no available Binance spot conversion route/i.test(error.message)
  );
});

test("rejects malformed symbols", async () => {
  await assert.rejects(getBinanceConversionPrice("BAD/COIN", fakeFetch({})), error => error.status === 400);
});
