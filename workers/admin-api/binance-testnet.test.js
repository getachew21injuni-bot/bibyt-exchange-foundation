import test from "node:test";
import assert from "node:assert/strict";
import { approvedTestnetPair, validateTestOrder, validateBinanceTestnetOrder, fetchBinanceTestnetAccount } from "./binance-testnet.js";

const settings = { spotEnabled: true, paused: false, allowedPairs: ["BTC/USDT", "ETH/USDT"] };
const env = { BINANCE_TESTNET_API_KEY: "test-api-key", BINANCE_TESTNET_API_SECRET: "test-secret" };

test("only allows active admin-approved USDT pairs", () => {
  assert.equal(approvedTestnetPair(settings, "btc/usdt"), "BTC/USDT");
  assert.equal(approvedTestnetPair(settings, "DOGE/USDT"), null);
  assert.equal(approvedTestnetPair({ ...settings, paused: true }, "BTC/USDT"), null);
});

test("validates and normalizes a limit order without changing user input", () => {
  assert.deepEqual(validateTestOrder(settings, { pair: "btc/usdt", side: "buy", type: "limit", quantity: "0.001", price: "65000" }), {
    symbol: "BTCUSDT", side: "BUY", type: "LIMIT", quantity: "0.001", price: "65000", timeInForce: "GTC"
  });
  assert.throws(() => validateTestOrder(settings, { pair: "DOGE/USDT", side: "BUY", type: "MARKET", quantity: "1" }), /not enabled/);
  assert.throws(() => validateTestOrder(settings, { pair: "BTC/USDT", side: "BUY", type: "LIMIT", quantity: "-1", price: "1" }), /quantity/);
});

test("signed order validation uses the fixed Spot Testnet host and never places a live order", async () => {
  let captured;
  const result = await validateBinanceTestnetOrder(env, settings, {
    pair: "BTC/USDT", side: "BUY", type: "LIMIT", quantity: "0.001", price: "65000"
  }, async (url, options) => {
    captured = { url: new URL(url), options };
    return new Response("{}", { status: 200 });
  }, () => 1700000000000);
  assert.deepEqual(result, {});
  assert.equal(captured.url.origin, "https://testnet.binance.vision");
  assert.equal(captured.url.pathname, "/api/v3/order/test");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.headers["X-MBX-APIKEY"], "test-api-key");
  assert.equal(captured.url.searchParams.get("timestamp"), "1700000000000");
  assert.equal(captured.url.searchParams.get("symbol"), "BTCUSDT");
  assert.match(captured.url.searchParams.get("signature"), /^[a-f0-9]{64}$/);
});

test("refuses requests when credentials are missing", async () => {
  await assert.rejects(() => fetchBinanceTestnetAccount({}, async () => new Response("{}")), /credentials are not configured/);
});

// Isolated deployment branch: diagnostics only; no matching-engine order submission.
