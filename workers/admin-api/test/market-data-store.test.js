import test from "node:test";
import assert from "node:assert/strict";
import { persistMarketSnapshot } from "../market-data-store.js";

test("persists the 50 highest-volume valid USDT market tickers once per five-minute window", async () => {
  let batchCalls = 0;
  let saved = [];
  const env = { BIBYT_DB: {
    prepare(sql) {
      return { sql, bind(...values) { return { sql, values }; } };
    },
    async batch(statements) { batchCalls++; saved = statements; return []; }
  }};
  const capturedAt = "2026-12-24T18:00:00.000Z";
  const items = Array.from({ length: 60 }, (_, i) => ({
    symbol: "COIN" + String(i).padStart(2, "0") + "USDT",
    lastPrice: String(i + 1),
    quoteVolume: String(i + 1),
    priceChangePercent: "1.25"
  }));
  assert.equal(await persistMarketSnapshot(env, items, "test-feed", capturedAt), true);
  assert.equal(batchCalls, 1);
  assert.equal(saved.length, 51);
  assert.equal(saved[1].values[1], "COIN59USDT");
  assert.equal(await persistMarketSnapshot(env, items, "test-feed", capturedAt), false);
  assert.equal(batchCalls, 1);
});

test("skips market history writes when D1 is not bound", async () => {
  assert.equal(await persistMarketSnapshot({}, [{ symbol: "BTCUSDT", lastPrice: "1" }], "test", "2026-12-24T18:00:00.000Z"), false);
});
