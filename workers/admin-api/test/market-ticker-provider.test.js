import test from "node:test";
import assert from "node:assert/strict";
import { fetchMarketTickers } from "../market-ticker-provider.js";

test("uses Binance 24-hour ticker data when available", async () => {
  const fetchImpl = async url => new Response(JSON.stringify([{
    symbol: "BTCUSDT", lastPrice: "50000", priceChangePercent: "2.5", quoteVolume: "123456"
  }]), { status: 200, headers: { "Content-Type": "application/json" } });
  const result = await fetchMarketTickers(fetchImpl);
  assert.equal(result.source, "Binance Spot · 24h ticker");
  assert.deepEqual(result.items[0], {
    symbol: "BTCUSDT", lastPrice: 50000, priceChangePercent: 2.5, quoteVolume: 123456
  });
});

test("falls back to OKX USDT spot tickers when Binance is unavailable", async () => {
  const fetchImpl = async url => {
    if (url.startsWith("https://www.okx.com/")) {
      return new Response(JSON.stringify({
        code: "0",
        data: [
          { instId: "BTC-USDT", last: "50000", open24h: "49000", volCcy24h: "1000000" },
          { instId: "ETH-USDT", last: "2500", open24h: "0", volCcy24h: "500000" },
          { instId: "BTC-USDC", last: "50000", open24h: "49000", volCcy24h: "100" }
        ]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("Binance unavailable");
  };
  const result = await fetchMarketTickers(fetchImpl);
  assert.equal(result.source, "OKX Spot · 24h ticker");
  assert.deepEqual(result.items, [
    { symbol: "BTCUSDT", lastPrice: 50000, priceChangePercent: (50000 / 49000 - 1) * 100, quoteVolume: 1000000 },
    { symbol: "ETHUSDT", lastPrice: 2500, priceChangePercent: null, quoteVolume: 500000 }
  ]);
});
