const TESTNET_BASE_URL = "https://testnet.binance.vision";
const RECV_WINDOW = "5000";

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function signQuery(query, secret, cryptoImpl = crypto) {
  const encoder = new TextEncoder();
  const key = await cryptoImpl.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return toHex(await cryptoImpl.subtle.sign("HMAC", key, encoder.encode(query)));
}

function requireCredentials(env) {
  const apiKey = String(env?.BINANCE_TESTNET_API_KEY || "").trim();
  const apiSecret = String(env?.BINANCE_TESTNET_API_SECRET || "").trim();
  if (!apiKey || !apiSecret) {
    const error = new Error("Binance Spot Testnet credentials are not configured.");
    error.status = 503;
    throw error;
  }
  return { apiKey, apiSecret };
}

async function signedRequest(env, method, path, params = {}, fetchImpl = fetch, now = Date.now) {
  const { apiKey, apiSecret } = requireCredentials(env);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) query.append(key, String(value));
  }
  query.append("recvWindow", RECV_WINDOW);
  query.append("timestamp", String(now()));
  const payload = query.toString();
  const signature = await signQuery(payload, apiSecret);
  const url = TESTNET_BASE_URL + path + "?" + payload + "&signature=" + signature;
  const response = await fetchImpl(url, {
    method,
    headers: { "X-MBX-APIKEY": apiKey, Accept: "application/json" }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(String(data.msg || "Binance Spot Testnet request failed").slice(0, 240));
    error.status = response.status >= 400 && response.status < 500 ? 422 : 502;
    error.exchangeCode = Number.isFinite(Number(data.code)) ? Number(data.code) : null;
    throw error;
  }
  return data;
}

export function approvedTestnetPair(settings, pair) {
  const normalized = String(pair || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,15}\/USDT$/.test(normalized)) return null;
  if (settings?.spotEnabled !== true || settings?.paused !== false) return null;
  const allowed = Array.isArray(settings.allowedPairs)
    ? settings.allowedPairs.map(value => String(value || "").trim().toUpperCase())
    : [];
  return allowed.includes(normalized) ? normalized : null;
}

export function validateTestOrder(settings, input) {
  const pair = approvedTestnetPair(settings, input?.pair);
  if (!pair) {
    const error = new Error("This market is not enabled and approved for Spot Testnet checks.");
    error.status = 409;
    throw error;
  }
  const side = String(input?.side || "").trim().toUpperCase();
  const type = String(input?.type || "").trim().toUpperCase();
  const quantity = String(input?.quantity ?? "").trim();
  const price = String(input?.price ?? "").trim();
  if (!["BUY", "SELL"].includes(side)) throw new Error("Order side must be BUY or SELL.");
  if (!["LIMIT", "MARKET"].includes(type)) throw new Error("Only LIMIT and MARKET test orders are supported.");
  if (!/^(?:[0-9]+)(?:\\.[0-9]+)?$/.test(quantity) || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0) {
    throw new Error("Enter a valid positive order quantity.");
  }
  if (type === "LIMIT" && (!/^(?:[0-9]+)(?:\\.[0-9]+)?$/.test(price) || !Number.isFinite(Number(price)) || Number(price) <= 0)) {
    throw new Error("Enter a valid positive limit price.");
  }
  const order = { symbol: pair.replace("/", ""), side, type, quantity };
  if (type === "LIMIT") {
    order.price = price;
    order.timeInForce = "GTC";
  }
  return order;
}

// This endpoint validates signatures and order parameters but never submits to the matching engine.
export async function validateBinanceTestnetOrder(env, settings, input, fetchImpl = fetch, now = Date.now) {
  const order = validateTestOrder(settings, input);
  return signedRequest(env, "POST", "/api/v3/order/test", order, fetchImpl, now);
}

export async function fetchBinanceTestnetAccount(env, fetchImpl = fetch, now = Date.now) {
  return signedRequest(env, "GET", "/api/v3/account", {}, fetchImpl, now);
}
