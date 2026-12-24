import { buildCustomerPresenceUpdate, buildAdminPresenceUpdate } from "./support-presence.js";
import { handleGmailAdmin, handleGmailCallback, sendGmailMessage } from "./gmail-oauth.js";
import { getBinanceConversionPrice } from "./conversion-pricing.js";
import { isTradingEnabledByAdmin, validateCustomerLimitOrderRequest } from "./customer-order-validation.js";
import { planCustomerOrderReservation } from "./customer-order-reservation.js";
import { planCustomerOrderCancellation } from "./customer-order-cancellation.js";
import { matchLimitOrder, assetDecimals } from "./internal-matching-engine.js";
import { calculateFillSettlement } from "./internal-order-accounting.js";
import { planCustomerFillWalletUpdate, planCustomerFillOrderUpdate } from "./customer-order-fill-settlement.js";
import { verifyUsdtTrc20Deposit } from "./deposit-verification.js";
import { verifyBitcoinDeposit } from "./bitcoin-deposit-verification.js";
import { calculateQuickTradePnl, calculateDemoQuickTradePnl } from "./quick-trade-settlement.js";
import { analyzeWalletDocuments, selectLatestSourceDocuments, normalizeFinancialDocument, buildCanonicalInsertStatement, analyzeCanonicalWalletLedger } from "./financial-migration-normalizer.js";
import { supportsMultiChainDeposit, verifyMultiChainDeposit } from "./multichain-deposit-verification.js";
import { fetchBinanceTestnetAccount, validateBinanceTestnetOrder } from "./binance-testnet.js";
const PROJECT_ID = "bibyt-exchange";
const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;
const CERT_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ALLOWED_ORIGINS = new Set([
  "https://bibyt-exchange.web.app",
  "https://bibyt-exchange.firebaseapp.com",
  "https://bibytpro.com",
  "https://www.bibytpro.com",
  "https://admin.bibytpro.com"
]);
const FIRESTORE_ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const IDENTITY_ROOT = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}`;
let firebaseCerts, firebaseCertExpiry = 0, googleToken, googleTokenExpiry = 0, serviceAccount, serviceKey;

const json = (data, status, origin) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Vary": "Origin"
  }
});
const b64url = bytes => {
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const b of a) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};
const decode64url = value => {
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s + "=".repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};
const decodePart = value => JSON.parse(new TextDecoder().decode(decode64url(value)));
const encodePart = value => b64url(new TextEncoder().encode(JSON.stringify(value)));
const pemBytes = pem => {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const raw = atob(body);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};
const readDer = (bytes, offset) => {
  const start = offset, tag = bytes[offset++];
  let length = bytes[offset++];
  if (length & 0x80) {
    const count = length & 0x7f;
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + bytes[offset++];
  }
  const contentStart = offset, end = contentStart + length;
  if (end > bytes.length) throw new Error("Invalid certificate");
  return { tag, start, contentStart, end };
};
function extractPublicKey(pem) {
  const raw = atob(pem.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s/g, ""));
  const der = Uint8Array.from(raw, c => c.charCodeAt(0));
  const cert = readDer(der, 0), tbs = readDer(der, cert.contentStart);
  let offset = tbs.contentStart;
  if (der[offset] === 0xa0) offset = readDer(der, offset).end;
  for (let i = 0; i < 5; i++) offset = readDer(der, offset).end;
  const spki = readDer(der, offset);
  return der.slice(spki.start, spki.end);
}
async function verifyFirebaseToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid token format");
  const header = decodePart(parts[0]), claims = decodePart(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== "RS256" || !header.kid ||
      claims.aud !== PROJECT_ID || claims.iss !== ISSUER ||
      typeof claims.sub !== "string" || !claims.sub ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 300 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now + 300) {
    throw new Error("Invalid Firebase token claims");
  }
  if (!firebaseCerts || Date.now() >= firebaseCertExpiry) {
    const response = await fetch(CERT_URL);
    if (!response.ok) throw new Error("Firebase certificate service unavailable");
    firebaseCerts = await response.json();
    const maxAge = Number((response.headers.get("Cache-Control") || "").match(/max-age=(\d+)/)?.[1] || 3600);
    firebaseCertExpiry = Date.now() + Math.max(60, maxAge - 60) * 1000;
  }
  const cert = firebaseCerts[header.kid];
  if (!cert) { firebaseCerts = null; firebaseCertExpiry = 0; throw new Error("Unknown Firebase signing key"); }
  const key = await crypto.subtle.importKey("spki", extractPublicKey(cert),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key,
    decode64url(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!valid) throw new Error("Firebase token signature invalid");
  return claims;
}
function getServiceAccount(env) {
  if (serviceAccount) return serviceAccount;
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new Error("FIREBASE_SERVICE_ACCOUNT secret is missing");
  serviceAccount = typeof env.FIREBASE_SERVICE_ACCOUNT === "string"
    ? JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) : env.FIREBASE_SERVICE_ACCOUNT;
  if (serviceAccount.project_id !== PROJECT_ID || !serviceAccount.client_email || !serviceAccount.private_key) {
    serviceAccount = null;
    throw new Error("Firebase service account does not match this project");
  }
  return serviceAccount;
}
async function getGoogleAccessToken(env) {
  if (googleToken && Date.now() < googleTokenExpiry) return googleToken;
  const account = getServiceAccount(env);
  if (!serviceKey) serviceKey = await crypto.subtle.importKey(
    "pkcs8", pemBytes(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = encodePart({ alg: "RS256", typ: "JWT" }) + "." + encodePart({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit",
    aud: TOKEN_URL, iat: now, exp: now + 3600
  });
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", serviceKey, new TextEncoder().encode(unsigned));
  const assertion = unsigned + "." + b64url(signature);
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("Google service account authorization failed");
  googleToken = data.access_token;
  googleTokenExpiry = Date.now() + Math.max(60, Number(data.expires_in || 3600) - 120) * 1000;
  return googleToken;
}
const fsValue = value => {
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return value.booleanValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(fsValue);
  if ("mapValue" in value) return fsFields(value.mapValue.fields || {});
  return null;
};
const fsFields = fields => Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [k, fsValue(v)]));
const toFsValue = value => {
  if (value === null) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toFsValue) } };
  if (typeof value === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toFsValue(v)])) } };
  throw new Error("Unsupported Firestore value");
};
const toFsFields = data => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFsValue(v)]));
async function firestoreRequest(env, path, options = {}) {
  const token = await getGoogleAccessToken(env);
  const response = await fetch(FIRESTORE_ROOT + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error?.message || "Firestore request failed");
    error.status = response.status;
    throw error;
  }
  return body;
}
async function getDocument(env, collection, id) {
  try {
    const doc = await firestoreRequest(env, "/" + encodeURIComponent(collection) + "/" + encodeURIComponent(id));
    return { name: doc.name, id: doc.name.split("/").pop(), _updateTime: doc.updateTime, ...fsFields(doc.fields) };
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}
async function listDocuments(env, collection, pageSize = 100) {
  const out = [];
  let pageToken = "";
  do {
    const qs = new URLSearchParams({ pageSize: String(Math.min(pageSize, 100)) });
    if (pageToken) qs.set("pageToken", pageToken);
    const result = await firestoreRequest(env, "/" + encodeURIComponent(collection) + "?" + qs);
    for (const doc of result.documents || []) out.push({
      id: doc.name.split("/").pop(), ...fsFields(doc.fields)
    });
    pageToken = result.nextPageToken || "";
  } while (pageToken && out.length < pageSize);
  return out;
}
async function patchDocument(env, collection, id, data) {
  const qs = new URLSearchParams();
  for (const key of Object.keys(data)) qs.append("updateMask.fieldPaths", key);
  return firestoreRequest(env, "/" + encodeURIComponent(collection) + "/" + encodeURIComponent(id) + "?" + qs, {
    method: "PATCH", body: JSON.stringify({ fields: toFsFields(data) })
  });
}
async function createDocument(env, collection, data, documentId) {
  const token = await getGoogleAccessToken(env);
  const query = documentId ? "?documentId=" + encodeURIComponent(documentId) : "";
  const response = await fetch(FIRESTORE_ROOT + "/" + encodeURIComponent(collection) + query, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFsFields(data) })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message || "Could not create record");
  return { id: body.name.split("/").pop(), ...fsFields(body.fields) };
}
async function queryDocuments(env, collection, field, value, limit = 100) {
  const structuredQuery = {
    from: [{ collectionId: collection }],
    where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: toFsValue(value) } },
    limit: Math.min(Math.max(1, limit), 100)
  };
  const result = await firestoreRequest(env, ":runQuery", {
    method: "POST",
    body: JSON.stringify({ structuredQuery })
  });
  return (Array.isArray(result) ? result : []).filter(row => row.document).map(row => ({
    name: row.document.name,
    id: row.document.name.split("/").pop(),
    _updateTime: row.document.updateTime,
    ...fsFields(row.document.fields)
  }));
}
async function commitFirestoreWrites(env, writes) {
  if (!Array.isArray(writes) || !writes.length || writes.length > 20) throw new Error("Invalid atomic wallet transaction.");
  return firestoreRequest(env, ":commit", {
    method: "POST",
    body: JSON.stringify({ writes })
  });
}
const firestoreDocumentName = (collection, id) =>
  "projects/" + PROJECT_ID + "/databases/(default)/documents/" +
  encodeURIComponent(collection) + "/" + encodeURIComponent(id);
const createFirestoreWrite = (collection, id, data) => ({
  update: { name: firestoreDocumentName(collection, id), fields: toFsFields(data) },
  currentDocument: { exists: false }
});
const updateFirestoreWrite = (collection, id, data, updateTime) => ({
  update: { name: firestoreDocumentName(collection, id), fields: toFsFields(data) },
  updateMask: { fieldPaths: Object.keys(data) },
  currentDocument: updateTime ? { updateTime } : { exists: false }
});
async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
function decimalAmountToUnits(amount, decimals) {
  const value = String(amount ?? "").trim();
  const match = value.match(/^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
  if (!match) throw new Error("Invalid wallet amount.");
  const exponent = Number(match[3] || 0);
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 40) throw new Error("Invalid wallet amount exponent.");
  let digits = (match[1] + (match[2] || "")).replace(/^0+(?=\d)/, "");
  let scale = (match[2] || "").length - exponent;
  if (scale > decimals) {
    const excess = scale - decimals;
    if (excess > digits.length || !digits.endsWith("0".repeat(excess))) throw new Error("Wallet amount has too many decimal places.");
    digits = digits.slice(0, -excess) || "0";
    scale = decimals;
  }
  if (scale < decimals) digits += "0".repeat(decimals - scale);
  return BigInt(digits || "0");
}
function normalizedNetwork(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
function requireTronUsdtConfiguration(env) {
  const tokenContract = String(env.USDT_TRC20_CONTRACT || "").trim();
  if (!tokenContract) {
    const error = new Error("USDT TRC20 verification is not configured for this network.");
    error.status = 503;
    throw error;
  }
  const configuredConfirmations = Number(env.TRON_MIN_CONFIRMATIONS || 20);
  const minConfirmations = Number.isInteger(configuredConfirmations) && configuredConfirmations >= 1
    ? Math.min(1000, configuredConfirmations) : 20;
  return { tokenContract, minConfirmations, apiKey: env.TRON_PRO_API_KEY || undefined };
}
function isBitcoinNetwork(network) {
  const value = normalizedNetwork(network);
  return value === "BTC" || value.includes("BITCOIN") || value === "BTCMAINNET";
}
function isUsdtTronNetwork(asset, network) {
  const value = normalizedNetwork(network);
  return String(asset || "").toUpperCase() === "USDT" && value.includes("TRON") && value.includes("TRC20");
}
function isDepositVerificationSupported(asset, network, env) {
  if (String(asset || "").toUpperCase() === "BTC" && isBitcoinNetwork(network)) return true;
  if (isUsdtTronNetwork(asset, network) && Boolean(String(env.USDT_TRC20_CONTRACT || "").trim())) return true;
  return supportsMultiChainDeposit(asset, network, env);
}
async function verifyStoredDeposit(env, request) {
  const asset = String(request.asset || "").toUpperCase();
  if (asset === "BTC" && isBitcoinNetwork(request.network)) {
    const configuredConfirmations = Number(env.BTC_MIN_CONFIRMATIONS || 2);
    const minConfirmations = Number.isInteger(configuredConfirmations) && configuredConfirmations >= 1
      ? Math.min(1000, configuredConfirmations) : 2;
    return verifyBitcoinDeposit({
      txid: request.txid,
      expectedAddress: request.depositAddress,
      expectedAmount: request.amount,
      minConfirmations
    });
  }
  if (isUsdtTronNetwork(asset, request.network)) {
    const config = requireTronUsdtConfiguration(env);
    return verifyUsdtTrc20Deposit({
      txid: request.txid,
      expectedAddress: request.depositAddress,
      expectedAmount: request.amount,
      tokenContract: config.tokenContract,
      tokenDecimals: 6,
      minConfirmations: config.minConfirmations,
      apiKey: config.apiKey
    });
  }
  if (supportsMultiChainDeposit(asset, request.network, env)) {
    return verifyMultiChainDeposit({
      asset,
      network: request.network,
      txid: request.txid,
      expectedAddress: request.depositAddress,
      expectedAmount: request.amount,
      env
    });
  }
  const error = new Error("Automatic verification is not yet available for this asset and network.");
  error.status = 409;
  throw error;
}
async function getPublicConversionPrice(asset) {
  return getBinanceConversionPrice(asset);
}
async function getWalletConversionQuote(fromAsset, toAsset, amountText) {
  const from = String(fromAsset || "").trim().toUpperCase();
  const to = String(toAsset || "").trim().toUpperCase();
  if (!from || !to || from === to) {
    const error = new Error("Choose two different supported assets."); error.status = 400; throw error;
  }
  const [fromPrice, toPrice] = await Promise.all([
    getPublicConversionPrice(from), getPublicConversionPrice(to)
  ]);
  const rate = fromPrice / toPrice;
  const amount = amountText === undefined || amountText === "" ? 0 : Number(amountText);
  if (amountText !== undefined && amountText !== "" && !(amount > 0 && Number.isFinite(amount))) {
    const error = new Error("Enter a valid conversion amount."); error.status = 400; throw error;
  }
  const decimals = assetDecimals(to);
  const toAmount = amount > 0 ? Number((amount * rate).toFixed(decimals)) : null;
  if (amount > 0 && !(toAmount > 0 && Number.isFinite(toAmount))) {
    const error = new Error("The conversion amount is too small for the destination asset precision."); error.status = 400; throw error;
  }
  return { fromAsset: from, toAsset: to, fromPriceUsdt: fromPrice, toPriceUsdt: toPrice, rate, amount, toAmount, quoteAt: new Date().toISOString(), source: "Binance public spot market data" };
}
async function processCustomerOrderMatching(env, orderDocId) {
  const summary = { fills: [], matchingDeferred: false };
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const incoming = await getDocument(env, "orders", orderDocId);
    if (!incoming || incoming.executionMode !== "internal_customer_book" ||
        !["open", "partially_filled"].includes(incoming.status) ||
        !(Number(incoming.remainingQuantity) > 0)) break;
    const [openOrders, partialOrders] = await Promise.all([
      queryDocuments(env, "orders", "status", "open", 100),
      queryDocuments(env, "orders", "status", "partially_filled", 100)
    ]);
    const resting = [...new Map([...openOrders, ...partialOrders]
      .filter(item => item.id !== orderDocId && item.executionMode === "internal_customer_book")
      .map(item => [item.id, item])).values()];
    const candidatePlan = matchLimitOrder(incoming, resting);
    const candidateFill = candidatePlan.fills[0];
    if (!candidateFill) break;
    const maker = await getDocument(env, "orders", candidateFill.makerOrderId);
    if (!maker || maker.executionMode !== "internal_customer_book" ||
        !["open", "partially_filled"].includes(maker.status)) continue;
    const freshPlan = matchLimitOrder(incoming, [maker]);
    const fill = freshPlan.fills[0];
    if (!fill) continue;
    const buyOrder = incoming.side === "buy" ? incoming : maker;
    const sellOrder = incoming.side === "sell" ? incoming : maker;
    const settlement = calculateFillSettlement({
      buyOrder, sellOrder, quantity: fill.quantity, executionPrice: fill.price
    });
    const [buyerWallets, sellerWallets] = await Promise.all([
      queryDocuments(env, "wallets", "uid", fill.buyerUid, 100),
      queryDocuments(env, "wallets", "uid", fill.sellerUid, 100)
    ]);
    const walletSets = new Map([[fill.buyerUid, buyerWallets], [fill.sellerUid, sellerWallets]]);
    const now = new Date().toISOString();
    const walletWrites = [];
    const walletLedgerWrites = [];
    try {
      for (let index = 0; index < settlement.wallets.length; index += 1) {
        const delta = settlement.wallets[index];
        const asset = String(delta.asset).toUpperCase();
        const matches = (walletSets.get(delta.uid) || [])
          .filter(item => String(item.asset || item.coin || "").toUpperCase() === asset);
        if (matches.length > 1) {
          const error = new Error("Duplicate customer wallets must be reconciled before this fill can settle.");
          error.status = 409; throw error;
        }
        let balanceAfter, reservedAfter;
        if (matches.length === 0) {
          const creditUnits = decimalAmountToUnits(String(delta.balanceDelta), assetDecimals(asset));
          if (creditUnits <= 0n || decimalAmountToUnits(String(delta.reservedDelta).replace(/^-/, ""), assetDecimals(asset)) !== 0n) {
            const error = new Error("A required customer wallet is missing for this settlement.");
            error.status = 409; throw error;
          }
          const decimals = assetDecimals(asset);
          if (creditUnits > BigInt(Number.MAX_SAFE_INTEGER)) {
            const error = new Error("Settlement credit exceeds the safe wallet limit.");
            error.status = 409; throw error;
          }
          balanceAfter = Number(creditUnits) / (10 ** decimals);
          reservedAfter = 0;
          const walletId = delta.uid + "_" + asset;
          walletWrites.push(createFirestoreWrite("wallets", walletId, {
            uid: delta.uid, asset, balance: balanceAfter, reserved: 0, updatedAt: now
          }));
        } else {
          const wallet = matches[0];
          const planned = planCustomerFillWalletUpdate({ wallet, delta, now });
          balanceAfter = Number(planned.balanceAfter);
          reservedAfter = Number(planned.reservedAfter);
          walletWrites.push(updateFirestoreWrite("wallets", wallet.id, planned.walletUpdate, planned.expectedUpdateTime));
        }
        const ledgerId = "fill_" + (await sha256Hex([
          orderDocId, maker.id, String(incoming.filledQuantity || "0"),
          String(maker.filledQuantity || "0")
        ].join("|"))).slice(0, 40) + "_w" + index;
        const ledger = {
          uid: delta.uid, type: "trade_fill_settlement", asset,
          amount: Number(delta.balanceDelta), balanceDelta: Number(delta.balanceDelta),
          reservedDelta: Number(delta.reservedDelta), balanceAfter, reservedAfter,
          relatedId: ledgerId.slice(0, -3), orderId: delta.uid === fill.buyerUid ? buyOrder.id : sellOrder.id,
          status: "settled", createdAt: now
        };
        walletLedgerWrites.push(createFirestoreWrite("walletLedger", ledgerId, ledger));
      }
      const incomingUpdate = planCustomerFillOrderUpdate({ order: incoming, fillQuantity: fill.quantity, now });
      const makerUpdate = planCustomerFillOrderUpdate({ order: maker, fillQuantity: fill.quantity, now });
      const fillId = "fill_" + (await sha256Hex([
        orderDocId, maker.id, String(incoming.filledQuantity || "0"),
        String(maker.filledQuantity || "0")
      ].join("|"))).slice(0, 40);
      const fillRecord = {
        makerOrderId: maker.id, takerOrderId: incoming.id,
        makerUid: maker.uid, takerUid: incoming.uid,
        buyerUid: fill.buyerUid, sellerUid: fill.sellerUid,
        market: fill.market, price: fill.price, quantity: fill.quantity,
        quoteAmount: fill.quoteAmount, status: "settled", executionMode: "internal_customer_matching",
        createdAt: now
      };
      const writes = [
        ...walletWrites,
        updateFirestoreWrite("orders", incoming.id, incomingUpdate.updatedOrder, incomingUpdate.expectedUpdateTime),
        updateFirestoreWrite("orders", maker.id, makerUpdate.updatedOrder, makerUpdate.expectedUpdateTime),
        createFirestoreWrite("tradeFills", fillId, fillRecord),
        ...walletLedgerWrites,
        createFirestoreWrite("tradeLedger", fillId, {
          type: "customer_trade_settlement", fillId, ...fillRecord, createdAt: now
        }),
        createFirestoreWrite("userActivity", crypto.randomUUID(), {
          uid: fill.buyerUid, type: "trade_fill_bought", description: "Customer limit order filled",
          details: { fillId, market: fill.market, quantity: fill.quantity, price: fill.price, quoteAmount: fill.quoteAmount },
          createdAt: now
        }),
        createFirestoreWrite("userActivity", crypto.randomUUID(), {
          uid: fill.sellerUid, type: "trade_fill_sold", description: "Customer limit order filled",
          details: { fillId, market: fill.market, quantity: fill.quantity, price: fill.price, quoteAmount: fill.quoteAmount },
          createdAt: now
        }),
        createFirestoreWrite("notifications", crypto.randomUUID(), {
          uid: fill.buyerUid, title: "Buy order filled",
          body: fill.quantity + " " + fill.market.split("/")[0] + " purchased at " + fill.price + " USDT.",
          message: "Your customer-to-customer limit order has settled.", type: "trade",
          read: false, relatedId: fillId, createdAt: now
        }),
        createFirestoreWrite("notifications", crypto.randomUUID(), {
          uid: fill.sellerUid, title: "Sell order filled",
          body: fill.quantity + " " + fill.market.split("/")[0] + " sold at " + fill.price + " USDT.",
          message: "Your customer-to-customer limit order has settled.", type: "trade",
          read: false, relatedId: fillId, createdAt: now
        }),
        createFirestoreWrite("adminAuditLogs", crypto.randomUUID(), {
          actorUid: "system", action: "trade.customer_fill_settled", targetId: fillId,
          details: { buyerUid: fill.buyerUid, sellerUid: fill.sellerUid, market: fill.market, quantity: fill.quantity, price: fill.price },
          createdAt: now
        })
      ];
      await commitFirestoreWrites(env, writes);
      summary.fills.push({ id: fillId, ...fillRecord });
    } catch (error) {
      if (error.status === 409 || error.status === 412) {
        summary.matchingDeferred = true;
        summary.reason = "A customer order or wallet changed during matching; the open orders remain protected.";
        break;
      }
      throw error;
    }
  }
  const latest = await getDocument(env, "orders", orderDocId);
  summary.order = latest;
  if (latest && ["open", "partially_filled"].includes(latest.status) &&
      Number(latest.remainingQuantity) > 0 && summary.fills.length >= 10) {
    summary.matchingDeferred = true;
    summary.reason = "Additional eligible customer orders remain for the next matching cycle.";
  }
  return summary;
}


// Server-authoritative BIBYT timed trades. Wallet funds are reserved at confirmation
// and the result is settled once by the Worker after the selected duration.
const QUICK_TRADE_TIERS = [
  { min: 100, max: 5000, rate: 12, seconds: 30, label: "100–4,999.99 USDT" },
  { min: 5000, max: 10000, rate: 15, seconds: 60, label: "5,000–9,999.99 USDT" },
  { min: 10000, max: 25000, rate: 18, seconds: 90, label: "10,000–24,999.99 USDT" },
  { min: 25000, max: 50000, rate: 21, seconds: 120, label: "25,000–49,999.99 USDT" },
  { min: 50000, max: 100000, rate: 24, seconds: 180, label: "50,000–99,999.99 USDT" },
  { min: 100000, max: 1000000.01, rate: 27, seconds: 360, label: "100,000+ USDT" }
];
function quickTradeTiersFromControls(controls) {
  const saved = controls?.durationPayoutTiers;
  if (!Array.isArray(saved) || saved.length !== QUICK_TRADE_TIERS.length) return QUICK_TRADE_TIERS;
  const normalized = saved.map((item, index) => ({ ...QUICK_TRADE_TIERS[index], rate: Number(item?.rate), seconds: Number(item?.seconds) }));
  if (normalized.some(item => !Number.isFinite(item.rate) || item.rate < 1 || item.rate > 100 ||
      !Number.isInteger(item.seconds) || item.seconds < 10 || item.seconds > 3600)) return QUICK_TRADE_TIERS;
  return normalized;
}
const QUICK_TRADE_ASSETS = new Set(["BTC","ETH","BNB","SOL","XRP","DOGE","PAXG","XAUT"]);
async function quickTradeQuote(asset) {
  const symbol = String(asset || "").toUpperCase();
  const pair = symbol + "USDT";
  const hosts = [
    "https://data-api.binance.vision",
    "https://api.binance.com",
    "https://api1.binance.com",
    "https://api2.binance.com",
    "https://api3.binance.com",
    "https://api4.binance.com"
  ];
  const readJson = async url => {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: { "Accept": "application/json" },
      cf: { cacheTtl: 0, cacheEverything: false }
    });
    if (!response.ok) throw new Error("Market source unavailable");
    return response.json();
  };
  const readPrice = async (url, selector) => {
    const data = await readJson(url);
    const price = Number(selector(data));
    if (!(price > 0) || !Number.isFinite(price)) throw new Error("Invalid market quote");
    return price;
  };
  const binanceQuotes = hosts.map(host =>
    readPrice(host + "/api/v3/ticker/price?symbol=" + encodeURIComponent(pair), data => data?.price)
  );
  try {
    return await Promise.any(binanceQuotes);
  } catch (_) {
    // OKX is an independent USDT-quoted spot source and supports assets
    // that may not be listed by Coinbase (including some gold tokens).
    try {
      const okx = await readJson("https://www.okx.com/api/v5/market/ticker?instId=" +
        encodeURIComponent(symbol + "-USDT"));
      if (okx?.code === "0" && Array.isArray(okx.data) && okx.data.length) {
        const price = Number(okx.data[0]?.last);
        if (price > 0 && Number.isFinite(price)) return price;
      }
    } catch (_) {
      // Continue to the next independent provider.
    }
    // Kraken provides another independent USDT spot ticker. Kraken uses XBT for BTC.
    try {
      const krakenPair = (symbol === "BTC" ? "XBT" : symbol) + "USDT";
      const kraken = await readJson("https://api.kraken.com/0/public/Ticker?pair=" +
        encodeURIComponent(krakenPair));
      if (Array.isArray(kraken?.error) && kraken.error.length === 0) {
        const ticker = Object.values(kraken.result || {})[0];
        const price = Number(ticker?.c?.[0]);
        if (price > 0 && Number.isFinite(price)) return price;
      }
    } catch (_) {
      // Continue to the USD conversion fallback.
    }
    // Coinbase USD spot plus its USDT/USD spot conversion. Convert both legs
    // so wallet reservations and settlement remain denominated in USDT.
    try {
      const [assetUsd, usdtUsd] = await Promise.all([
        readPrice("https://api.coinbase.com/v2/prices/" + encodeURIComponent(symbol + "-USD") + "/spot", data => data?.data?.amount),
        readPrice("https://api.coinbase.com/v2/prices/USDT-USD/spot", data => data?.data?.amount)
      ]);
      const usdtPrice = assetUsd / usdtUsd;
      if (usdtPrice > 0 && Number.isFinite(usdtPrice)) return usdtPrice;
    } catch (_) {
      // Do not accept or settle a trade without a verified market quote.
    }
    throw new Error("Live market data is reconnecting. Please try again shortly.");
  }
}
async function settleDueQuickTrades(env) {
  const [activeTrades, pendingReviewTrades] = await Promise.all([
    queryDocuments(env, "activeTrades", "status", "active", 100),
    queryDocuments(env, "activeTrades", "status", "pending_review", 100)
  ]);
  const active = [...new Map([...activeTrades, ...pendingReviewTrades].map(trade => [trade.id, trade])).values()];
  let settled = 0, failed = 0;

  for (const item of active) {
    if (!item.uid || Date.parse(item.expiresAt || "") > Date.now()) continue;
    try {
      const trade = await getDocument(env, "activeTrades", item.id);
      if (!trade || !["active", "pending_review"].includes(trade.status) || trade.uid !== item.uid ||
          Date.parse(trade.expiresAt || "") > Date.now()) continue;

      const wallets = (await queryDocuments(env, "wallets", "uid", trade.uid, 100))
        .filter(wallet => String(wallet.asset || wallet.coin || "").toUpperCase() === "USDT");
      if (wallets.length !== 1) {
        throw new Error("Exactly one canonical USDT wallet is required to settle this trade.");
      }
      const wallet = wallets[0];
      if (wallet.available !== undefined || wallet.total !== undefined) {
        throw new Error("The USDT wallet contains legacy balance fields and requires reconciliation.");
      }

      const amount = Number(trade.amount);
      const balance = Number(wallet.balance || 0);
      const reserved = Number(wallet.reserved || 0);
      if (!(amount > 0) || ![amount, balance, reserved].every(Number.isFinite) ||
          balance < 0 || reserved + 1e-8 < amount) {
        throw new Error("The trade reservation does not match the canonical USDT wallet.");
      }

      // Real-money outcomes always use a fresh server-verified market quote.
      // A stored review price is never accepted as an admin-selected outcome.
      const exitPrice = await quickTradeQuote(trade.asset);
      const settlement = calculateQuickTradePnl({
        entryPrice: trade.entryPrice,
        exitPrice,
        amount,
        rate: trade.rate,
        side: trade.side
      });
      // A timed trade cannot lose more than its reserved stake.
      const pnl = Math.max(-amount, settlement.pnl);
      const balanceAfter = Math.round((balance + pnl + Number.EPSILON) * 100) / 100;
      const reservedAfter = Math.max(0, Math.round((reserved - amount + Number.EPSILON) * 100) / 100);
      if (!Number.isFinite(balanceAfter) || balanceAfter < reservedAfter - 1e-8) {
        throw new Error("Settlement would make the remaining reserved wallet funds unavailable.");
      }

      const completedAt = new Date().toISOString();
      const result = pnl > 0 ? "win" : pnl < 0 ? "loss" : "even";
      const ledgerId = "quick_" + item.id;
      const completed = {
        status: "completed",
        result,
        exitPrice,
        pnlUSDT: pnl,
        balanceBefore: balance,
        balanceAfter,
        reservedReleased: amount,
        settlementSource: "server_market_quote",
        completedAt,
        updatedAt: completedAt
      };
      const ledger = {
        uid: trade.uid,
        walletId: wallet.id,
        tradeId: item.id,
        type: "quick_trade_" + result,
        asset: "USDT",
        amount: Math.abs(pnl),
        signedAmount: pnl,
        pnlUSDT: pnl,
        investmentAmount: amount,
        balanceBefore: balance,
        balanceAfter,
        reservedBefore: reserved,
        reservedAfter,
        reservedReleased: amount,
        status: "completed",
        market: trade.asset + "/USDT",
        side: trade.side,
        entryPrice: Number(trade.entryPrice),
        exitPrice,
        rate: trade.rate,
        durationSeconds: trade.durationSeconds,
        settlementSource: "server_market_quote",
        createdAt: completedAt,
        completedAt
      };
      const resultText = result === "win" ? "profit" : result === "loss" ? "loss" : "break-even result";
      const resultAmount = Math.abs(pnl).toFixed(2) + " USDT";

      await commitFirestoreWrites(env, [
        updateFirestoreWrite("wallets", wallet.id, {
          balance: balanceAfter,
          reserved: reservedAfter,
          updatedAt: completedAt
        }, wallet._updateTime),
        updateFirestoreWrite("activeTrades", item.id, completed, trade._updateTime),
        createFirestoreWrite("walletLedger", ledgerId, ledger),
        createFirestoreWrite("tradeLedger", ledgerId, ledger),
        createFirestoreWrite("userActivity", ledgerId + "_activity", {
          uid: trade.uid,
          type: "quick_trade_" + result,
          description: "BIBYT timed trade settled from the recorded market result",
          details: {
            tradeId: item.id,
            market: trade.asset + "/USDT",
            side: trade.side,
            result,
            pnlUSDT: pnl,
            balanceBefore: balance,
            balanceAfter
          },
          createdAt: completedAt
        }),
        createFirestoreWrite("notifications", ledgerId + "_notice", {
          uid: trade.uid,
          title: result === "win" ? "Trade profit settled" : result === "loss" ? "Trade loss settled" : "Trade settled",
          body: "Your " + trade.asset + "/USDT " + trade.side.toUpperCase() +
            " trade completed with a " + resultText + " of " + resultAmount + ".",
          message: "Your updated wallet balance and trade record are available in Wallet activity.",
          type: "trade",
          read: false,
          relatedId: item.id,
          createdAt: completedAt
        })
      ]);
      settled++;
    } catch (error) {
      failed++;
      console.error("BIBYT timed trade settlement failed", item.id, error?.message || error);
    }
  }
  return { scanned: active.length, settled, failed };
}

async function settleDueDemoTrades(env) {
  const active = await queryDocuments(env, "demoActiveTrades", "status", "active", 100);
  let settled = 0, failed = 0;
  for (const item of active) {
    if (!item.uid || Date.parse(item.expiresAt || "") > Date.now()) continue;
    try {
      const trade = await getDocument(env, "demoActiveTrades", item.id);
      if (!trade || trade.status !== "active" || trade.uid !== item.uid ||
          Date.parse(trade.expiresAt || "") > Date.now()) continue;
      const wallet = await getDocument(env, "demoWallets", item.uid);
      if (!wallet || wallet.accountType !== "demo_only") throw new Error("Demo wallet is unavailable.");
      const amount = Number(trade.amount), balance = Number(wallet.balance || 0), reserved = Number(wallet.reserved || 0);
      if (!(amount > 0) || ![amount,balance,reserved].every(Number.isFinite) || reserved + 1e-8 < amount) {
        throw new Error("Demo trade reservation does not match its wallet.");
      }
      const exitPrice = await quickTradeQuote(trade.asset);
      const mode = ["market","win","lose"].includes(trade.outcomeMode) ? trade.outcomeMode : "market";
      const settlement = calculateDemoQuickTradePnl({
        entryPrice: trade.entryPrice, exitPrice, amount, rate: trade.rate,
        side: trade.side, outcomeMode: mode
      });
      const balanceAfter = Math.round((balance + settlement.pnl + Number.EPSILON) * 100) / 100;
      const reservedAfter = Math.max(0, Math.round((reserved - amount + Number.EPSILON) * 100) / 100);
      if (!Number.isFinite(balanceAfter) || balanceAfter < 0) throw new Error("Demo settlement balance is invalid.");
      const completedAt = new Date().toISOString(), ledgerId = "demo_quick_" + item.id;
      const completed = {
        status: "completed", result: settlement.result, exitPrice, pnlUSDT: settlement.pnl,
        signedAmount: settlement.pnl, balanceAfter, outcomeMode: mode, completedAt, updatedAt: completedAt
      };
      const ledger = {
        uid: item.uid, tradeId: item.id, type: "quick_trade_" + settlement.result,
        asset: "DEMO_USDT", amount, signedAmount: settlement.pnl, pnlUSDT: settlement.pnl,
        investmentAmount: amount, balanceBefore: balance, balanceAfter, status: "completed",
        market: trade.asset + "/USDT", side: trade.side, entryPrice: Number(trade.entryPrice),
        exitPrice, rate: trade.rate, durationSeconds: trade.durationSeconds,
        outcomeMode: mode, demoOnly: true, createdAt: completedAt, completedAt
      };
      await commitFirestoreWrites(env, [
        updateFirestoreWrite("demoWallets", wallet.id, { balance: balanceAfter, reserved: reservedAfter, updatedAt: completedAt }, wallet._updateTime),
        updateFirestoreWrite("demoActiveTrades", item.id, completed, trade._updateTime),
        createFirestoreWrite("demoTradeLedger", ledgerId, ledger)
      ]);
      settled++;
    } catch (error) {
      failed++;
      console.error("BIBYT Demo trade settlement failed", item.id, error?.message || error);
    }
  }
  return { scanned: active.length, settled, failed };
}
async function handleDemoQuickTrade(request, env, url, claims) {
  const path = url.pathname.replace(/\/+$/, "");
  const controls = await getDocument(env, "platformSettings", "demoTradeControls");
  if (!controls || controls.scope !== "demo_only" || controls.enabled !== true) {
    const error = new Error("Demo Trading is currently disabled by the platform.");
    error.status = 403;
    throw error;
  }
  let wallet = await getDocument(env, "demoWallets", claims.sub);
  if (!wallet) {
    const now = new Date().toISOString();
    const initial = Number(controls.startingBalanceUsdt || 0);
    if (!Number.isFinite(initial) || initial < 0) throw new Error("Demo funding configuration is invalid.");
    try {
      await commitFirestoreWrites(env, [createFirestoreWrite("demoWallets", claims.sub, {
        uid: claims.sub, asset: "DEMO_USDT", balance: initial, reserved: 0,
        accountType: "demo_only", createdAt: now, updatedAt: now
      })]);
    } catch (_) {}
    wallet = await getDocument(env, "demoWallets", claims.sub);
  }
  if (!wallet || wallet.accountType !== "demo_only") {
    const error = new Error("Demo wallet is initializing. Please retry.");
    error.status = 409;
    throw error;
  }
  if (request.method === "POST") {
    const body = await readBody(request);
    const currentOutcomeMode = ["market","win","lose"].includes(controls.mode) ? controls.mode : "market";
    if (body.expectedOutcomeMode !== currentOutcomeMode) {
      const error = new Error("The Demo outcome setting changed after confirmation. Review the updated outcome and confirm again.");
      error.status = 409;
      throw error;
    }
    const asset = String(body.asset || "").toUpperCase();
    const side = String(body.side || "").toLowerCase();
    const amount = Math.round((Number(body.amount) + Number.EPSILON) * 100) / 100;
    const tier = QUICK_TRADE_TIERS.find(t => amount >= t.min && amount < t.max);
    const requestId = String(body.requestId || "").trim();
    if (!QUICK_TRADE_ASSETS.has(asset) || !["buy","sell"].includes(side) || !Number.isFinite(amount) || !tier ||
        !/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) {
      const error = new Error("Choose a supported market, direction, valid amount and request reference.");
      error.status = 400;
      throw error;
    }
    const id = "demo_qt_" + requestId;
    const prior = await getDocument(env, "demoActiveTrades", id);
    if (prior) {
      if (prior.uid !== claims.sub || prior.asset !== asset || prior.side !== side || Number(prior.amount) !== amount) {
        const error = new Error("This Demo trade reference was already used.");
        error.status = 409;
        throw error;
      }
      return { success: true, trade: { id, ...prior }, alreadyProcessed: true,
        availableUSDT: Math.max(0, Number(wallet.balance || 0) - Number(wallet.reserved || 0)) };
    }
    const available = Number(wallet.balance || 0) - Number(wallet.reserved || 0);
    if (!Number.isFinite(available) || available + 1e-8 < amount) {
      const error = new Error("Your Demo USDT balance is not enough for this trade.");
      error.status = 409;
      throw error;
    }
    const entryPrice = await quickTradeQuote(asset), now = new Date();
    const startedAt = now.toISOString(), expiresAt = new Date(now.getTime() + tier.seconds * 1000).toISOString();
    const mode = ["market","win","lose"].includes(controls.mode) ? controls.mode : "market";
    const trade = {
      uid: claims.sub, asset, market: asset + "/USDT", side, amount, rate: tier.rate,
      planLabel: tier.label, durationSeconds: tier.seconds, entryPrice, outcomeMode: mode,
      status: "active", startedAt, expiresAt, createdAt: startedAt, updatedAt: startedAt,
      demoOnly: true
    };
    const reserved = Math.round((Number(wallet.reserved || 0) + amount + Number.EPSILON) * 100) / 100;
    const reservation = {
      uid: claims.sub, tradeId: id, type: "quick_trade_reservation", asset: "DEMO_USDT",
      amount, signedAmount: 0, balanceAfter: Number(wallet.balance || 0), reservedAfter: reserved,
      status: "reserved", demoOnly: true, description: "Demo funds reserved for timed trade", createdAt: startedAt
    };
    await commitFirestoreWrites(env, [
      updateFirestoreWrite("demoWallets", wallet.id, { reserved, updatedAt: startedAt }, wallet._updateTime),
      createFirestoreWrite("demoActiveTrades", id, trade),
      createFirestoreWrite("demoTradeLedger", id + "_reserve", reservation)
    ]);
    return { success: true, trade: { id, ...trade }, availableUSDT: Math.max(0, Number(wallet.balance || 0) - reserved) };
  }
  if (request.method === "GET") {
    await settleDueDemoTrades(env);
    wallet = await getDocument(env, "demoWallets", claims.sub);
    const [active, recent] = await Promise.all([
      queryDocuments(env, "demoActiveTrades", "uid", claims.sub, 100),
      queryDocuments(env, "demoTradeLedger", "uid", claims.sub, 100)
    ]);
    return {
      success: true, demoOnly: true,
      outcomeMode: ["market","win","lose"].includes(controls.mode) ? controls.mode : "market",
      balanceUSDT: Number(wallet?.balance || 0),
      availableUSDT: Math.max(0, Number(wallet?.balance || 0) - Number(wallet?.reserved || 0)),
      activeTrades: active.filter(t => t.status === "active").sort((a,b) => String(a.expiresAt).localeCompare(String(b.expiresAt))),
      recentTrades: recent.filter(t => String(t.type || "").startsWith("quick_trade_") && t.status === "completed")
        .sort((a,b) => String(b.completedAt || b.createdAt || "").localeCompare(String(a.completedAt || a.createdAt || ""))).slice(0,30)
    };
  }
  const error = new Error("Demo timed trade endpoint not found."); error.status = 404; throw error;
}

async function handleQuickTrade(request, env, url, claims) {
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/wallet/quick-trades" && request.method === "POST") {
    const body = await readBody(request);
    const asset = String(body.asset || "").toUpperCase();
    const side = String(body.side || "").toLowerCase();
    const amount = Math.round((Number(body.amount) + Number.EPSILON) * 100) / 100;
    if (!QUICK_TRADE_ASSETS.has(asset) || !["buy","sell"].includes(side) || !Number.isFinite(amount)) {
      const error = new Error("Choose a supported market, Buy or Sell, and a valid amount."); error.status = 400; throw error;
    }
    const requestId = String(body.requestId || "").trim();
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) {
      const error = new Error("A valid trade request reference is required. Refresh the confirmation and try again."); error.status = 400; throw error;
    }
    const id = "qt_" + requestId;
    const priorTrade = await getDocument(env, "activeTrades", id);
    if (priorTrade) {
      const sameRequest = priorTrade.uid === claims.sub && priorTrade.asset === asset &&
        priorTrade.side === side && Number(priorTrade.amount) === amount &&
        Number(body.expectedRate) === Number(priorTrade.rate) &&
        Number(body.expectedDurationSeconds) === Number(priorTrade.durationSeconds);
      if (!sameRequest) {
        const error = new Error("This trade request reference was already used for a different order."); error.status = 409; throw error;
      }
      const priorWallets = (await queryDocuments(env, "wallets", "uid", claims.sub, 100))
        .filter(wallet => String(wallet.asset || wallet.coin || "").toUpperCase() === "USDT");
      const availableUSDT = priorWallets.length === 1
        ? Math.max(0, Number(priorWallets[0].balance || 0) - Number(priorWallets[0].reserved || 0))
        : null;
      return { success: true, trade: { id, ...priorTrade }, availableUSDT, alreadyProcessed: true };
    }
    const [controls, userControls] = await Promise.all([
      getDocument(env, "platformSettings", "tradeControls"),
      getDocument(env, "userTradeControls", claims.sub)
    ]);
    const tier = quickTradeTiersFromControls(controls).find(item => amount >= item.min && amount < item.max);
    if (!tier) {
      const error = new Error("Trade amount does not match the current BIBYT duration and payout schedule."); error.status = 400; throw error;
    }
    if (Number(body.expectedRate) !== tier.rate || Number(body.expectedDurationSeconds) !== tier.seconds) {
      const error = new Error("The duration or payout schedule changed after you reviewed this trade. Please review the updated terms and confirm again.");
      error.status = 409; throw error;
    }
    const allowed = Array.isArray(controls?.allowedAssets) ? controls.allowedAssets : [...QUICK_TRADE_ASSETS];
    if (!isTradingEnabledByAdmin({ controls, userControls, quickTrade: true }) || !allowed.includes(asset)) {
      const error = new Error("Trading is currently unavailable for this account or market."); error.status = 403; throw error;
    }
    const minOrder = userControls?.minOrderUsdt ?? controls?.minOrderUsdt ?? 1;
    const maxOrder = userControls?.maxOrderUsdt ?? controls?.maxOrderUsdt ?? 100000000;
    if (amount < minOrder || amount > maxOrder) {
      const error = new Error("Trade amount is outside the current account trading limits."); error.status = 400; throw error;
    }
    const wallets = (await queryDocuments(env, "wallets", "uid", claims.sub, 100))
      .filter(w => String(w.asset || w.coin || "").toUpperCase() === "USDT");
    if (wallets.length !== 1) { const error = new Error("A single USDT wallet is required to start a trade."); error.status = 409; throw error; }
    const wallet = wallets[0], balance = Number(wallet.balance || 0), reserved = Number(wallet.reserved || 0);
    if (!Number.isFinite(balance) || balance - reserved + 1e-8 < amount) { const error = new Error("Your available USDT balance is not enough for this trade."); error.status = 409; throw error; }
    const entryPrice = await quickTradeQuote(asset);
    const now = new Date(), startedAt = now.toISOString(), expiresAt = new Date(now.getTime() + tier.seconds * 1000).toISOString();
    const walletUpdate = { balance, reserved: Math.round((reserved + amount + Number.EPSILON) * 100) / 100, updatedAt: startedAt };
    const trade = {
      uid: claims.sub, asset, market: asset + "/USDT", side, amount, rate: tier.rate,
      planLabel: tier.label, durationSeconds: tier.seconds, entryPrice,
      status: "active", startedAt, expiresAt, createdAt: startedAt, updatedAt: startedAt
    };
    const reservationLedger = {
      uid: claims.sub, type: "quick_trade_reservation", asset: "USDT", amount,
      signedAmount: 0, balanceAfter: balance, reservedAfter: walletUpdate.reserved,
      status: "reserved", tradeId: id, description: "USDT reserved for timed BIBYT trade", createdAt: startedAt
    };
    try {
      await commitFirestoreWrites(env, [
        updateFirestoreWrite("wallets", wallet.id, walletUpdate, wallet._updateTime),
        createFirestoreWrite("activeTrades", id, trade),
        createFirestoreWrite("walletLedger", id + "_reserve", reservationLedger),
        createFirestoreWrite("tradeLedger", id + "_reserve", reservationLedger)
      ]);
    } catch (error) {
      const committedTrade = await getDocument(env, "activeTrades", id).catch(() => null);
      if (committedTrade && committedTrade.uid === claims.sub && committedTrade.asset === asset &&
          committedTrade.side === side && Number(committedTrade.amount) === amount) {
        const refreshedWallets = (await queryDocuments(env, "wallets", "uid", claims.sub, 100))
          .filter(item => String(item.asset || item.coin || "").toUpperCase() === "USDT");
        const refreshedAvailable = refreshedWallets.length === 1
          ? Math.max(0, Number(refreshedWallets[0].balance || 0) - Number(refreshedWallets[0].reserved || 0))
          : null;
        return { success: true, trade: { id, ...committedTrade }, availableUSDT: refreshedAvailable, alreadyProcessed: true };
      }
      throw error;
    }
    return { success: true, trade: { id, ...trade }, availableUSDT: Math.round((balance - walletUpdate.reserved + Number.EPSILON) * 100) / 100 };
  }
  if (path === "/wallet/quick-trades" && request.method === "GET") {
    await settleDueQuickTrades(env);
    const [active, recent] = await Promise.all([
      queryDocuments(env, "activeTrades", "uid", claims.sub, 100),
      queryDocuments(env, "tradeLedger", "uid", claims.sub, 100)
    ]);
    const usdtWallets = (await queryDocuments(env, "wallets", "uid", claims.sub, 100))
      .filter(w => String(w.asset || w.coin || "").toUpperCase() === "USDT");
    const availableUSDT = usdtWallets.length === 1
      ? Math.max(0, Number(usdtWallets[0].balance || 0) - Number(usdtWallets[0].reserved || 0))
      : null;
    return {
      success: true, availableUSDT,
      activeTrades: active.filter(t => ["active", "pending_review"].includes(t.status)).sort((a,b) => String(a.expiresAt).localeCompare(String(b.expiresAt))),
      recentTrades: recent.filter(t => String(t.type || "").startsWith("quick_trade_") && t.status === "completed").sort((a,b) => String(b.completedAt || b.createdAt || "").localeCompare(String(a.completedAt || a.createdAt || ""))).slice(0,30)
    };
  }
  const error = new Error("Timed trade endpoint not found."); error.status = 404; throw error;
}

async function handleWalletUser(request, env, url, claims) {
  if (url.pathname.replace(/\/+$/, "") === "/wallet/demo/quick-trades") return handleDemoQuickTrade(request, env, url, claims);
  if (url.pathname.replace(/\/+$/, "") === "/wallet/quick-trades") return handleQuickTrade(request, env, url, claims);
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/wallet/orders" && request.method === "POST") {
    const body = await readBody(request);
    const [storedControls, userControls] = await Promise.all([
      getDocument(env, "platformSettings", "tradeControls"),
      getDocument(env, "userTradeControls", claims.sub)
    ]);
    const controls = {
      ...(storedControls || {}),
      enabled: storedControls?.enabled === true,
      minOrderUsdt: storedControls?.minOrderUsdt ?? 100,
      maxOrderUsdt: storedControls?.maxOrderUsdt ?? 100000,
      allowedAssets: Array.isArray(storedControls?.allowedAssets)
        ? storedControls.allowedAssets : ["BTC","ETH","BNB","SOL","XRP","DOGE","PAXG","XAUT"]
    };
    const order = validateCustomerLimitOrderRequest({ uid: claims.sub, body, controls, userControls });
    const orderDocId = "ord_" + order.id;
    const prior = await getDocument(env, "orders", orderDocId);
    const matchesRequest = record => Boolean(record &&
      record.executionMode === "internal_customer_book" &&
      record.uid === claims.sub && record.clientOrderId === order.id &&
      record.market === order.market && record.side === order.side &&
      String(record.limitPrice) === order.limitPrice &&
      String(record.originalQuantity) === order.originalQuantity);
    if (prior) {
      if (!matchesRequest(prior)) {
        const conflict = new Error("This order reference is already used for a different request. No new reservation was made.");
        conflict.status = 409; throw conflict;
      }
      const matching = await processCustomerOrderMatching(env, orderDocId);
      return {
        success: true, order: { id: orderDocId, ...(matching.order || prior) },
        fills: matching.fills, matchingDeferred: matching.matchingDeferred === true,
        alreadyProcessed: true
      };
    }
    const reservationAsset = order.side === "buy" ? "USDT" : order.baseAsset;
    const wallets = (await queryDocuments(env, "wallets", "uid", claims.sub, 100))
      .filter(item => String(item.asset || item.coin || "").toUpperCase() === reservationAsset);
    if (wallets.length !== 1) {
      const error = new Error(wallets.length
        ? "Duplicate wallet records must be reconciled before placing this order."
        : "A funded " + reservationAsset + " wallet is required before placing this order.");
      error.status = 409; throw error;
    }
    const now = new Date().toISOString();
    const reservationPlan = planCustomerOrderReservation({ order, wallet: wallets[0], now });
    const reservation = reservationPlan.reservation;
    const amount = Number(reservation.amount);
    const { id: clientOrderId, ...orderFields } = order;
    const record = {
      ...orderFields, clientOrderId, status: "open",
      filledQuantity: "0", remainingQuantity: order.originalQuantity,
      reservedAsset: reservation.asset, reservedAmount: reservation.amount,
      executionMode: "internal_customer_book",
      createdAt: now, updatedAt: now
    };
    const ledgerId = orderDocId + "_reserve";
    const ledger = {
      uid: claims.sub, type: "trade_order_reservation", asset: reservation.asset,
      amount, orderId: orderDocId, balanceAfter: reservationPlan.walletUpdate.balance,
      reservedAfter: reservationPlan.walletUpdate.reserved, status: "reserved",
      description: "Funds reserved for BIBYT customer limit order", createdAt: now
    };
    const writes = [
      updateFirestoreWrite("wallets", wallets[0].id, reservationPlan.walletUpdate, reservationPlan.expectedUpdateTime),
      createFirestoreWrite("orders", orderDocId, record),
      createFirestoreWrite("walletLedger", ledgerId, ledger),
      createFirestoreWrite("tradeLedger", ledgerId, { ...ledger, type: "order_reservation" }),
      createFirestoreWrite("userActivity", crypto.randomUUID(), {
        uid: claims.sub, type: "trade_order_placed", description: "Customer limit order placed and funds reserved",
        details: { orderId: orderDocId, market: order.market, side: order.side, limitPrice: order.limitPrice, quantity: order.originalQuantity, reservedAsset: reservation.asset, reservedAmount: reservation.amount },
        createdAt: now
      }),
      createFirestoreWrite("notifications", crypto.randomUUID(), {
        uid: claims.sub, title: "Limit order received",
        body: "Your " + order.side + " limit order for " + order.market + " is now in the customer order book.",
        message: "Funds are reserved while the remaining order is open.",
        type: "trade", read: false, relatedId: orderDocId, createdAt: now
      }),
      createFirestoreWrite("adminAuditLogs", crypto.randomUUID(), {
        actorUid: claims.sub, action: "trade.customer_order_placed", targetId: orderDocId,
        details: { market: order.market, side: order.side, reservedAsset: reservation.asset, reservedAmount: reservation.amount },
        createdAt: now
      })
    ];
    try {
      await commitFirestoreWrites(env, writes);
    } catch (error) {
      const committed = await getDocument(env, "orders", orderDocId).catch(() => null);
      if (committed) {
        if (matchesRequest(committed)) {
          const matching = await processCustomerOrderMatching(env, orderDocId);
          return {
            success: true, order: { id: orderDocId, ...(matching.order || committed) },
            fills: matching.fills, matchingDeferred: matching.matchingDeferred === true,
            alreadyProcessed: true
          };
        }
        const conflict = new Error("This order reference is already used. No additional reservation was made.");
        conflict.status = 409; throw conflict;
      }
      if (error.status === 409 || error.status === 412) {
        const conflict = new Error("Your wallet changed while the order was being placed. Refresh your wallet and try again.");
        conflict.status = 409; throw conflict;
      }
      throw error;
    }
    const matching = await processCustomerOrderMatching(env, orderDocId);
    return {
      success: true, order: { id: orderDocId, ...(matching.order || record) },
      fills: matching.fills, matchingDeferred: matching.matchingDeferred === true
    };
  }
  if (path === "/wallet/orders/cancel" && request.method === "POST") {
    const body = await readBody(request);
    const suppliedId = String(body.orderId || body.clientOrderId || "").trim();
    const orderDocId = suppliedId.startsWith("ord_") ? suppliedId : "ord_" + suppliedId;
    if (!/^ord_[A-Za-z0-9_-]{16,80}$/.test(orderDocId)) {
      const error = new Error("A valid order reference is required.");
      error.status = 400; throw error;
    }
    const order = await getDocument(env, "orders", orderDocId);
    if (!order || order.uid !== claims.sub) {
      const error = new Error("Order not found for this customer.");
      error.status = 404; throw error;
    }
    if (order.executionMode !== "internal_customer_book") {
      const error = new Error("This order is not managed by the BIBYT customer order service.");
      error.status = 409; throw error;
    }
    if (order.status === "cancelled") {
      return { success: true, order: { id: orderDocId, ...order }, alreadyProcessed: true };
    }
    if (!["open", "partially_filled"].includes(order.status) || Number(order.remainingQuantity) <= 0) {
      const error = new Error("Only an open order with remaining quantity can be cancelled.");
      error.status = 409; throw error;
    }
    const reservationAsset = String(order.reservedAsset || (order.side === "buy" ? "USDT" : order.baseAsset || "")).toUpperCase();
    const wallets = (await queryDocuments(env, "wallets", "uid", claims.sub, 100))
      .filter(item => String(item.asset || item.coin || "").toUpperCase() === reservationAsset);
    if (wallets.length !== 1) {
      const error = new Error("The reserved wallet must be reconciled before this order can be cancelled.");
      error.status = 409; throw error;
    }
    const now = new Date().toISOString();
    const cancellationPlan = planCustomerOrderCancellation({ order, wallet: wallets[0], now });
    const released = cancellationPlan.release;
    const cancelledOrder = {
      status: "cancelled", remainingQuantity: "0",
      cancelledRemainingQuantity: String(order.remainingQuantity),
      reservedAmount: "0", cancelledAt: now, updatedAt: now
    };
    const ledgerId = orderDocId + "_cancel";
    const ledger = {
      uid: claims.sub, type: "trade_order_cancel_release", asset: released.asset,
      amount: Number(released.amount), orderId: orderDocId,
      balanceAfter: cancellationPlan.walletUpdate.balance,
      reservedAfter: cancellationPlan.walletUpdate.reserved, status: "released",
      description: "Remaining reserved funds released after order cancellation", createdAt: now
    };
    try {
      await commitFirestoreWrites(env, [
        updateFirestoreWrite("wallets", wallets[0].id, cancellationPlan.walletUpdate, cancellationPlan.expectedUpdateTime),
        updateFirestoreWrite("orders", orderDocId, cancelledOrder, order._updateTime),
        createFirestoreWrite("walletLedger", ledgerId, ledger),
        createFirestoreWrite("tradeLedger", ledgerId, { ...ledger, type: "order_cancel_release" }),
        createFirestoreWrite("userActivity", crypto.randomUUID(), {
          uid: claims.sub, type: "trade_order_cancelled", description: "Customer limit order cancelled; remaining reservation released",
          details: { orderId: orderDocId, asset: released.asset, releasedAmount: released.amount }, createdAt: now
        }),
        createFirestoreWrite("notifications", crypto.randomUUID(), {
          uid: claims.sub, title: "Limit order cancelled",
          body: "Your remaining order reservation has been released to your available balance.",
          message: "No trade was executed by this cancellation.",
          type: "trade", read: false, relatedId: orderDocId, createdAt: now
        }),
        createFirestoreWrite("adminAuditLogs", crypto.randomUUID(), {
          actorUid: claims.sub, action: "trade.customer_order_cancelled", targetId: orderDocId,
          details: { asset: released.asset, releasedAmount: released.amount }, createdAt: now
        })
      ]);
    } catch (error) {
      const latest = await getDocument(env, "orders", orderDocId).catch(() => null);
      if (latest?.status === "cancelled" && latest.uid === claims.sub) {
        return { success: true, order: { id: orderDocId, ...latest }, alreadyProcessed: true };
      }
      if (error.status === 409 || error.status === 412) {
        const conflict = new Error("The order or wallet changed while cancellation was processing. Refresh the order and try again.");
        conflict.status = 409; throw conflict;
      }
      throw error;
    }
    return { success: true, order: { id: orderDocId, ...order, ...cancelledOrder } };
  }
  if (path === "/wallet/orders" && request.method === "GET") {
    const items = await queryDocuments(env, "orders", "uid", claims.sub, 100);
    return { success: true, items: items.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))) };
  }
  if (path === "/wallet/trade-fills" && request.method === "GET") {
    const [buyerFills, sellerFills] = await Promise.all([
      queryDocuments(env, "tradeFills", "buyerUid", claims.sub, 100),
      queryDocuments(env, "tradeFills", "sellerUid", claims.sub, 100)
    ]);
    const unique = new Map([...buyerFills, ...sellerFills].map(fill => [fill.id, fill]));
    const items = [...unique.values()]
      .filter(fill => fill.status === "settled" && (fill.buyerUid === claims.sub || fill.sellerUid === claims.sub))
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
      .slice(0, 100)
      .map(fill => ({
        id: fill.id, market: fill.market,
        side: fill.buyerUid === claims.sub ? "buy" : "sell",
        price: fill.price, quantity: fill.quantity, quoteAmount: fill.quoteAmount,
        status: fill.status, createdAt: fill.createdAt || null
      }));
    return { success: true, items };
  }
  if (path === "/wallet/order-book" && request.method === "GET") {
    const market = String(url.searchParams.get("market") || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{2,15}\/USDT$/.test(market)) {
      const error = new Error("Choose a valid BASE/USDT market."); error.status = 400; throw error;
    }
    const [open, partial] = await Promise.all([
      queryDocuments(env, "orders", "status", "open", 100),
      queryDocuments(env, "orders", "status", "partially_filled", 100)
    ]);
    const byId = new Map([...open, ...partial].map(order => [order.id, order]));
    const items = [...byId.values()].filter(order =>
      order.executionMode === "internal_customer_book" &&
      order.market === market && ["buy", "sell"].includes(order.side) &&
      Number(order.remainingQuantity) > 0
    ).sort((a, b) => {
      const priceA = Number(a.limitPrice), priceB = Number(b.limitPrice);
      if (a.side !== b.side) return a.side === "buy" ? -1 : 1;
      if (priceA !== priceB) return a.side === "buy" ? priceB - priceA : priceA - priceB;
      return String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
    }).slice(0, 100).map(order => ({
      id: order.id, market: order.market, side: order.side,
      limitPrice: order.limitPrice, remainingQuantity: order.remainingQuantity,
      status: order.status, createdAt: order.createdAt || null
    }));
    return { success: true, market, items };
  }
  if (path === "/wallet/trading-status" && request.method === "GET") {
    const [stored, userControls] = await Promise.all([
      getDocument(env, "platformSettings", "tradeControls"),
      getDocument(env, "userTradeControls", claims.sub)
    ]);
    const tradingAllowed = isTradingEnabledByAdmin({ controls: stored, userControls });
    return { success: true, controls: {
      tradingAllowed,
      enabled: tradingAllowed,
      minOrderUsdt: userControls?.minOrderUsdt ?? stored?.minOrderUsdt ?? 100,
      maxOrderUsdt: userControls?.maxOrderUsdt ?? stored?.maxOrderUsdt ?? 100000,
      allowedAssets: Array.isArray(stored?.allowedAssets) ? stored.allowedAssets : ["BTC","ETH","BNB","SOL","XRP","DOGE","PAXG","XAUT"],
      executionMode: "customer_orders",
      quickTradesEnabled: stored?.quickTradesEnabled === true,
      durationPayoutTiers: quickTradeTiersFromControls(stored).map(({ min, max, rate, seconds, label }) => ({ min, max, rate, seconds, label })),
      updatedAt: stored?.updatedAt || null
    } };
  }
  if (path === "/wallet/account" && request.method === "GET") {
    const [profile, wallets, walletRequests, walletLedger] = await Promise.all([
      getDocument(env, "users", claims.sub),
      queryDocuments(env, "wallets", "uid", claims.sub, 100),
      queryDocuments(env, "walletRequests", "uid", claims.sub, 100),
      queryDocuments(env, "walletLedger", "uid", claims.sub, 100)
    ]);
    return {
      success: true,
      user: {
        ...(profile || {}),
        uid: claims.sub,
        email: claims.email || profile?.email || null,
        displayName: claims.name || profile?.displayName || null
      },
      wallets,
      requests: walletRequests.sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))),
      transactions: walletLedger.sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    };
  }
  if (path === "/wallet/conversion-quote" && request.method === "GET") {
    const quote = await getWalletConversionQuote(
      url.searchParams.get("fromAsset"), url.searchParams.get("toAsset"), url.searchParams.get("amount")
    );
    return { success: true, quote };
  }
  if (path === "/wallet/conversions" && request.method === "POST") {
    const body = await readBody(request);
    const fromAsset = String(body.fromAsset || "").trim().toUpperCase();
    const toAsset = String(body.toAsset || "").trim().toUpperCase();
    const amountText = String(body.amount ?? "").trim();
    const conversionId = String(body.conversionId || "").trim();
    if (!/^[A-Z0-9]{2,15}$/.test(fromAsset) || !/^[A-Z0-9]{2,15}$/.test(toAsset) || fromAsset === toAsset) {
      const error = new Error("Choose two different valid assets."); error.status = 400; throw error;
    }
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(conversionId)) {
      const error = new Error("Invalid conversion reference. Refresh the form and try again."); error.status = 400; throw error;
    }
    const fromDecimals = assetDecimals(fromAsset);
    const toDecimals = assetDecimals(toAsset);
    const inputUnits = decimalAmountToUnits(amountText, fromDecimals);
    if (inputUnits <= 0n || inputUnits > BigInt(Number.MAX_SAFE_INTEGER)) {
      const error = new Error("Enter a valid positive conversion amount."); error.status = 400; throw error;
    }
    const conversionDocId = "cv_" + conversionId;
    const prior = await getDocument(env, "walletConversions", conversionDocId);
    if (prior) {
      const same = prior.uid === claims.sub && prior.fromAsset === fromAsset && prior.toAsset === toAsset &&
        decimalAmountToUnits(String(prior.fromAmount), fromDecimals) === inputUnits;
      if (!same) { const error = new Error("This conversion reference is already used for another request."); error.status = 409; throw error; }
      return { success: true, conversion: { id: conversionDocId, ...prior }, alreadyProcessed: true };
    }
    const [sourceWallets, destinationWallets, quote] = await Promise.all([
      queryDocuments(env, "wallets", "uid", claims.sub, 100),
      queryDocuments(env, "wallets", "uid", claims.sub, 100),
      getWalletConversionQuote(fromAsset, toAsset, amountText)
    ]);
    const sourceMatches = sourceWallets.filter(item => String(item.asset || item.coin || "").toUpperCase() === fromAsset);
    const destinationMatches = destinationWallets.filter(item => String(item.asset || item.coin || "").toUpperCase() === toAsset);
    if (sourceMatches.length !== 1) {
      const error = new Error(sourceMatches.length ? "Your source wallet records need reconciliation before conversion." : "You do not have a wallet for the source asset.");
      error.status = 409; throw error;
    }
    if (destinationMatches.length > 1) { const error = new Error("Your destination wallet records need reconciliation. No conversion was made."); error.status = 409; throw error; }
    const sourceWallet = sourceMatches[0], destinationWallet = destinationMatches[0] || null;
    if ([sourceWallet, destinationWallet].filter(Boolean).some(wallet => wallet.available !== undefined || wallet.total !== undefined)) {
      const error = new Error("A wallet uses legacy balance fields and must be reconciled before conversion."); error.status = 409; throw error;
    }
    const sourceBalance = decimalAmountToUnits(String(sourceWallet.balance ?? "0"), fromDecimals);
    const sourceReserved = decimalAmountToUnits(String(sourceWallet.reserved ?? "0"), fromDecimals);
    if (sourceReserved > sourceBalance || sourceBalance - sourceReserved < inputUnits) {
      const error = new Error("Insufficient available " + fromAsset + " balance."); error.status = 409; throw error;
    }
    const outputText = quote.toAmount.toFixed(toDecimals);
    const outputUnits = decimalAmountToUnits(outputText, toDecimals);
    const destinationBalance = decimalAmountToUnits(String(destinationWallet?.balance ?? "0"), toDecimals);
    const destinationReserved = decimalAmountToUnits(String(destinationWallet?.reserved ?? "0"), toDecimals);
    if (destinationReserved > destinationBalance) {
      const error = new Error("Your destination wallet has an invalid reserved balance and needs reconciliation."); error.status = 409; throw error;
    }
    const sourceNext = sourceBalance - inputUnits, destinationNext = destinationBalance + outputUnits;
    if (sourceNext > BigInt(Number.MAX_SAFE_INTEGER) || destinationNext > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Wallet balance exceeds the safe accounting limit.");
    const amount = Number(inputUnits) / (10 ** fromDecimals);
    const received = Number(outputUnits) / (10 ** toDecimals);
    const sourceAfter = Number(sourceNext) / (10 ** fromDecimals);
    const destinationAfter = Number(destinationNext) / (10 ** toDecimals);
    const destinationWalletId = destinationWallet?.id || claims.sub + "_" + toAsset;
    const now = new Date().toISOString();
    const conversion = {
      uid: claims.sub, type: "conversion", fromAsset, toAsset,
      fromAmount: amount, toAmount: received, rate: quote.rate,
      fromPriceUsdt: quote.fromPriceUsdt, toPriceUsdt: quote.toPriceUsdt,
      quoteSource: quote.source, status: "completed", settlementType: "internal_ledger",
      sourceBalanceAfter: sourceAfter, destinationBalanceAfter: destinationAfter,
      createdAt: now, updatedAt: now
    };
    const writes = [
      updateFirestoreWrite("wallets", sourceWallet.id, {
        uid: claims.sub, asset: fromAsset, balance: sourceAfter,
        reserved: Number(sourceReserved) / (10 ** fromDecimals), updatedAt: now
      }, sourceWallet._updateTime),
      destinationWallet
        ? updateFirestoreWrite("wallets", destinationWallet.id, {
            uid: claims.sub, asset: toAsset, balance: destinationAfter,
            reserved: Number(destinationReserved) / (10 ** toDecimals), updatedAt: now
          }, destinationWallet._updateTime)
        : createFirestoreWrite("wallets", destinationWalletId, {
            uid: claims.sub, asset: toAsset, balance: destinationAfter, reserved: 0, updatedAt: now
          }),
      createFirestoreWrite("walletConversions", conversionDocId, conversion),
      createFirestoreWrite("walletLedger", conversionDocId + "_out", {
        uid: claims.sub, walletId: sourceWallet.id, type: "conversion_sent",
        asset: fromAsset, amount, signedAmount: -amount, balanceAfter: sourceAfter,
        conversionId: conversionDocId, counterpartyAsset: toAsset, counterpartyAmount: received,
        status: "completed", settlementType: "internal_ledger", createdAt: now
      }),
      createFirestoreWrite("walletLedger", conversionDocId + "_in", {
        uid: claims.sub, walletId: destinationWalletId, type: "conversion_received",
        asset: toAsset, amount: received, signedAmount: received, balanceAfter: destinationAfter,
        conversionId: conversionDocId, counterpartyAsset: fromAsset, counterpartyAmount: amount,
        status: "completed", settlementType: "internal_ledger", createdAt: now
      }),
      createFirestoreWrite("notifications", crypto.randomUUID(), {
        uid: claims.sub, title: "Conversion completed",
        body: amountText + " " + fromAsset + " converted to " + outputText + " " + toAsset + ".",
        message: "Your internal BIBYT conversion was completed.", type: "wallet",
        read: false, relatedId: conversionDocId, createdAt: now
      }),
      createFirestoreWrite("adminAuditLogs", crypto.randomUUID(), {
        actorUid: claims.sub, action: "wallet.conversion_completed", targetId: conversionDocId,
        details: { uid: claims.sub, fromAsset, toAsset, fromAmount: amount, toAmount: received, rate: quote.rate },
        createdAt: now
      })
    ];
    try {
      await commitFirestoreWrites(env, writes);
    } catch (error) {
      const committed = await getDocument(env, "walletConversions", conversionDocId).catch(() => null);
      if (committed && committed.uid === claims.sub) return { success: true, conversion: { id: conversionDocId, ...committed }, alreadyProcessed: true };
      if (error.status === 409 || error.status === 412) {
        const conflict = new Error("Your wallet changed while conversion was processing. Refresh balances and try again.");
        conflict.status = 409; throw conflict;
      }
      throw error;
    }
    return { success: true, conversion: { id: conversionDocId, ...conversion } };
  }
  if (path === "/wallet/deposit-requests" && request.method === "GET") {
    const items = await queryDocuments(env, "walletRequests", "uid", claims.sub, 100, "createdAt");
    return { success: true, items: items.filter(item => item.type === "deposit")
      .sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))) };
  }
  if (path === "/wallet/deposit-requests" && request.method === "POST") {
    // Receipt JPEGs are base64-encoded in this request and capped separately below.
    const body = await readBody(request, 900000);
    const asset = String(body.asset || "").trim().toUpperCase();
    const network = String(body.network || "").trim();
    const amount = String(body.amount ?? "").trim();
    const submittedTxid = String(body.txid || body.transactionId || "").trim();
    // Solana signatures are base58 and case-sensitive; never lowercase them.
    const txid = /solana/i.test(network) || normalizedNetwork(network) === "SOL" ? submittedTxid : submittedTxid.toLowerCase();
    const receiptImage = String(body.receiptImage || "");
    const receiptFileName = String(body.receiptFileName || "Payment screenshot").trim().slice(0, 120);
    if (!asset || !network || !amount || !txid) throw new Error("Asset, network, amount and transaction ID are required.");
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(receiptImage) || receiptImage.length > 760000) {
      throw new Error("Attach a valid compressed JPEG payment screenshot (maximum 760 KB).");
    }
    if (!isDepositVerificationSupported(asset, network, env)) {
      const error = new Error("This asset and network do not yet have an active blockchain verification adapter. No deposit request was created.");
      error.status = 409;
      throw error;
    }
    const configured = (await listDocuments(env, "depositAddresses", 100)).find(item =>
      item.enabled === true &&
      String(item.asset || "").toUpperCase() === asset &&
      String(item.network || "").trim().toLowerCase() === network.toLowerCase()
    );
    if (!configured?.address) {
      const error = new Error("There is no active deposit address for this asset and network.");
      error.status = 409;
      throw error;
    }
    // Shared Trust Wallet addresses are supported only as admin-reviewed claims.
    // The chain proves payment to BIBYT's address, not the identity of the sender.
    // Customer ownership must be independently confirmed by an administrator
    // before the wallet can be credited.
    const assignedUid = String(configured.uid || configured.customerUid || "").trim();
    if (assignedUid && assignedUid !== claims.sub) {
      const error = new Error("This receiving address is assigned to another customer.");
      error.status = 409;
      throw error;
    }
    const verification = await verifyStoredDeposit(env, {
      asset, network: configured.network, amount, txid, depositAddress: configured.address
    });
    const now = new Date().toISOString();
    const txKey = await sha256Hex(normalizedNetwork(network) + ":" + txid);
    const requestId = "dep_" + txKey.slice(0, 48);
    const record = {
      uid: claims.sub, type: "deposit", asset, network: configured.network,
      amount, txid, depositAddress: configured.address,
      receiptImage, receiptFileName,
      addressMode: assignedUid ? "customer_assigned" : "shared",
      attributionStatus: assignedUid ? "address_assigned" : "requires_admin_confirmation",
      status: "pending", chainStatus: verification.status,
      confirmations: verification.confirmations,
      requiredConfirmations: verification.requiredConfirmations,
      blockNumber: verification.blockNumber,
      createdAt: now, updatedAt: now
    };
    try {
      await commitFirestoreWrites(env, [
        createFirestoreWrite("walletRequests", requestId, record),
        createFirestoreWrite("depositTxIndex", txKey, {
          uid: claims.sub, requestId, txid, network: configured.network, createdAt: now
        })
      ]);
    } catch (error) {
      const duplicate = await getDocument(env, "depositTxIndex", txKey).catch(() => null);
      if (duplicate) {
        const conflict = new Error("This transaction ID has already been submitted.");
        conflict.status = 409;
        throw conflict;
      }
      throw error;
    }
    await createUserActivity(env, claims.sub, "deposit_submitted", "A deposit transaction was submitted for verification", {
      requestId, asset, network: configured.network, amount
    }).catch(() => null);
    return { success: true, request: { id: requestId, ...record } };
  }
  if (path === "/wallet/internal-transfers" && request.method === "POST") {
    const body = await readBody(request);
    const recipientInput = String(body.recipient || body.recipientEmail || body.recipientUid || "").trim();
    const asset = String(body.asset || "").trim().toUpperCase();
    const amountText = String(body.amount ?? "").trim();
    const transferId = String(body.transferId || "").trim();
    if (!recipientInput || recipientInput.length > 254) throw new Error("Enter the recipient's BIBYT email or account ID.");
    if (!/^[A-Z0-9]{2,15}$/.test(asset)) throw new Error("Choose a valid asset.");
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(transferId)) throw new Error("Invalid transfer reference. Please try again.");
    const decimals = assetDecimals(asset);
    const amountUnits = decimalAmountToUnits(amountText, decimals);
    if (amountUnits <= 0n || amountUnits > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Enter a valid positive amount.");

    const transferDocId = "tr_" + transferId;
    const normalizedInput = recipientInput.toLowerCase();
    const matchesTransferRequest = record => {
      try {
        return record?.senderUid === claims.sub &&
          String(record.asset || "").toUpperCase() === asset &&
          decimalAmountToUnits(String(record.amount ?? ""), decimals) === amountUnits &&
          (record.recipientUid === recipientInput ||
            String(record.recipientEmail || "").trim().toLowerCase() === normalizedInput);
      } catch { return false; }
    };
    const prior = await getDocument(env, "walletTransfers", transferDocId);
    if (prior) {
      if (!matchesTransferRequest(prior)) {
        const e = new Error("Transfer reference is already used for a different request. Refresh the form before sending."); e.status = 409; throw e;
      }
      return { success: true, transfer: { id: transferDocId, ...prior }, alreadyProcessed: true };
    }

    const lookupToken = await getGoogleAccessToken(env);
    const lookupBody = recipientInput.includes("@")
      ? { email: [recipientInput] }
      : { localId: [recipientInput] };
    const lookupResponse = await fetch(IDENTITY_ROOT + "/accounts:lookup", {
      method: "POST",
      headers: { Authorization: "Bearer " + lookupToken, "Content-Type": "application/json" },
      body: JSON.stringify(lookupBody)
    });
    const lookupData = await lookupResponse.json().catch(() => ({}));
    if (!lookupResponse.ok) throw new Error(lookupData.error?.message || "Firebase customer lookup failed.");
    const matches = (lookupData.users || []).map(user => ({
      uid: user.localId, email: user.email || null, disabled: user.disabled === true
    }));
    if (matches.length !== 1 || matches[0].disabled) {
      const e = new Error("No active BIBYT customer matches that email or account ID."); e.status = 404; throw e;
    }
    const recipient = matches[0];
    if (recipient.uid === claims.sub) { const e = new Error("You cannot send funds to your own account."); e.status = 409; throw e; }
    // An active Firebase Auth account alone is not sufficient: the recipient
    // must also have a BIBYT customer profile before a wallet can be credited.
    const recipientProfile = await getDocument(env, "users", recipient.uid);
    if (!recipientProfile) {
      const e = new Error("That account is not registered as a BIBYT customer. No funds were moved.");
      e.status = 404; throw e;
    }

    const [senderWallets, recipientWallets] = await Promise.all([
      queryDocuments(env, "wallets", "uid", claims.sub, 100),
      queryDocuments(env, "wallets", "uid", recipient.uid, 100)
    ]);
    const senderMatches = senderWallets.filter(item => String(item.asset || item.coin || "").toUpperCase() === asset);
    const recipientMatches = recipientWallets.filter(item => String(item.asset || item.coin || "").toUpperCase() === asset);
    if (senderMatches.length !== 1) {
      const e = new Error(senderMatches.length ? "Your wallet records need reconciliation before sending." : "You do not have a wallet for this asset."); e.status = 409; throw e;
    }
    if (recipientMatches.length > 1) { const e = new Error("The recipient's wallet records need reconciliation. No funds were moved."); e.status = 409; throw e; }
    const senderWallet = senderMatches[0], recipientWallet = recipientMatches[0] || null;
    if ([senderWallet, recipientWallet].filter(Boolean).some(wallet => wallet.available !== undefined || wallet.total !== undefined)) {
      const e = new Error("A wallet uses legacy balance fields and must be reconciled before transfers."); e.status = 409; throw e;
    }
    const senderBalance = decimalAmountToUnits(String(senderWallet.balance ?? "0"), decimals);
    const senderReserved = decimalAmountToUnits(String(senderWallet.reserved ?? "0"), decimals);
    if (senderBalance - senderReserved < amountUnits) { const e = new Error("Insufficient available balance."); e.status = 409; throw e; }

    const recipientBalance = decimalAmountToUnits(String(recipientWallet?.balance ?? "0"), decimals);
    const recipientReserved = decimalAmountToUnits(String(recipientWallet?.reserved ?? "0"), decimals);
    if (recipientReserved > recipientBalance) {
      const e = new Error("The recipient's reserved balance exceeds the recorded balance. No funds were moved; wallet reconciliation is required.");
      e.status = 409; throw e;
    }
    const senderNext = senderBalance - amountUnits;
    const recipientNext = recipientBalance + amountUnits;
    if (senderNext > BigInt(Number.MAX_SAFE_INTEGER) || recipientNext > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Wallet balance exceeds the safe accounting limit.");
    const now = new Date().toISOString();
    const amount = Number(amountUnits) / (10 ** decimals);
    const senderBalanceAfter = Number(senderNext) / (10 ** decimals);
    const recipientBalanceAfter = Number(recipientNext) / (10 ** decimals);
    const recipientWalletId = recipientWallet?.id || recipient.uid + "_" + asset;
    const transfer = {
      senderUid: claims.sub, senderEmail: claims.email || null,
      recipientUid: recipient.uid, recipientEmail: recipient.email || null,
      asset, amount, status: "completed", type: "internal_transfer", settlementType: "internal_ledger",
      senderBalanceAfter, recipientBalanceAfter, createdAt: now, updatedAt: now
    };
    const senderLedger = {
      uid: claims.sub, walletId: senderWallet.id, type: "internal_transfer_sent",
      asset, amount, signedAmount: -amount, balanceAfter: senderBalanceAfter,
      transferId: transferDocId, counterpartyUid: recipient.uid,
      counterpartyEmail: recipient.email || null, status: "completed", settlementType: "internal_ledger", createdAt: now
    };
    const recipientLedger = {
      uid: recipient.uid, walletId: recipientWalletId, type: "internal_transfer_received",
      asset, amount, signedAmount: amount, balanceAfter: recipientBalanceAfter,
      transferId: transferDocId, counterpartyUid: claims.sub,
      counterpartyEmail: claims.email || null, status: "completed", settlementType: "internal_ledger", createdAt: now
    };
    const writes = [
      updateFirestoreWrite("wallets", senderWallet.id, {
        uid: claims.sub, asset, balance: senderBalanceAfter,
        reserved: Number(senderReserved) / (10 ** decimals), updatedAt: now
      }, senderWallet._updateTime),
      recipientWallet
        ? updateFirestoreWrite("wallets", recipientWallet.id, {
            uid: recipient.uid, asset, balance: recipientBalanceAfter,
            reserved: Number(recipientReserved) / (10 ** decimals), updatedAt: now
          }, recipientWallet._updateTime)
        : createFirestoreWrite("wallets", recipientWalletId, {
            uid: recipient.uid, asset, balance: recipientBalanceAfter, reserved: 0, updatedAt: now
          }),
      createFirestoreWrite("walletTransfers", transferDocId, transfer),
      createFirestoreWrite("walletLedger", transferDocId + "_s", senderLedger),
      createFirestoreWrite("walletLedger", transferDocId + "_r", recipientLedger),
      createFirestoreWrite("notifications", crypto.randomUUID(), {
        uid: claims.sub, title: "Transfer sent", body: amountText + " " + asset + " sent to " + (recipient.email || "a BIBYT customer") + ".",
        message: "Your internal transfer was completed.", type: "wallet", read: false, relatedId: transferDocId, createdAt: now
      }),
      createFirestoreWrite("notifications", crypto.randomUUID(), {
        uid: recipient.uid, title: "Funds received", body: amountText + " " + asset + " received from " + (claims.email || "a BIBYT customer") + ".",
        message: "An internal BIBYT transfer was credited to your wallet.", type: "wallet", read: false, relatedId: transferDocId, createdAt: now
      }),
      createFirestoreWrite("userActivity", crypto.randomUUID(), {
        uid: claims.sub, type: "internal_transfer_sent", description: "Internal BIBYT transfer sent",
        details: { transferId: transferDocId, recipientUid: recipient.uid, asset, amount }, createdAt: now
      }),
      createFirestoreWrite("userActivity", crypto.randomUUID(), {
        uid: recipient.uid, type: "internal_transfer_received", description: "Internal BIBYT transfer received",
        details: { transferId: transferDocId, senderUid: claims.sub, asset, amount }, createdAt: now
      }),
      createFirestoreWrite("adminAuditLogs", crypto.randomUUID(), {
        actorUid: claims.sub, action: "wallet.internal_transfer_completed", targetId: transferDocId,
        details: { senderUid: claims.sub, recipientUid: recipient.uid, asset, amount }, createdAt: now
      })
    ];
    try {
      await commitFirestoreWrites(env, writes);
    } catch (error) {
      const committed = await getDocument(env, "walletTransfers", transferDocId).catch(() => null);
      if (committed) {
        if (matchesTransferRequest(committed)) return { success: true, transfer: { id: transferDocId, ...committed }, alreadyProcessed: true };
        const conflict = new Error("Transfer reference is already used for a different request. No additional funds were moved.");
        conflict.status = 409; throw conflict;
      }
      if (error.status === 409 || error.status === 412) {
        const conflict = new Error("A wallet changed while this transfer was being processed. Refresh your wallet and try again.");
        conflict.status = 409; throw conflict;
      }
      throw error;
    }
    return { success: true, transfer: { id: transferDocId, ...transfer } };
  }
  if (path === "/wallet/withdrawal-requests" && request.method === "POST") {
    const body = await readBody(request);
    const asset = String(body.asset || "").trim().toUpperCase();
    const network = String(body.network || "").trim();
    const address = String(body.destinationAddress || body.address || "").trim();
    const amountText = String(body.amount ?? "").trim();
    if (!/^[A-Z0-9]{2,15}$/.test(asset)) throw new Error("Choose a valid asset.");
    if (!/^[A-Za-z0-9][A-Za-z0-9 .()/_-]{1,39}$/.test(network)) throw new Error("Enter a valid withdrawal network.");
    if (address.length < 12 || address.length > 200 || /\s/.test(address) || !/^[A-Za-z0-9:_-]+$/.test(address)) throw new Error("Enter a valid destination address.");
    const decimals = assetDecimals(asset);
    const amountUnits = decimalAmountToUnits(amountText, decimals);
    if (amountUnits <= 0n || amountUnits > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Enter a valid positive amount.");
    const wallets = (await queryDocuments(env, "wallets", "uid", claims.sub, 100)).filter(item => String(item.asset || item.coin || "").toUpperCase() === asset);
    if (wallets.length !== 1) { const e = new Error(wallets.length ? "Wallet records need reconciliation before withdrawal." : "No wallet balance exists for this asset."); e.status = 409; throw e; }
    const wallet = wallets[0];
    if (wallet.available !== undefined || wallet.total !== undefined) { const e = new Error("This wallet uses legacy balance fields and must be reconciled before withdrawal."); e.status = 409; throw e; }
    const balanceUnits = decimalAmountToUnits(String(wallet.balance ?? "0"), decimals);
    const reservedUnits = decimalAmountToUnits(String(wallet.reserved ?? "0"), decimals);
    if (balanceUnits - reservedUnits < amountUnits) { const e = new Error("Insufficient available balance."); e.status = 409; throw e; }
    const now = new Date().toISOString();
    const requestId = "wd_" + crypto.randomUUID().replace(/-/g, "");
    const amount = Number(amountUnits) / (10 ** decimals);
    const walletUpdate = { uid: claims.sub, asset, balance: Number(balanceUnits) / (10 ** decimals), reserved: Number(reservedUnits + amountUnits) / (10 ** decimals), updatedAt: now };
    const record = { uid: claims.sub, type: "withdrawal", asset, amount: amountText, network, destinationAddress: address, status: "pending", reserved: true, createdAt: now, updatedAt: now };
    await commitFirestoreWrites(env, [
      updateFirestoreWrite("wallets", wallet.id, walletUpdate, wallet._updateTime),
      createFirestoreWrite("walletRequests", requestId, record),
      createFirestoreWrite("userActivity", crypto.randomUUID(), { uid: claims.sub, type: "withdrawal_requested", description: "Withdrawal request submitted; funds reserved pending administrator review", details: { requestId, asset, amount }, createdAt: now }),
      createFirestoreWrite("notifications", crypto.randomUUID(), { uid: claims.sub, title: "Withdrawal pending review", body: "Your withdrawal is pending review.", message: "Your withdrawal is pending review.", type: "wallet", read: false, relatedId: requestId, createdAt: now })
    ]);
    return { success: true, request: { id: requestId, ...record } };
  }
  const error = new Error("Wallet endpoint not found");
  error.status = 404;
  throw error;
}
async function requireUser(request) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) { const e = new Error("Please sign in to continue."); e.status = 401; throw e; }
  return verifyFirebaseToken(match[1]);
}
async function createUserNotification(env, uid, title, message, relatedId) {
  return createDocument(env, "notifications", {
    uid, title, body: message, message, type: "support", read: false,
    relatedId: relatedId || "", createdAt: new Date().toISOString()
  });
}
async function createUserActivity(env, uid, type, description, details = {}) {
  if (!uid) return null;
  return createDocument(env, "userActivity", {
    uid, type, description: String(description || "").slice(0, 240),
    details, createdAt: new Date().toISOString()
  });
}
function isSupportGreeting(value) {
  return /^(hi|hey|hello|good morning|good afternoon|good evening)[!.?,\s]*$/i.test(String(value || "").trim());
}
async function createSupportGreetingIfNeeded(env, thread, incomingMessage) {
  if (!thread || !isSupportGreeting(incomingMessage)) return null;
  const messages = (await listDocuments(env, "supportMessages", 1000)).filter(item => item.threadId === thread.id);
  if (messages.some(item => item.senderRole === "admin" || item.senderRole === "support")) return null;
  const now = new Date().toISOString();
  const greeting = "Hey! What can I help you with today?";
  const saved = await createDocument(env, "supportMessages", {
    threadId: thread.id, uid: thread.uid, senderUid: "support-system",
    senderRole: "admin", message: greeting, createdAt: now, edited: false, automated: true
  });
  await patchDocument(env, "supportThreads", thread.id, {
    updatedAt: now, lastMessage: greeting, lastSender: "admin",
    unreadByAdmin: false, unreadByUser: true
  });
  return saved;
}

const SUPPORT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
const SUPPORT_ATTACHMENT_TYPES = new Set(["image/jpeg","image/png","image/gif","image/webp","application/pdf","text/plain"]);
function safeSupportFilename(name) {
  return String(name || "attachment").replaceAll("/", "_").replaceAll("\\", "_").replace(/[\r\n\0]/g, "_").replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0,120) || "attachment";
}
async function supportAttachmentUpload(request, env, thread, senderUid, senderRole) {
  if (!env.SUPPORT_ATTACHMENTS) { const e=new Error("Support file storage is not configured"); e.status=503; throw e; }
  const form=await request.formData();
  const file=form.get("file");
  if (!file || typeof file.arrayBuffer!=="function") throw new Error("Choose a file to attach");
  if (!file.size || file.size>SUPPORT_ATTACHMENT_MAX_BYTES) { const e=new Error("Files must be between 1 byte and 10 MB"); e.status=413; throw e; }
  const type=String(file.type||"application/octet-stream").toLowerCase();
  if (!SUPPORT_ATTACHMENT_TYPES.has(type)) { const e=new Error("Allowed files: JPG, PNG, GIF, WEBP, PDF, or TXT"); e.status=415; throw e; }
  const filename=safeSupportFilename(file.name);
  const id=crypto.randomUUID();
  const key="support/"+thread.id+"/"+id;
  await env.SUPPORT_ATTACHMENTS.put(key, await file.arrayBuffer(), {httpMetadata:{contentType:type,cacheControl:"private, no-store"},customMetadata:{filename,uploadedBy:senderUid}});
  const now=new Date().toISOString();
  const attachment={id,filename,contentType:type,size:file.size};
  const saved=await createDocument(env,"supportMessages",{threadId:thread.id,uid:senderUid,senderUid,senderRole,message:"📎 "+filename,attachment:{...attachment,objectKey:key},createdAt:now,edited:false});
  await patchDocument(env,"supportThreads",thread.id,{updatedAt:now,lastMessage:"📎 "+filename,lastSender:senderRole,unreadByAdmin:senderRole==="user",unreadByUser:senderRole==="admin"});
  return {success:true,message:{...saved,attachment}};
}
async function supportAttachmentDownload(env, threadId, messageId, authorizedUid, isAdmin, origin) {
  const thread=await getDocument(env,"supportThreads",threadId);
  if(!thread || (!isAdmin && thread.uid!==authorizedUid)) { const e=new Error("Attachment not found"); e.status=404; throw e; }
  const message=await getDocument(env,"supportMessages",messageId);
  if(!message || message.threadId!==threadId || !message.attachment?.objectKey) { const e=new Error("Attachment not found"); e.status=404; throw e; }
  const object=await env.SUPPORT_ATTACHMENTS.get(message.attachment.objectKey);
  if(!object) { const e=new Error("Attachment not found"); e.status=404; throw e; }
  const headers=new Headers({"Access-Control-Allow-Origin":origin,"Vary":"Origin","Content-Type":message.attachment.contentType||"application/octet-stream","Content-Disposition":'inline; filename="'+safeSupportFilename(message.attachment.filename)+'"',"X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store"});
  return new Response(object.body,{status:200,headers});
}
async function handleSupportUser(request, env, url, claims) {
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/support/activity" && request.method === "GET") { const threads=await listDocuments(env,"supportThreads",1000), now=Date.now(), online=new Set(), typing=new Set(); for(const t of threads){const seen=Date.parse(t.userLastSeen||"");if(!t.uid||!Number.isFinite(seen))continue;if(t.userOnline===true&&now-seen<45000)online.add(t.uid);if(t.userTyping===true&&now-seen<8000)typing.add(t.uid);} return {success:true,onlineCount:online.size,typingCount:typing.size}; }
  const presenceMatch = path.match(/^\/support\/threads\/([^/]+)\/presence$/);
  if (presenceMatch && request.method === "POST") {
    const id = decodeURIComponent(presenceMatch[1]);
    const thread = await getDocument(env, "supportThreads", id);
    const body = await readBody(request), now = new Date().toISOString();
    const update = buildCustomerPresenceUpdate(thread, claims.sub, body, now);
    if (!update) { const e = new Error("Support conversation not found"); e.status = 404; throw e; }
    await patchDocument(env, "supportThreads", id, update);
    return { success:true, online:update.userOnline, typing:update.userTyping, lastSeen:now };
  }
  if (path === "/support/threads" && request.method === "GET") {
    const items = await listDocuments(env, "supportThreads", 200);
    return { success: true, items: items.filter(item => item.uid === claims.sub).sort((a,b) => String(b.updatedAt||"").localeCompare(String(a.updatedAt||""))) };
  }
  if (path === "/support/threads" && request.method === "POST") {
    const body = await readBody(request);
    const subject = String(body.subject || "Customer support").trim().slice(0,120);
    const message = String(body.message || "").trim().slice(0,4000);
    if (!message) throw new Error("Enter a message for BIBYT Support");
    const now = new Date().toISOString();
    const thread = await createDocument(env, "supportThreads", {
      uid: claims.sub, subject, status: "open", createdAt: now, updatedAt: now,
      lastMessage: message.slice(0,240), lastSender: "user", unreadByAdmin: true, unreadByUser: false
    });
    await createDocument(env, "supportMessages", {
      threadId: thread.id, uid: claims.sub, senderUid: claims.sub,
      senderRole: "user", message, createdAt: now, edited: false
    });
    await createSupportGreetingIfNeeded(env, thread, message);
    await createUserActivity(env, claims.sub, "support_message", "You opened a support conversation", { threadId:thread.id });
    return { success: true, thread };
  }
  const readMatch = path.match(/^\/support\/threads\/([^/]+)\/read$/);
  if (readMatch && request.method === "POST") {
    const id=decodeURIComponent(readMatch[1]), thread=await getDocument(env,"supportThreads",decodeURIComponent(readMatch[1]));
    if(!thread||thread.uid!==claims.sub){const e=new Error("Support conversation not found");e.status=404;throw e;}
    await patchDocument(env,"supportThreads",id,{unreadByUser:false});
    return {success:true,read:true};
  }
  const match = path.match(/^\/support\/threads\/([^/]+)(?:\/messages)?$/);
  if (match && request.method === "GET") {
    const id = decodeURIComponent(match[1]);
    const thread = await getDocument(env, "supportThreads", id);
    if (!thread || thread.uid !== claims.sub) { const e = new Error("Support conversation not found"); e.status = 404; throw e; }
    const messages = (await listDocuments(env, "supportMessages", 500)).filter(item => item.threadId === id).sort((a,b) => String(a.createdAt||"").localeCompare(String(b.createdAt||"")));
    return { success: true, thread, messages };
  }
  const messageMatch = path.match(/^\/support\/threads\/([^/]+)\/messages$/);
  if (messageMatch && request.method === "POST") {
    const id = decodeURIComponent(messageMatch[1]);
    const thread = await getDocument(env, "supportThreads", id);
    if (!thread || thread.uid !== claims.sub || thread.status === "closed") { const e = new Error("This support conversation is unavailable or closed"); e.status = 403; throw e; }
    const body = await readBody(request), message = String(body.message || "").trim().slice(0,4000);
    if (!message) throw new Error("Enter a message");
    const now = new Date().toISOString();
    const saved = await createDocument(env, "supportMessages", { threadId:id, uid:claims.sub, senderUid:claims.sub, senderRole:"user", message, createdAt:now, edited:false });
    await patchDocument(env, "supportThreads", id, { updatedAt:now, lastMessage:message.slice(0,240), lastSender:"user", status:"open", unreadByAdmin:true, unreadByUser:false });
    await createSupportGreetingIfNeeded(env, thread, message);
    await createUserActivity(env, claims.sub, "support_message", "You sent a support message", { threadId:id });
    return { success:true, message:saved };
  }
  const assistantMatch = path.match(/^\/support\/threads\/([^/]+)\/assistant-reply$/);
  if (assistantMatch && request.method === "POST") {
    const id = decodeURIComponent(assistantMatch[1]);
    const thread = await getDocument(env, "supportThreads", id);
    if (!thread || thread.uid !== claims.sub || thread.status === "closed") { const e = new Error("This support conversation is unavailable or closed"); e.status = 403; throw e; }
    const body = await readBody(request);
    const message = String(body.message || "").trim().slice(0,4000);
    const replyToMessageId = String(body.replyToMessageId || "");
    if (!message || !replyToMessageId) throw new Error("AI reply details are incomplete");
    const messages = (await listDocuments(env, "supportMessages", 500)).filter(item => item.threadId === id).sort((a,b) => String(a.createdAt||"").localeCompare(String(b.createdAt||"")));
    const latestUser = [...messages].reverse().find(item => item.senderRole === "user");
    if (!latestUser || latestUser.id !== replyToMessageId) { const e = new Error("A newer message is already in this conversation"); e.status = 409; throw e; }
    const humanAdminReply = messages.some(item => item.senderRole === "admin" && item.automated !== true && Date.parse(item.createdAt||"") >= Date.parse(latestUser.createdAt||""));
    if (humanAdminReply) { const e = new Error("A support agent has already replied"); e.status = 409; throw e; }
    const now = new Date().toISOString();
    const saved = await createDocument(env, "supportMessages", { threadId:id, uid:claims.sub, senderUid:"bibyt-ai-support", senderRole:"support", message, createdAt:now, edited:false, automated:true, replyToMessageId });
    await patchDocument(env, "supportThreads", id, { updatedAt:now, lastMessage:message.slice(0,240), lastSender:"support", status:"open", unreadByAdmin:true, unreadByUser:false });
    return { success:true, message:saved };
  }
  const e = new Error("Support endpoint not found"); e.status = 404; throw e;
}
async function listAuthUsers(env) {
  const token = await getGoogleAccessToken(env);
  const response = await fetch(IDENTITY_ROOT + "/accounts:batchGet?maxResults=1000", {
    headers: { Authorization: "Bearer " + token }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Firebase Authentication user listing failed");
  return (data.users || []).map(user => ({
    id: user.localId,
    uid: user.localId,
    email: user.email || null,
    displayName: user.displayName || null,
    emailVerified: user.emailVerified === true,
    disabled: user.disabled === true,
    createdAt: user.createdAt || null,
    lastLoginAt: user.lastLoginAt || null
  }));
}
async function upsertUserStatus(env, uid, data) {
  try {
    await patchDocument(env, "users", uid, data);
  } catch (error) {
    if (error.status !== 404) throw error;
    const token = await getGoogleAccessToken(env);
    const qs = new URLSearchParams({ documentId: uid });
    const response = await fetch(FIRESTORE_ROOT + "/users?" + qs, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ fields: toFsFields(data) })
    });
    if (!response.ok) throw new Error("Could not create administrator-managed user profile");
  }
}
async function createAudit(env, actorUid, action, targetId, details = {}) {
  const token = await getGoogleAccessToken(env);
  const response = await fetch(FIRESTORE_ROOT + "/adminAuditLogs", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFsFields({
      actorUid, action, targetId, details,
      createdAt: new Date().toISOString()
    }) })
  });
  if (!response.ok) throw new Error("Could not write administrator audit record");
}
async function syncAdminClaim(env, uid) {
  const token = await getGoogleAccessToken(env);
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const lookup = await fetch(IDENTITY_ROOT + "/accounts:lookup", {
    method: "POST", headers, body: JSON.stringify({ localId: [uid] })
  });
  const lookupData = await lookup.json().catch(() => ({}));
  if (!lookup.ok || !lookupData.users?.[0]) throw new Error("Firebase Authentication user lookup failed");
  let attributes = {};
  try { attributes = JSON.parse(lookupData.users[0].customAttributes || "{}"); } catch {}
  if (attributes.admin === true) return false;
  attributes.admin = true;
  const update = await fetch(IDENTITY_ROOT + "/accounts:update", {
    method: "POST", headers,
    body: JSON.stringify({ localId: uid, customAttributes: JSON.stringify(attributes) })
  });
  if (!update.ok) throw new Error("Could not synchronize Firebase admin claim");
  return true;
}
async function requireAdmin(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) { const e = new Error("Firebase authentication required"); e.status = 401; throw e; }
  const claims = await verifyFirebaseToken(match[1]);
  const admin = await getDocument(env, "admins", claims.sub);
  if (!admin || admin.enabled !== true) {
    const e = new Error("Administrator access denied: no enabled admins record matches this UID");
    e.status = 403; throw e;
  }
  let claimUpdated = false;
  if (claims.admin !== true) claimUpdated = await syncAdminClaim(env, claims.sub);
  return { claims, uid: claims.sub, email: claims.email || null, claimUpdated };
}
async function readBody(request, maxLength = 12000) {
  const text = await request.text();
  if (text.length > maxLength) throw new Error("Request body is too large");
  return text ? JSON.parse(text) : {};
}
function validKycStoragePath(path, uid) {
  const value = String(path || "");
  return value.startsWith("kycDocuments/" + uid + "/") &&
    value.length <= 500 && !value.includes("..") &&
    /^kycDocuments\/[A-Za-z0-9_-]+\/[A-Za-z0-9-]+\.(jpg|png|pdf)$/i.test(value);
}
function kycStorageUnavailable() {
  const error = new Error("Private KYC document storage is not connected yet. Please try again later.");
  error.status = 503;
  return error;
}
async function handleKycAdminDocument(env, id, side) {
  if (!env.KYC_DOCUMENTS) throw kycStorageUnavailable();
  if (!["front", "back"].includes(side)) { const e = new Error("Document side must be front or back"); e.status = 400; throw e; }
  const submission = await getDocument(env, "kycSubmissions", id);
  if (!submission) { const e = new Error("KYC submission not found"); e.status = 404; throw e; }
  const key = side === "front" ? submission.frontPath : submission.backPath;
  if (!validKycStoragePath(key, submission.uid)) { const e = new Error("This KYC document is unavailable"); e.status = 404; throw e; }
  const object = await env.KYC_DOCUMENTS.get(key);
  if (!object) { const e = new Error("The private KYC file was not found in document storage"); e.status = 404; throw e; }
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Cache-Control", "private, no-store, max-age=0");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Disposition", "inline");
  headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'self'");
  return new Response(object.body, { status: 200, headers });
}
async function runAdminDependencyCheck(env) {
  const id = "health_" + crypto.randomUUID().replace(/-/g, "");
  const marker = "BIBYT_PRIVATE_DEPENDENCY_CHECK:" + id;
  const result = {
    success: true,
    ready: false,
    checkedAt: new Date().toISOString(),
    firestore: { write: false, read: false, cleanup: false },
    r2: { binding: Boolean(env.KYC_DOCUMENTS), write: false, read: false, delete: false }
  };

  let firestoreCreated = false;
  try {
    await createDocument(env, "systemHealthChecks", { marker, createdAt: result.checkedAt }, id);
    firestoreCreated = true;
    result.firestore.write = true;
    const saved = await getDocument(env, "systemHealthChecks", id);
    result.firestore.read = saved?.marker === marker;
    if (!result.firestore.read) throw new Error("Firestore health record did not match after reading it.");
  } catch (error) {
    result.firestore.error = String(error?.message || "Firestore check failed").slice(0, 240);
  } finally {
    if (firestoreCreated) {
      try {
        await firestoreRequest(env, "/systemHealthChecks/" + encodeURIComponent(id), { method: "DELETE" });
        result.firestore.cleanup = true;
      } catch (error) {
        result.firestore.error = String(error?.message || "Firestore test cleanup failed").slice(0, 240);
      }
    }
  }

  if (env.KYC_DOCUMENTS) {
    const key = "kycHealthChecks/" + id + ".txt";
    const bytes = new TextEncoder().encode(marker);
    try {
      await env.KYC_DOCUMENTS.put(key, bytes, { httpMetadata: { contentType: "text/plain; charset=utf-8" } });
      result.r2.write = true;
      const object = await env.KYC_DOCUMENTS.get(key);
      result.r2.read = Boolean(object && new TextDecoder().decode(await object.arrayBuffer()) === marker);
      if (!result.r2.read) throw new Error("R2 test object did not match after reading it.");
    } catch (error) {
      result.r2.error = String(error?.message || "Private R2 check failed").slice(0, 240);
    } finally {
      try {
        await env.KYC_DOCUMENTS.delete(key);
        result.r2.delete = true;
      } catch (error) {
        result.r2.error = String(error?.message || "R2 test cleanup failed").slice(0, 240);
      }
    }
  } else {
    result.r2.error = "The KYC_DOCUMENTS R2 binding is missing.";
  }

  result.ready = result.firestore.write && result.firestore.read && result.firestore.cleanup &&
    result.r2.binding && result.r2.write && result.r2.read && result.r2.delete;
  return result;
}
async function listFirestoreKyc(env, uid = "") {
  const rows = uid
    ? await queryDocuments(env, "kycSubmissions", "uid", uid, 100)
    : await listDocuments(env, "kycSubmissions", 1000);
  return rows.sort((a,b) => String(b.submittedAt || "").localeCompare(String(a.submittedAt || "")));
}
async function handleKycUser(request, env, url, claims) {
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/kyc/me" && request.method === "GET") {
    const items = await listFirestoreKyc(env, claims.sub);
    return { success: true, items: items.map(item => ({
      id: item.id, status: item.status, submittedAt: item.submittedAt,
      reviewedAt: item.reviewedAt || null
    })) };
  }
  if (path === "/kyc/upload" && request.method === "POST") {
    if (!env.KYC_DOCUMENTS) throw kycStorageUnavailable();
    const contentType = String(request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    const extensions = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
    const extension = extensions[contentType];
    if (!extension) { const e = new Error("Use JPG, PNG or PDF identity documents only."); e.status = 415; throw e; }
    const declaredLength = Number(request.headers.get("Content-Length") || 0);
    if (declaredLength > 10 * 1024 * 1024) { const e = new Error("Each identity document must be 10 MB or smaller."); e.status = 413; throw e; }
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) { const e = new Error("Each identity document must be between 1 byte and 10 MB."); e.status = 413; throw e; }
    const signature = new Uint8Array(bytes.slice(0, 8));
    const isValidFile = contentType === "image/jpeg"
      ? signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff
      : contentType === "image/png"
        ? signature.length === 8 && signature[0] === 0x89 && signature[1] === 0x50 && signature[2] === 0x4e && signature[3] === 0x47 && signature[4] === 0x0d && signature[5] === 0x0a && signature[6] === 0x1a && signature[7] === 0x0a
        : new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
    if (!isValidFile) { const e = new Error("The selected file does not match its JPG, PNG or PDF format."); e.status = 415; throw e; }
    const key = "kycDocuments/" + claims.sub + "/" + crypto.randomUUID() + "." + extension;
    await env.KYC_DOCUMENTS.put(key, bytes, {
      httpMetadata: { contentType },
      customMetadata: { ownerUid: claims.sub, uploadedAt: new Date().toISOString() }
    });
    return { success: true, path: key };
  }
  if (path === "/kyc/upload" && request.method === "DELETE") {
    if (!env.KYC_DOCUMENTS) throw kycStorageUnavailable();
    const key = String(url.searchParams.get("path") || "");
    if (!validKycStoragePath(key, claims.sub)) { const e = new Error("Invalid document path"); e.status = 400; throw e; }
    await env.KYC_DOCUMENTS.delete(key);
    return { success: true };
  }
  if (path === "/kyc/submit" && request.method === "POST") {
    if (!env.KYC_DOCUMENTS) throw kycStorageUnavailable();
    const body = await readBody(request);
    const legalName = String(body.legalName || "").trim().slice(0, 160);
    const country = String(body.country || "").trim().slice(0, 100);
    const documentType = String(body.documentType || "").trim().slice(0, 60);
    const frontPath = String(body.frontPath || "");
    const backPath = String(body.backPath || "");
    if (!legalName || !country || !documentType) throw new Error("Complete your legal name, country and document type.");
    if (!validKycStoragePath(frontPath, claims.sub)) throw new Error("Upload the front of your identity document.");
    if (backPath && !validKycStoragePath(backPath, claims.sub)) throw new Error("The back document upload is invalid.");
    const [frontObject, backObject] = await Promise.all([
      env.KYC_DOCUMENTS.head(frontPath),
      backPath ? env.KYC_DOCUMENTS.head(backPath) : Promise.resolve(true)
    ]);
    if (!frontObject || !backObject) throw new Error("One of the uploaded identity documents could not be verified. Please upload it again.");
    const existing = await listFirestoreKyc(env, claims.sub);
    if (existing.some(item => ["pending", "approved"].includes(String(item.status || "").toLowerCase()))) {
      throw new Error("Your identity verification is already submitted or approved.");
    }
    const submittedAt = new Date().toISOString();
    const submission = await createDocument(env, "kycSubmissions", {
      uid: claims.sub, email: claims.email || "", legalName, country, documentType,
      frontPath, backPath: backPath || "", status: "pending", submittedAt,
      reviewedAt: "", reviewedBy: "", adminNote: ""
    });
    await createUserActivity(env, claims.sub, "kyc_submitted", "Identity verification submitted", { requestId: submission.id }).catch(() => {});
    return { success: true, submission: { id: submission.id, status: "pending", submittedAt } };
  }
  const error = new Error("KYC endpoint not found"); error.status = 404; throw error;
}
const allowedCollections = new Set(["users", "wallets", "walletRequests", "kycRequests", "supportThreads", "supportMessages", "trades", "orders", "tradeFills", "tradeLedger", "adminAuditLogs"]);
const FINANCIAL_MIGRATION_EXPORT_COLLECTIONS = new Set([
  "wallets", "walletLedger", "walletRequests", "depositTxIndex",
  "walletTransfers", "walletConversions", "orders", "tradeFills",
  "activeTrades", "tradeLedger", "adminAuditLogs"
]);
function hasFinancialMigrationPermission(adminRecord, permission) {
  if (!adminRecord || adminRecord.enabled !== true) return false;
  if (adminRecord.role === "super_admin" || adminRecord.superAdmin === true) return true;
  const permissions = adminRecord.permissions;
  if (Array.isArray(permissions)) return permissions.includes(permission);
  if (permissions && typeof permissions === "object") {
    if (permissions[permission] === true) return true;
    const parts = permission.split(".");
    let value = permissions;
    for (const part of parts) value = value && typeof value === "object" ? value[part] : undefined;
    return value === true;
  }
  return false;
}
async function importFinancialCollectionBatch(env, collection, afterDocumentId, limit) {
  if (!env.BIBYT_DB || typeof env.BIBYT_DB.batch !== "function") {
    const error = new Error("BIBYT D1 database binding is unavailable.");
    error.status = 503;
    throw error;
  }
  const selectedResult = await env.BIBYT_DB.prepare(
    "SELECT s.source_document_id, s.source_update_time, s.source_create_time, s.source_hash, s.source_document_json, s.imported_at " +
    "FROM financial_migration_source s WHERE s.collection_name = ? AND s.source_document_id > ? " +
    "AND NOT EXISTS (SELECT 1 FROM financial_migration_source newer WHERE newer.collection_name = s.collection_name " +
    "AND newer.source_document_id = s.source_document_id AND (" +
    "(newer.source_update_time IS NOT NULL AND (s.source_update_time IS NULL OR newer.source_update_time > s.source_update_time)) " +
    "OR (newer.source_update_time IS s.source_update_time AND newer.imported_at > s.imported_at))) " +
    "ORDER BY s.source_document_id ASC LIMIT ?"
  ).bind(collection, afterDocumentId || "", limit + 1).all();
  const allRows = selectedResult.results || [];
  const hasMore = allRows.length > limit;
  const records = allRows.slice(0, limit);
  const issueStatements = [];
  const canonicalStatements = [];
  const candidates = [];
  const issueCount = { normalization: 0, sourceConflict: 0, canonicalConflict: 0 };
  const now = new Date().toISOString();
  const rawColumn = collection === "depositTxIndex" ? "source_document_json" : "legacy_document_json";
  let totalSourceBytes = 0;
  let alreadyPresent = 0;
  let skippedNonFinancialAudit = 0;

  async function addIssue(record, code, details) {
    const issueId = await sha256Hex([collection, record.source_document_id, record.source_hash, code].join("|"));
    issueStatements.push(env.BIBYT_DB.prepare(
      "INSERT INTO financial_migration_issues (issue_id, collection_name, source_document_id, source_hash, issue_code, details_json, status, detected_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?) ON CONFLICT(issue_id) DO NOTHING"
    ).bind(issueId, collection, record.source_document_id, record.source_hash, code, JSON.stringify(details || {}), now));
    if (code === "same_timestamp_source_conflict") issueCount.sourceConflict += 1;
    else if (code === "canonical_record_conflict") issueCount.canonicalConflict += 1;
    else issueCount.normalization += 1;
  }

  for (const record of records) {
    totalSourceBytes += String(record.source_document_json || "").length;
    if (totalSourceBytes > 2500000) {
      const error = new Error("This canonical import batch exceeds the 2.5 MB safety limit. Retry with a smaller limit.");
      error.status = 413;
      throw error;
    }
    const conflict = await env.BIBYT_DB.prepare(
      "SELECT COUNT(DISTINCT source_hash) AS versions FROM financial_migration_source WHERE collection_name = ? AND source_document_id = ? AND source_update_time IS ?"
    ).bind(collection, record.source_document_id, record.source_update_time || null).first();
    if (Number(conflict?.versions || 0) > 1) {
      await addIssue(record, "same_timestamp_source_conflict", { updateTime: record.source_update_time, versions: Number(conflict.versions) });
      continue;
    }
    let sourceDocument;
    try {
      sourceDocument = JSON.parse(record.source_document_json);
    } catch {
      await addIssue(record, "invalid_staged_source_json", {});
      continue;
    }
    const normalized = normalizeFinancialDocument(collection, {
      id: record.source_document_id,
      updateTime: record.source_update_time,
      createTime: record.source_create_time,
      sourceDocument
    });
    if (normalized.skipped === true) {
      skippedNonFinancialAudit += 1;
      continue;
    }
    if (!normalized.valid) {
      await addIssue(record, "normalization_failed", { errors: normalized.errors });
      continue;
    }
    const rawJson = normalized.row[rawColumn];
    const existing = await env.BIBYT_DB.prepare(
      "SELECT " + rawColumn + " AS source_json FROM " + normalized.table + " WHERE id = ?"
    ).bind(normalized.id).first();
    if (existing) {
      if (existing.source_json === rawJson) alreadyPresent += 1;
      else await addIssue(record, "canonical_record_conflict", { table: normalized.table, id: normalized.id });
      continue;
    }
    const statement = buildCanonicalInsertStatement(normalized);
    canonicalStatements.push(env.BIBYT_DB.prepare(statement.sql).bind(...statement.values));
    candidates.push({ id: normalized.id, table: normalized.table, sourceJson: rawJson });
  }

  const statements = [...issueStatements, ...canonicalStatements];
  const results = statements.length ? await env.BIBYT_DB.batch(statements) : [];
  const issueResults = results.slice(0, issueStatements.length);
  const canonicalResults = results.slice(issueStatements.length);
  const inserted = canonicalResults.reduce((sum, result) => sum + Number(result?.meta?.changes || 0), 0);
  const postInsertIssues = [];
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const existing = await env.BIBYT_DB.prepare(
      "SELECT " + rawColumn + " AS source_json FROM " + candidate.table + " WHERE id = ?"
    ).bind(candidate.id).first();
    if (existing?.source_json === candidate.sourceJson) {
      if (Number(canonicalResults[index]?.meta?.changes || 0) === 0) alreadyPresent += 1;
    } else if (existing) {
      const record = records.find(item => item.source_document_id === candidate.id);
      if (record) {
        const issueId = await sha256Hex([collection, record.source_document_id, record.source_hash, "canonical_record_conflict"].join("|"));
        postInsertIssues.push(env.BIBYT_DB.prepare(
          "INSERT INTO financial_migration_issues (issue_id, collection_name, source_document_id, source_hash, issue_code, details_json, status, detected_at) VALUES (?, ?, ?, ?, 'canonical_record_conflict', ?, 'open', ?) ON CONFLICT(issue_id) DO NOTHING"
        ).bind(issueId, collection, record.source_document_id, record.source_hash, JSON.stringify({ id: candidate.id }), now));
        issueCount.canonicalConflict += 1;
      }
    }
  }
  if (postInsertIssues.length) await env.BIBYT_DB.batch(postInsertIssues);
  return {
    success: true,
    mode: "canonical_d1_import",
    collection,
    processed: records.length,
    inserted,
    alreadyPresent,
    issues: issueCount,
    nextAfterDocumentId: hasMore ? records[records.length - 1]?.source_document_id || afterDocumentId || null : null,
    hasMore
  };
}
async function exportFirestoreFinancialPage(env, collection, pageSize, pageToken) {
  const qs = new URLSearchParams({ pageSize: String(pageSize) });
  if (pageToken) qs.set("pageToken", pageToken);
  const result = await firestoreRequest(env, "/" + encodeURIComponent(collection) + "?" + qs);
  const documents = (result.documents || []).map(doc => ({
    id: doc.name.split("/").pop(),
    createTime: doc.createTime || null,
    updateTime: doc.updateTime || null,
    sourceDocument: doc
  }));
  return {
    success: true,
    mode: "read_only_export",
    collection,
    documents,
    nextPageToken: result.nextPageToken || null,
    pageSize,
    exportedAt: new Date().toISOString()
  };
}
async function stageFirestoreFinancialBatch(env, collection, documents) {
  if (!env.BIBYT_DB || typeof env.BIBYT_DB.batch !== "function") {
    const error = new Error("BIBYT D1 database binding is unavailable.");
    error.status = 503;
    throw error;
  }
  const encoder = new TextEncoder();
  const statements = [];
  const prepared = [];
  for (const item of documents) {
    if (!item || typeof item.id !== "string" || !item.id || !item.sourceDocument ||
        typeof item.sourceDocument !== "object" || !item.sourceDocument.fields ||
        typeof item.sourceDocument.fields !== "object") {
      const error = new Error("Every imported record must include its ID and original Firestore sourceDocument.");
      error.status = 400;
      throw error;
    }
    const expectedName = "projects/" + PROJECT_ID + "/databases/(default)/documents/" + collection + "/" + item.id;
    if (item.id.includes("/") || item.id.length > 1500 || item.sourceDocument.name !== expectedName) {
      const error = new Error("A source document path does not exactly match this Firebase project, collection, and document ID.");
      error.status = 400;
      throw error;
    }
    const sourceJson = JSON.stringify(item.sourceDocument);
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(collection + "\0" + item.id + "\0" + sourceJson));
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    const sourceKey = collection + ":" + item.id + ":" + hash;
    statements.push(env.BIBYT_DB.prepare(
      "INSERT INTO financial_migration_source (source_key, collection_name, source_document_id, source_update_time, source_create_time, source_hash, source_document_json, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(source_key) DO NOTHING"
    ).bind(sourceKey, collection, item.id, item.updateTime || item.sourceDocument.updateTime || null,
      item.createTime || item.sourceDocument.createTime || null, hash, sourceJson, new Date().toISOString()));
    prepared.push({ id: item.id, updateTime: item.updateTime || item.sourceDocument.updateTime || null });
  }
  const results = await env.BIBYT_DB.batch(statements);
  let inserted = 0, alreadyPresent = 0;
  for (const result of results || []) {
    const changes = Number(result?.meta?.changes ?? 0);
    if (changes > 0) inserted += changes;
    else alreadyPresent++;
  }
  const conflicts = [];
  for (const item of prepared) {
    const row = await env.BIBYT_DB.prepare(
      "SELECT COUNT(*) AS version_count FROM financial_migration_source WHERE collection_name = ? AND source_document_id = ? AND source_update_time IS ?"
    ).bind(collection, item.id, item.updateTime).first();
    if (Number(row?.version_count || 0) > 1) conflicts.push({ id: item.id, updateTime: item.updateTime, versions: Number(row.version_count) });
  }
  return { success: true, mode: "immutable_staging_import", collection, received: documents.length,
    inserted, alreadyPresent, sameUpdateTimeConflicts: conflicts };
}
async function handleAdmin(request, env, url, admin) {
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/admin/financial-migration/reconcile-wallet-ledger" && request.method === "GET") {
    const adminRecord = await getDocument(env, "admins", admin.uid);
    if (!hasFinancialMigrationPermission(adminRecord, "financial.migration.export")) {
      const error = new Error("This administrator needs the financial.migration.export permission or super_admin access.");
      error.status = 403;
      throw error;
    }
    if (!env.BIBYT_DB) {
      const error = new Error("BIBYT D1 database binding is unavailable.");
      error.status = 503;
      throw error;
    }
    const [walletResult, ledgerResult] = await Promise.all([
      env.BIBYT_DB.prepare("SELECT id, uid, asset, balance_units, reserved_units FROM wallets ORDER BY uid, asset, id LIMIT 5001").all(),
      env.BIBYT_DB.prepare("SELECT id, uid, wallet_id, asset, balance_after_units, reserved_after_units, created_at FROM wallet_ledger ORDER BY created_at DESC, id DESC LIMIT 20001").all()
    ]);
    const wallets = walletResult.results || [];
    const ledger = ledgerResult.results || [];
    if (wallets.length > 5000 || ledger.length > 20000) {
      const error = new Error("Canonical wallet reconciliation exceeds the bounded precheck limit (5,000 wallets / 20,000 ledger rows). Partitioned reconciliation is required; no partial result was returned.");
      error.status = 413;
      throw error;
    }
    const report = analyzeCanonicalWalletLedger(wallets, ledger);
    return {
      success: true,
      mode: "read_only_latest_ledger_reconciliation",
      ...report,
      note: "This compares each wallet with its latest available balance/reserved ledger snapshot. It does not assume the full ledger contains an opening balance, and it does not modify any record."
    };
  }
  if (path === "/admin/financial-migration/analyze-wallets" && request.method === "GET") {
    const adminRecord = await getDocument(env, "admins", admin.uid);
    if (!hasFinancialMigrationPermission(adminRecord, "financial.migration.export")) {
      const error = new Error("This administrator needs the financial.migration.export permission or super_admin access.");
      error.status = 403;
      throw error;
    }
    if (!env.BIBYT_DB) {
      const error = new Error("BIBYT D1 database binding is unavailable.");
      error.status = 503;
      throw error;
    }
    const result = await env.BIBYT_DB.prepare(
      "SELECT source_document_id, source_update_time, source_hash, source_document_json, imported_at FROM financial_migration_source WHERE collection_name = 'wallets' ORDER BY source_document_id, source_update_time DESC, imported_at DESC LIMIT 5001"
    ).all();
    const records = result.results || [];
    if (records.length > 5000) {
      const error = new Error("Wallet staging exceeds the 5,000-snapshot analysis safety limit. Partitioned analysis is required; no partial result was returned.");
      error.status = 413;
      throw error;
    }
    const latest = selectLatestSourceDocuments(records);
    const sourceWallets = latest.selected.map(record => ({
      id: record.source_document_id,
      updateTime: record.source_update_time,
      sourceDocument: JSON.parse(record.source_document_json)
    }));
    const analysis = analyzeWalletDocuments(sourceWallets);
    return {
      success: true,
      mode: "read_only_wallet_reconciliation_precheck",
      sourceDocuments: latest.sourceDocuments,
      selectedLatestDocuments: sourceWallets.length,
      conflictingLatestVersions: latest.conflicts,
      valid: analysis.valid,
      invalid: analysis.invalid,
      duplicateGroups: analysis.duplicateGroups,
      rows: analysis.rows.map(row => ({
        id: row.id, uid: row.uid, asset: row.asset, decimals: row.decimals,
        balanceUnits: row.balanceUnits, reservedUnits: row.reservedUnits,
        valid: row.valid, errors: row.errors, sourceUpdateTime: row.sourceUpdateTime
      })),
      note: "Precheck only. This does not populate canonical wallets or authorize financial cutover."
    };
  }
  if (path === "/admin/financial-migration/status" && request.method === "GET") {
    const adminRecord = await getDocument(env, "admins", admin.uid);
    if (!hasFinancialMigrationPermission(adminRecord, "financial.migration.export")) {
      const error = new Error("This administrator needs the financial.migration.export permission or super_admin access.");
      error.status = 403;
      throw error;
    }
    if (!env.BIBYT_DB) {
      const error = new Error("BIBYT D1 database binding is unavailable.");
      error.status = 503;
      throw error;
    }
    const [staging, conflicts, issues] = await Promise.all([
      env.BIBYT_DB.prepare(
        "SELECT collection_name, COUNT(*) AS snapshots, COUNT(DISTINCT source_document_id) AS documents FROM financial_migration_source GROUP BY collection_name ORDER BY collection_name"
      ).all(),
      env.BIBYT_DB.prepare(
        "SELECT collection_name, source_document_id, source_update_time, COUNT(*) AS versions FROM financial_migration_source GROUP BY collection_name, source_document_id, source_update_time HAVING COUNT(*) > 1 ORDER BY collection_name, source_document_id LIMIT 200"
      ).all(),
      env.BIBYT_DB.prepare(
        "SELECT collection_name, issue_code, COUNT(*) AS count FROM financial_migration_issues WHERE status = 'open' GROUP BY collection_name, issue_code ORDER BY collection_name, issue_code"
      ).all()
    ]);
    const canonicalTables = ["wallets","wallet_ledger","wallet_requests","deposit_tx_index","wallet_transfers","wallet_conversions","orders","trade_fills","quick_trades","trade_ledger","financial_audit","financial_migration_issues"];
    const canonical = {};
    for (const table of canonicalTables) {
      const row = await env.BIBYT_DB.prepare("SELECT COUNT(*) AS count FROM " + table).first();
      canonical[table] = Number(row?.count || 0);
    }
    return {
      success: true,
      mode: "staging_only",
      snapshotsByCollection: staging.results || [],
      sameTimestampConflicts: conflicts.results || [],
      unresolvedIssues: issues.results || [],
      canonicalFinancialRows: canonical,
      note: "Staged snapshots are not yet canonical wallet or transaction records."
    };
  }
  if (path === "/admin/financial-migration/export" && request.method === "GET") {
    const adminRecord = await getDocument(env, "admins", admin.uid);
    if (!hasFinancialMigrationPermission(adminRecord, "financial.migration.export")) {
      const error = new Error("This administrator needs the financial.migration.export permission or super_admin access.");
      error.status = 403;
      throw error;
    }
    const collection = String(url.searchParams.get("collection") || "");
    if (!FINANCIAL_MIGRATION_EXPORT_COLLECTIONS.has(collection)) {
      const error = new Error("Unsupported financial export collection.");
      error.status = 400;
      throw error;
    }
    const pageSize = Number(url.searchParams.get("pageSize") || 25);
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      const error = new Error("pageSize must be an integer from 1 to 100.");
      error.status = 400;
      throw error;
    }
    const pageToken = url.searchParams.get("pageToken") || "";
    if (pageToken.length > 4096) {
      const error = new Error("Invalid page token.");
      error.status = 400;
      throw error;
    }
    return exportFirestoreFinancialPage(env, collection, pageSize, pageToken);
  }
  if (path === "/admin/financial-migration/normalize-import" && request.method === "POST") {
    const adminRecord = await getDocument(env, "admins", admin.uid);
    if (!hasFinancialMigrationPermission(adminRecord, "financial.migration.normalize")) {
      const error = new Error("This administrator needs the financial.migration.normalize permission or super_admin access.");
      error.status = 403;
      throw error;
    }
    const body = await readBody(request, 12000);
    const collection = String(body.collection || "");
    if (!FINANCIAL_MIGRATION_EXPORT_COLLECTIONS.has(collection)) {
      const error = new Error("Unsupported financial normalization collection.");
      error.status = 400;
      throw error;
    }
    const limit = Number(body.limit || 10);
    if (!Number.isInteger(limit) || limit < 1 || limit > 25) {
      const error = new Error("Normalization limit must be an integer from 1 to 25.");
      error.status = 400;
      throw error;
    }
    const afterDocumentId = String(body.afterDocumentId || "");
    if (afterDocumentId.length > 1500 || afterDocumentId.includes("/")) {
      const error = new Error("Invalid afterDocumentId cursor.");
      error.status = 400;
      throw error;
    }
    return importFinancialCollectionBatch(env, collection, afterDocumentId, limit);
  }
  if (path === "/admin/financial-migration/import" && request.method === "POST") {
    const adminRecord = await getDocument(env, "admins", admin.uid);
    if (!hasFinancialMigrationPermission(adminRecord, "financial.migration.import")) {
      const error = new Error("This administrator needs the financial.migration.import permission or super_admin access.");
      error.status = 403;
      throw error;
    }
    const body = await readBody(request, 5000000);
    const collection = String(body.collection || "");
    if (!FINANCIAL_MIGRATION_EXPORT_COLLECTIONS.has(collection)) {
      const error = new Error("Unsupported financial import collection.");
      error.status = 400;
      throw error;
    }
    if (!Array.isArray(body.documents) || body.documents.length < 1 || body.documents.length > 25) {
      const error = new Error("Import batches must contain between 1 and 25 source documents.");
      error.status = 400;
      throw error;
    }
    return stageFirestoreFinancialBatch(env, collection, body.documents);
  }
  const gmailResult = await handleGmailAdmin(request, env, url, admin, { getDocument, createDocument, patchDocument, createAudit });
  if (gmailResult) return gmailResult;
  if (path === "/admin/health/dependencies" && request.method === "POST") {
    return runAdminDependencyCheck(env);
  }
  if (path === "/admin/trades" && request.method === "GET") {
    const [legacyTrades, activeTrades, tradeLedger, orders, fills, wallets, users, profiles, walletLedger] = await Promise.all([
      listDocuments(env, "trades", 1000), listDocuments(env, "activeTrades", 1000),
      listDocuments(env, "tradeLedger", 1000), listDocuments(env, "orders", 1000),
      listDocuments(env, "tradeFills", 1000), listDocuments(env, "wallets", 2000),
      listAuthUsers(env), listDocuments(env, "users", 1000), listDocuments(env, "walletLedger", 2000)
    ]);
    const userByUid = new Map(users.map(user => [user.uid, user]));
    const profileByUid = new Map(profiles.map(user => [user.id, user]));
    const enrich = item => {
      const auth = userByUid.get(item.uid) || {}, profile = profileByUid.get(item.uid) || {};
      return { ...item, email: auth.email || profile.email || "", displayName: profile.displayName || auth.displayName || auth.email || "Customer" };
    };
    const active = activeTrades.filter(item => item.status === "active").map(item => enrich({
      ...item, tradeKind: "Timed trade", amount: item.amount, result: "Active", completedAt: ""
    }));
    const completed = tradeLedger.filter(item => String(item.type || "").startsWith("quick_trade_") && item.status === "completed")
      .map(item => enrich({
        ...item, tradeKind: "Timed trade", amount: item.investmentAmount,
        result: item.type.replace("quick_trade_", "").toUpperCase(), status: "completed"
      }));
    const recorded = legacyTrades.map(item => enrich({ ...item, tradeKind: item.tradeKind || "Recorded trade" }));
    const items = [...active, ...completed, ...recorded].sort((a,b) =>
      String(b.completedAt || b.createdAt || b.startedAt || "").localeCompare(String(a.completedAt || a.createdAt || a.startedAt || "")));
    const customers = users.map(user => {
      const profile = profileByUid.get(user.uid) || {};
      const userActive = active.filter(item => item.uid === user.uid).length;
      const userCompleted = completed.filter(item => item.uid === user.uid).length;
      return { uid:user.uid, email:user.email || profile.email || "", displayName:profile.displayName || user.displayName || user.email || "Customer",
        tradeStatus:userActive ? "TRADING" : "NOT TRADING", activeTrades:userActive, completedQuickTrades:userCompleted };
    });
    const holdings = wallets.filter(item => String(item.asset || item.coin || "").toUpperCase() !== "USDT" && Number(item.balance || 0) > 0)
      .map(item => enrich({ ...item, asset:String(item.asset || item.coin || "").toUpperCase() }));
    const customerOrders = orders.map(item => enrich(item)).sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const conversions = walletLedger.filter(item => item.type === "conversion").map(item => enrich(item))
      .sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    return { success:true, items, customers, holdings, customerOrders, conversions,
      summary:{ users:users.length, activeTrades:active.length, completedQuickTrades:completed.length,
        customerOrders:orders.length, tradeFills:fills.length, conversions:conversions.length, currentCoinHoldings:holdings.length } };
  }
  if (path === "/admin/support-activity" && request.method === "GET") { const threads=await listDocuments(env,"supportThreads",1000), now=Date.now(), online=new Set(), typing=new Set(); for(const t of threads){const seen=Date.parse(t.userLastSeen||"");if(!t.uid||!Number.isFinite(seen))continue;if(t.userOnline===true&&now-seen<45000)online.add(t.uid);if(t.userTyping===true&&now-seen<8000)typing.add(t.uid);} return {success:true,onlineCount:online.size,typingCount:typing.size}; }
  if (path === "/admin/trade-ledger" && request.method === "GET") {
    const items = await listDocuments(env, "tradeLedger", 1000);
    return { success: true, items: items.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))) };
  }
  if (path === "/admin/orders" && request.method === "GET") {
    const items = await listDocuments(env, "orders", 1000);
    return { success: true, items: items.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))) };
  }
  if (path === "/admin/trade-fills" && request.method === "GET") {
    const items = await listDocuments(env, "tradeFills", 1000);
    return { success: true, items: items.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))) };
  }
  if (path === "/admin/internal-transfers" && request.method === "GET") {
    const items = await listDocuments(env, "walletTransfers", 500);
    return { success: true, items: items
      .filter(item => item.type === "internal_transfer")
      .sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))) };
  }
  if (path === "/admin/wallet-adjustments" && request.method === "POST") {
    const body = await readBody(request);
    const uid = String(body.uid || "").trim();
    const asset = String(body.asset || "").trim().toUpperCase();
    const operation = String(body.operation || "").trim();
    const reason = String(body.reason || "").trim().slice(0, 240);
    const adjustmentId = String(body.adjustmentId || "").trim();
    if (!uid || !/^[A-Z0-9]{2,15}$/.test(asset) || !["credit", "debit"].includes(operation) || !reason) throw new Error("Customer, asset, action and reason are required.");
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(adjustmentId)) throw new Error("A valid adjustment reference is required. Refresh the form and try again.");
    const decimals = assetDecimals(asset);
    const amountUnits = decimalAmountToUnits(body.amount, decimals);
    if (amountUnits <= 0n || amountUnits > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Enter a valid positive amount.");
    const amount = Number(amountUnits) / (10 ** decimals);
    const ledgerId = "adm_" + adjustmentId;
    const expectedType = operation === "credit" ? "admin_credit" : "admin_debit";
    const replayMatches = record => Boolean(record &&
      record.uid === uid && String(record.asset || "").toUpperCase() === asset &&
      record.type === expectedType && Number(record.amount) === amount &&
      record.reason === reason && record.createdBy === admin.uid);
    const priorLedger = await getDocument(env, "walletLedger", ledgerId);
    if (priorLedger) {
      if (!replayMatches(priorLedger)) {
        const conflict = new Error("This adjustment reference was already used for a different request. No additional balance change was made.");
        conflict.status = 409; throw conflict;
      }
      return { success: true, uid, asset, operation, amount, balanceAfter: priorLedger.balanceAfter, ledgerId, alreadyProcessed: true };
    }
    const authUser = (await listAuthUsers(env)).find(user => user.uid === uid);
    if (!authUser || authUser.disabled) { const e = new Error("Customer account not found or disabled."); e.status = 404; throw e; }
    const matches = (await queryDocuments(env, "wallets", "uid", uid, 100)).filter(item => String(item.asset || item.coin || "").toUpperCase() === asset);
    if (matches.length > 1) { const e = new Error("Duplicate wallet records must be reconciled before adjustment."); e.status = 409; throw e; }
    const wallet = matches[0] || null;
    if (wallet && (wallet.available !== undefined || wallet.total !== undefined)) { const e = new Error("Legacy wallet fields must be reconciled before adjustment."); e.status = 409; throw e; }
    const balanceUnits = decimalAmountToUnits(String(wallet?.balance ?? "0"), decimals);
    const reservedUnits = decimalAmountToUnits(String(wallet?.reserved ?? "0"), decimals);
    if (operation === "debit" && balanceUnits - reservedUnits < amountUnits) { const e = new Error("Debit exceeds available funds. Reserved funds cannot be deducted."); e.status = 409; throw e; }
    const nextUnits = operation === "credit" ? balanceUnits + amountUnits : balanceUnits - amountUnits;
    if (nextUnits > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Wallet balance exceeds the safe accounting limit.");
    const now = new Date().toISOString(), balanceAfter = Number(nextUnits) / (10 ** decimals);
    const walletId = wallet?.id || uid + "_" + asset;
    const walletRecord = { uid, asset, balance: balanceAfter, reserved: Number(reservedUnits) / (10 ** decimals), updatedAt: now };
    const ledger = { uid, walletId, type: expectedType, asset, amount, signedAmount: operation === "credit" ? amount : -amount, balanceAfter, reason, status: "completed", createdAt: now, createdBy: admin.uid, adjustmentId };
    const writes = [
      wallet ? updateFirestoreWrite("wallets", walletId, walletRecord, wallet._updateTime) : createFirestoreWrite("wallets", walletId, walletRecord),
      createFirestoreWrite("walletLedger", ledgerId, ledger),
      createFirestoreWrite("adminAuditLogs", ledgerId + "_audit", { actorUid: admin.uid, action: "wallet.manual_" + operation, targetId: uid, details: { uid, walletId, asset, amount, reason, balanceAfter, ledgerId, adjustmentId }, createdAt: now }),
      createFirestoreWrite("userActivity", ledgerId + "_activity", { uid, type: "wallet_adjustment", description: "Customer wallet adjusted by administrator", details: { asset, amount, operation, reason, balanceAfter, adjustmentId }, createdAt: now }),
      createFirestoreWrite("notifications", ledgerId + "_notice", { uid, title: operation === "credit" ? "Funds received" : "Wallet balance updated", body: operation === "credit" ? "You have successfully received " + String(body.amount).trim() + " " + asset + "." : "Your " + asset + " balance was updated.", message: operation === "credit" ? "Successfully received " + String(body.amount).trim() + " " + asset + "." : "Your " + asset + " balance was updated.", amount, asset, type: "wallet", read: false, relatedId: ledgerId, createdAt: now })
    ];
    try {
      await commitFirestoreWrites(env, writes);
    } catch (error) {
      if (error.status === 409 || error.status === 412) {
        const committed = await getDocument(env, "walletLedger", ledgerId).catch(() => null);
        if (replayMatches(committed)) {
          return { success: true, uid, asset, operation, amount, balanceAfter: committed.balanceAfter, ledgerId, alreadyProcessed: true };
        }
        const conflict = new Error("The wallet changed while this adjustment was processing. Refresh the customer balance and verify the ledger before submitting a new adjustment.");
        conflict.status = 409; throw conflict;
      }
      throw error;
    }
    return { success: true, uid, asset, operation, amount, balanceAfter, ledgerId, alreadyProcessed: false };
  }
  if (url.pathname.replace(/\/+$/, "") === "/admin/assets") {
    if (request.method === "GET") {
      const items = await listDocuments(env, "assets", 500);
      return { success: true, items: items.sort((a,b) => String(a.symbol || "").localeCompare(String(b.symbol || ""))) };
    }
    if (request.method === "POST") {
      const body = await readBody(request);
      const symbol = String(body.symbol || "").trim().toUpperCase();
      const name = String(body.name || "").trim().slice(0, 80);
      const networks = Array.isArray(body.networks)
        ? [...new Set(body.networks.map(value => String(value || "").trim()).filter(Boolean))]
        : [];
      if (!/^[A-Z0-9]{2,15}$/.test(symbol)) throw new Error("Enter a valid asset symbol (2–15 letters or numbers).");
      if (!name) throw new Error("Enter the asset name.");
      if (networks.length > 20 || networks.some(value => value.length > 40 || !/^[A-Za-z0-9][A-Za-z0-9 .()/_-]*$/.test(value))) {
        throw new Error("Enter up to 20 valid network names.");
      }
      const id = symbol;
      const current = await getDocument(env, "assets", id);
      const now = new Date().toISOString();
      const record = { symbol, name, networks, enabled: body.enabled === true,
        createdAt: current?.createdAt || now, updatedAt: now, updatedBy: admin.uid };
      if (current) await patchDocument(env, "assets", id, record);
      else await createDocument(env, "assets", record, id);
      await createAudit(env, admin.uid, "asset.configuration_updated", id, { symbol, enabled: record.enabled, networks });
      return { success: true, asset: { id, ...record } };
    }
  }
  if (url.pathname.replace(/\/+$/, "") === "/admin/deposit-addresses") {
    if (request.method === "GET") {
      const items = await listDocuments(env, "depositAddresses", 100);
      return { success: true, items: items.sort((a,b) => String(a.asset).localeCompare(String(b.asset)) || String(a.network).localeCompare(String(b.network))) };
    }
    if (request.method === "POST") {
      const body = await readBody(request);
      const asset = String(body.asset || "").trim().toUpperCase();
      const network = String(body.network || "").trim();
      const address = String(body.address || "").trim();
      // Accept any BIBYT market ticker, including assets added to the live market list.
      // Network labels are administrator-entered; saving one does not prove chain support.
      if (!/^[A-Z0-9]{2,15}$/.test(asset)) throw new Error("Enter a valid BIBYT asset symbol (2–15 letters or numbers).");
      if (!/^[A-Za-z0-9][A-Za-z0-9 .()/_-]{1,39}$/.test(network)) throw new Error("Enter a valid network name (2–40 safe characters).");
      if (address.length < 12 || address.length > 200 || /\s/.test(address) || !/^[A-Za-z0-9:_-]+$/.test(address)) throw new Error("Enter a valid public wallet address without spaces or unsupported characters.");
      const id = asset + "_" + network.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
      const now = new Date().toISOString();
      await patchDocument(env, "depositAddresses", id, {
        asset, network, address, enabled: body.enabled !== false,
        updatedAt: now, updatedBy: admin.uid
      });
      await createAudit(env, admin.uid, "deposit_address.updated", id, { asset, network, enabled: body.enabled !== false });
      return { success: true, id, asset, network, enabled: body.enabled !== false };
    }
  }
  if (path === "/admin/binance-testnet/account" && request.method === "GET") {
    const account = await fetchBinanceTestnetAccount(env);
    return {
      success: true, testnet: true,
      canTrade: account.canTrade === true,
      canRead: account.canRead === true,
      balances: (Array.isArray(account.balances) ? account.balances : [])
        .filter(item => Number(item.free || 0) > 0 || Number(item.locked || 0) > 0)
        .slice(0, 100)
    };
  }
  if (path === "/admin/binance-testnet/order-check" && request.method === "POST") {
    const body = await readBody(request);
    const stored = await getDocument(env, "platformSettings", "tradeControls");
    const assets = Array.isArray(stored?.allowedAssets) ? stored.allowedAssets : [];
    const settings = {
      spotEnabled: stored?.enabled === true,
      paused: stored?.enabled !== true,
      allowedPairs: assets.map(value => {
        const symbol = String(value || "").trim().toUpperCase();
        return symbol.includes("/") ? symbol : symbol + "/USDT";
      })
    };
    const result = await validateBinanceTestnetOrder(env, settings, body);
    await createAudit(env, admin.uid, "binance_testnet.order_validated", String(body.pair || ""), {
      pair: String(body.pair || "").toUpperCase(),
      side: String(body.side || "").toUpperCase(),
      type: String(body.type || "").toUpperCase(),
      testnet: true, matchingEngineSubmission: false
    });
    return { success: true, testnet: true, validated: true, matchingEngineSubmission: false, result };
  }
  if (path === "/admin/trade-controls" && request.method === "GET") {
    const [stored, authUsers, userControls, activeTrades, pendingReviewTrades, recentTradeLedger] = await Promise.all([
      getDocument(env, "platformSettings", "tradeControls"),
      listAuthUsers(env),
      listDocuments(env, "userTradeControls", 1000),
      queryDocuments(env, "activeTrades", "status", "active", 100),
      queryDocuments(env, "activeTrades", "status", "pending_review", 100),
      listDocuments(env, "tradeLedger", 20)
    ]);
    const users = authUsers.filter(user => !user.disabled).map(user => ({
      uid:user.uid, email:user.email, displayName:user.displayName
    }));
    const enrichedControls = userControls.map(control => {
      const user = authUsers.find(item => item.uid === control.uid) || {};
      return { ...control, email:user.email || null, displayName:user.displayName || null };
    });
    const monitoring = {
      activeTrades: activeTrades.length,
      pendingReviewTrades: pendingReviewTrades.length,
      recentSettlements: recentTradeLedger
        .filter(item => String(item.type || "").startsWith("quick_trade_") && item.status === "completed")
        .sort((a, b) => String(b.completedAt || b.createdAt || "").localeCompare(String(a.completedAt || a.createdAt || "")))
        .slice(0, 8)
        .map(item => ({
          tradeId: item.tradeId || item.id,
          uid: item.uid,
          market: item.market,
          side: item.side,
          result: String(item.type || "").replace("quick_trade_", ""),
          pnlUSDT: item.pnlUSDT,
          exitPrice: item.exitPrice,
          completedAt: item.completedAt || item.createdAt
        }))
    };
    return { success: true, users, userControls: enrichedControls,
      durationPayoutTiers: quickTradeTiersFromControls(stored).map(({ min, max, rate, seconds, label }) => ({ min, max, rate, seconds, label })),
      monitoring,
      controls: {
        enabled: stored?.enabled === true,
        quickTradesEnabled: stored?.quickTradesEnabled === true,
        minOrderUsdt: stored?.minOrderUsdt ?? 100,
        maxOrderUsdt: stored?.maxOrderUsdt ?? 100000,
        allowedAssets: Array.isArray(stored?.allowedAssets) ? stored.allowedAssets : ["BTC","ETH","BNB","SOL","XRP","DOGE","PAXG","XAUT"],
        placementEnabled: env.ENABLE_CUSTOMER_ORDER_PLACEMENT === "true",
        matchingEnabled: env.ENABLE_CUSTOMER_ORDER_MATCHING === "true",
        executionMode: "customer_orders",
        settlementMode: "server_market_price",
        updatedAt: stored?.updatedAt || null,
        updatedBy: stored?.updatedBy || null
      }
    };
  }
  if (path === "/admin/me" && request.method === "GET") {
    return { success: true, authenticated: true, admin: true, uid: admin.uid, email: admin.email, project: PROJECT_ID, claimUpdated: admin.claimUpdated };
  }
  if (path === "/admin/overview" && request.method === "GET") {
    const names = ["users", "walletRequests", "supportThreads", "trades"];
    const groups = await Promise.all(names.map(name => listDocuments(env, name, 100)));
    const [profileUsers, walletRequests, supportThreads, trades] = groups;
    const kycRequests = await listFirestoreKyc(env);
    const users = await listAuthUsers(env);
    return { success: true, counts: {
      users: users.length || profileUsers.length,
      pendingDeposits: walletRequests.filter(x => x.type === "deposit" && x.status === "pending").length,
      pendingWithdrawals: walletRequests.filter(x => x.type === "withdrawal" && x.status === "pending").length,
      pendingKyc: kycRequests.filter(x => x.status === "pending").length,
      openSupport: supportThreads.filter(x => x.status === "open").length,
      activeTrades: trades.filter(x => ["active", "awaiting_admin_result"].includes(x.status)).length
    } };
  }
  if (path === "/admin/analytics" && request.method === "GET") {
    const [users, wallets, requests, transfers, trades] = await Promise.all([
      listAuthUsers(env), listDocuments(env, "wallets", 1000),
      listDocuments(env, "walletRequests", 1000), listDocuments(env, "walletTransfers", 1000),
      listDocuments(env, "trades", 1000)
    ]);
    const grouped = new Map();
    let legacyWalletRecords = 0;
    for (const wallet of wallets) {
      const asset = String(wallet.asset || wallet.coin || "UNKNOWN").toUpperCase();
      const row = grouped.get(asset) || { asset, balance: 0, reserved: 0, available: 0, records: 0 };
      // "available" may already be net of reservations, while "total" may
      // have different legacy semantics. Never add either to canonical totals.
      if (wallet.available !== undefined || wallet.total !== undefined) {
        legacyWalletRecords += 1;
        continue;
      }
      const balance = Number(wallet.balance ?? 0);
      const reserved = Number(wallet.reserved ?? 0);
      if (!Number.isFinite(balance) || !Number.isFinite(reserved) || balance < 0 || reserved < 0 || reserved > balance) {
        legacyWalletRecords += 1;
        continue;
      }
      row.balance += balance;
      row.reserved += reserved;
      row.available += balance - reserved;
      row.records += 1;
      grouped.set(asset, row);
    }
    const statuses = new Map();
    for (const trade of trades) {
      const status = String(trade.status || "unknown");
      statuses.set(status, (statuses.get(status) || 0) + 1);
    }
    return {
      success: true, users: users.length, walletRecords: wallets.length,
      pendingDeposits: requests.filter(item => item.type === "deposit" && item.status === "pending").length,
      pendingWithdrawals: requests.filter(item => item.type === "withdrawal" && item.status === "pending").length,
      completedTransfers: transfers.filter(item => item.type === "internal_transfer" && item.status === "completed").length,
      trades: trades.length, legacyWalletRecords,
      balancesByAsset: Array.from(grouped.values()).sort((a,b) => a.asset.localeCompare(b.asset)),
      tradeStatuses: Array.from(statuses.entries()).map(([status,count]) => ({status,count})).sort((a,b) => a.status.localeCompare(b.status))
    };
  }
  if (path === "/admin/login-history" && request.method === "GET") {
    const users = await listAuthUsers(env);
    return { success:true, items:users.map(user => ({
      uid:user.uid, email:user.email, displayName:user.displayName, lastLoginAt:user.lastLoginAt,
      createdAt:user.createdAt, disabled:user.disabled, emailVerified:user.emailVerified
    })).sort((a,b)=>String(b.lastLoginAt||"").localeCompare(String(a.lastLoginAt||""))) };
  }
  if (path === "/admin/activity" && request.method === "GET") {
    const uid = url.searchParams.get("uid") || "";
    const names = ["userActivity","walletRequests","trades","kycSubmissions","supportThreads","adminAuditLogs"];
    const groups = await Promise.all(names.map(name => listDocuments(env,name,500)));
    const [activity,walletRequests,trades,kycRequests,supportThreads,audit] = groups;
    const items = [
      ...activity.map(x=>({...x,eventType:x.type||"account",summary:x.description||"Account activity"})),
      ...walletRequests.map(x=>({id:x.id,uid:x.uid,createdAt:x.createdAt,eventType:x.type||"wallet",summary:(x.type||"Wallet")+" request · "+(x.status||"unknown"),details:{amount:x.amount,asset:x.asset,status:x.status}})),
      ...trades.map(x=>({id:x.id,uid:x.uid,createdAt:x.createdAt,eventType:"trade",summary:"Trade · "+(x.status||"recorded"),details:{asset:x.asset,side:x.side,amount:x.amount,result:x.result}})),
      ...kycRequests.map(x=>({id:x.id,uid:x.uid,createdAt:x.submittedAt,eventType:"kyc",summary:"KYC submission · "+(x.status||"pending"),details:{status:x.status}})),
      ...supportThreads.map(x=>({id:x.id,uid:x.uid,createdAt:x.updatedAt||x.createdAt,eventType:"support",summary:"Support conversation · "+(x.status||"open"),details:{subject:x.subject,status:x.status}})),
      ...audit.map(x=>({id:x.id,uid:x.details?.uid||x.targetId,createdAt:x.createdAt,eventType:"admin",summary:"Admin action · "+(x.action||"updated"),details:{actorUid:x.actorUid,targetId:x.targetId}}))
    ].filter(x=>!uid||x.uid===uid).sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
    return {success:true,items:items.slice(0,500)};
  }
  if (path === "/admin/notifications" && request.method === "GET") {
    const [items, users, gmailMailbox]=await Promise.all([listDocuments(env,"notifications",500),listAuthUsers(env),getDocument(env,"gmailOAuth","support-mailbox")]);
    return {success:true,items:items.sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||""))),users:users.filter(user=>!user.disabled).map(user=>({uid:user.uid,email:user.email,displayName:user.displayName})),emailConfigured:Boolean(gmailMailbox?.connected),sender:gmailMailbox?.connected?"bibytofficialsupport@gmail.com":""};
  }
  const userDetailMatch=path.match(/^\/admin\/users\/([^/]+)$/);
  if(userDetailMatch&&request.method==="GET"){
    const uid=decodeURIComponent(userDetailMatch[1]);
    const [authUsers,profiles,wallets,walletRequests,trades,kycRows,supportThreads,walletLedger,walletConversions,walletTransfers,notifications,userActivity,tradeLedger]=await Promise.all([
      listAuthUsers(env),listDocuments(env,"users",1000),listDocuments(env,"wallets",1000),
      listDocuments(env,"walletRequests",1000),listDocuments(env,"trades",1000),
      listFirestoreKyc(env),listDocuments(env,"supportThreads",1000),
      listDocuments(env,"walletLedger",1000),listDocuments(env,"walletConversions",1000),
      listDocuments(env,"walletTransfers",1000),listDocuments(env,"notifications",1000),
      listDocuments(env,"userActivity",1000),listDocuments(env,"tradeLedger",1000)
    ]);
    const kycRequests=kycRows.filter(x=>x.uid===uid).map(x=>({id:x.id,uid:x.uid,status:x.status,createdAt:x.submittedAt,reviewedAt:x.reviewedAt}));
    const account=authUsers.find(x=>x.uid===uid);
    if(!account){const e=new Error("User account not found");e.status=404;throw e;}
    const profile=profiles.find(x=>x.id===uid)||{};
    const byNewest=items=>items.filter(x=>x.uid===uid).sort((a,b)=>String(b.createdAt||b.updatedAt||"").localeCompare(String(a.createdAt||a.updatedAt||"")));
    const customerTransfers=walletTransfers.filter(x=>x.senderUid===uid||x.recipientUid===uid)
      .sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
    return {success:true,user:{...profile,...account,accountStatus:account.disabled?"suspended":(profile.accountStatus||"active")},
      wallets:wallets.filter(x=>x.uid===uid),walletRequests:byNewest(walletRequests),
      walletLedger:byNewest(walletLedger),walletConversions:byNewest(walletConversions),
      walletTransfers:customerTransfers,trades:byNewest(trades),tradeLedger:byNewest(tradeLedger),
      notifications:byNewest(notifications),userActivity:byNewest(userActivity),
      kycRequests:kycRequests.filter(x=>x.uid===uid),
      supportThreads:supportThreads.filter(x=>x.uid===uid).sort((a,b)=>String(b.updatedAt||"").localeCompare(String(a.updatedAt||"")))};
  }
  const listMatch = path.match(/^\/admin\/(users|wallets|wallet-requests|kyc-requests|support-threads|trades|trade-ledger|audit-logs)$/);
  if (listMatch && request.method === "GET") {
    const collection = ({
      users: "users", wallets: "wallets", "wallet-requests": "walletRequests", "wallet-transfers": "walletTransfers",
      "kyc-requests": "kycSubmissions", "support-threads": "supportThreads",
      trades: "trades", "trade-ledger": "tradeLedger", "audit-logs": "adminAuditLogs"
    })[listMatch[1]];
    if (collection === "kycSubmissions") {
      const rows=await listFirestoreKyc(env);
      const items=await Promise.all(rows.map(async row=>({
        id:row.id,uid:row.uid,email:row.email,legalName:row.legalName,country:row.country,
        documentType:row.documentType,status:row.status,adminNote:row.adminNote,createdAt:row.submittedAt,
        reviewedAt:row.reviewedAt,hasBackDocument:Boolean(row.backPath)
      })));
      return {success:true,items};
    }
    if (collection === "walletRequests") {
      const [items, users, profiles] = await Promise.all([
        listDocuments(env, "walletRequests", 1000), listAuthUsers(env), listDocuments(env, "users", 1000)
      ]);
      const authByUid = new Map(users.map(user => [user.uid, user]));
      const profileByUid = new Map(profiles.map(profile => [profile.id, profile]));
      return { success:true, items:items.map(item => {
        const auth = authByUid.get(item.uid) || {}, profile = profileByUid.get(item.uid) || {};
        return { ...item, email:auth.email || profile.email || "", displayName:profile.displayName || auth.displayName || auth.email || "Customer" };
      }).sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))),
        users: users.filter(user => !user.disabled).map(user => {
          const profile = profileByUid.get(user.uid) || {};
          return { uid:user.uid, email:user.email || profile.email || "", displayName:profile.displayName || user.displayName || user.email || "Customer" };
        }).sort((a,b) => String(a.displayName || "").localeCompare(String(b.displayName || ""))) };
    }
    if (collection === "wallets") {
      const [items, users, ledger] = await Promise.all([listDocuments(env, "wallets", 1000), listAuthUsers(env), listDocuments(env, "walletLedger", 1000)]);
      const userByUid = new Map(users.map(user => [user.uid, user]));
      return { success: true, items: items.map(item => ({ ...item, email: userByUid.get(item.uid)?.email || "", displayName: userByUid.get(item.uid)?.displayName || "" })),
        users: users.filter(user => !user.disabled).map(user => ({ uid: user.uid, email: user.email, displayName: user.displayName })),
        ledger: ledger.sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))).slice(0,100) };
    }
    if (collection === "users") {
      const [authUsers, profiles, wallets] = await Promise.all([listAuthUsers(env), listDocuments(env, "users", 1000), listDocuments(env, "wallets", 1000)]);
      const byUid = new Map(profiles.map(profile => [profile.id, profile]));
      const walletsByUid = new Map();
      for (const wallet of wallets) {
        if (!wallet.uid) continue;
        if (!walletsByUid.has(wallet.uid)) walletsByUid.set(wallet.uid, []);
        walletsByUid.get(wallet.uid).push(wallet);
      }
      return { success: true, items: authUsers.map(user => {
        const profile = byUid.get(user.uid) || {};
        const holdings = walletsByUid.get(user.uid) || [];
        return { ...profile, ...user, accountStatus: user.disabled ? "suspended" : (profile.accountStatus || "active"), walletRecordCount:holdings.length, walletHoldings:holdings };
      }) };
    }
    if (collection === "supportThreads") {
      const [threads, authUsers, profiles] = await Promise.all([
        listDocuments(env, collection, 500), listAuthUsers(env), listDocuments(env, "users", 1000)
      ]);
      const authByUid = new Map(authUsers.map(user => [user.uid,user]));
      const profileByUid = new Map(profiles.map(profile => [profile.id,profile]));
      return { success:true, items:threads.map(thread => {
        const authUser=authByUid.get(thread.uid)||{}, profile=profileByUid.get(thread.uid)||{};
        return {...thread, customerName:profile.displayName||authUser.displayName||authUser.email||"Customer", email:authUser.email||profile.email||""};
      }), users:authUsers.filter(user=>!user.disabled).map(user=>{const profile=profileByUid.get(user.uid)||{};return {uid:user.uid,email:user.email||profile.email||"",displayName:profile.displayName||user.displayName||user.email||"Customer"};}).sort((a,b)=>String(a.displayName||"").localeCompare(String(b.displayName||""))) };
    }
    return { success: true, items: await listDocuments(env, collection, 100) };
  }
  const supportMessagesMatch = path.match(/^\/admin\/support-threads\/([^/]+)\/messages$/);
  if (supportMessagesMatch && request.method === "GET") {
    const id = decodeURIComponent(supportMessagesMatch[1]);
    const thread = await getDocument(env, "supportThreads", id);
    if (!thread) { const e = new Error("Support conversation not found"); e.status = 404; throw e; }
    const [messages, authUsers, profiles] = await Promise.all([
      listDocuments(env, "supportMessages", 500), listAuthUsers(env), listDocuments(env, "users", 1000)
    ]);
    const authUser = authUsers.find(user => user.uid === thread.uid) || {};
    const profile = profiles.find(user => user.id === thread.uid) || {};
    const customerName = profile.displayName || authUser.displayName || authUser.email || "Customer";
    const enrichedThread = { ...thread, customerName, email: authUser.email || profile.email || "" };
    return { success:true, thread:enrichedThread, messages:messages.filter(item => item.threadId === id).sort((a,b) => String(a.createdAt||"").localeCompare(String(b.createdAt||""))) };
  }
  if (request.method === "POST") {
    const body = await readBody(request);
    let match;
    const tradeReviewMatch = path.match(/^\/admin\/trade-settlements\/([^/]+)\/review$/);
    if (tradeReviewMatch) {
      const error = new Error("Timed trades settle automatically from the server-recorded market price. Manual outcome changes are disabled.");
      error.status = 409;
      throw error;
    }
    const supportPresenceMatch = path.match(/^\/admin\/support-threads\/([^/]+)\/presence$/);
    if (supportPresenceMatch) {
      const id = decodeURIComponent(supportPresenceMatch[1]);
      const thread = await getDocument(env, "supportThreads", id);
      const now = new Date().toISOString();
      const update = buildAdminPresenceUpdate(thread, admin.uid, body, now);
      if (!update) { const e = new Error("Support conversation not found"); e.status = 404; throw e; }
      await patchDocument(env, "supportThreads", id, update);
      return { success:true, online:update.adminOnline, typing:update.adminTyping, lastSeen:now };
    }
    const supportReadMatch = path.match(/^\/admin\/support-threads\/([^/]+)\/read$/);
    if (supportReadMatch) {
      const id=decodeURIComponent(supportReadMatch[1]);
      const thread=await getDocument(env,"supportThreads",id);
      if(!thread){const e=new Error("Support conversation not found");e.status=404;throw e;}
      await patchDocument(env,"supportThreads",id,{unreadByAdmin:false});
      return {success:true,read:true};
    }
    if (path === "/admin/trade-controls/payout-schedule") {
      const submitted = Array.isArray(body.durationPayoutTiers) ? body.durationPayoutTiers : [];
      if (submitted.length !== QUICK_TRADE_TIERS.length) throw new Error("All six stake tiers must be supplied.");
      const durationPayoutTiers = submitted.map((item, index) => {
        const rate = Number(item?.rate), seconds = Number(item?.seconds);
        if (!Number.isFinite(rate) || rate < 1 || rate > 100) throw new Error("Each payout rate must be between 1% and 100%.");
        if (!Number.isInteger(seconds) || seconds < 10 || seconds > 3600) throw new Error("Each duration must be a whole number between 10 and 3,600 seconds.");
        return { min: QUICK_TRADE_TIERS[index].min, max: QUICK_TRADE_TIERS[index].max, rate, seconds, label: QUICK_TRADE_TIERS[index].label };
      });
      const current = await getDocument(env, "platformSettings", "tradeControls");
      const now = new Date().toISOString();
      const updated = {
        enabled: current?.enabled === true,
        quickTradesEnabled: current?.quickTradesEnabled === true,
        minOrderUsdt: current?.minOrderUsdt ?? 100,
        maxOrderUsdt: current?.maxOrderUsdt ?? 100000,
        allowedAssets: Array.isArray(current?.allowedAssets) ? current.allowedAssets : [...QUICK_TRADE_ASSETS],
        executionMode: "customer_orders",
        settlementMode: "server_market_price",
        durationPayoutTiers,
        updatedAt: now,
        updatedBy: admin.uid
      };
      const write = current
        ? updateFirestoreWrite("platformSettings", "tradeControls", updated, current._updateTime)
        : createFirestoreWrite("platformSettings", "tradeControls", updated);
      await commitFirestoreWrites(env, [write]);
      await createAudit(env, admin.uid, "trade_controls.payout_schedule_updated", "tradeControls", { durationPayoutTiers });
      return { success: true, durationPayoutTiers };
    }
    const userTradeControlMatch = path.match(/^\/admin\/trade-controls\/users\/([^/]+)$/);
    if (userTradeControlMatch) {
      const uid = decodeURIComponent(userTradeControlMatch[1]);
      const authUser = (await listAuthUsers(env)).find(user => user.uid === uid && !user.disabled);
      if (!authUser) { const e = new Error("Registered customer not found or disabled."); e.status = 404; throw e; }
      if (typeof body.tradingEnabled !== "boolean") throw new Error("Choose whether this customer is allowed to trade.");
      const minOrderUsdt = body.minOrderUsdt === "" || body.minOrderUsdt == null ? null : Number(body.minOrderUsdt);
      const maxOrderUsdt = body.maxOrderUsdt === "" || body.maxOrderUsdt == null ? null : Number(body.maxOrderUsdt);
      if (minOrderUsdt !== null && (!Number.isFinite(minOrderUsdt) || minOrderUsdt < 1 || minOrderUsdt > 10000000)) throw new Error("Customer minimum order must be between 1 and 10,000,000 USDT.");
      if (maxOrderUsdt !== null && (!Number.isFinite(maxOrderUsdt) || maxOrderUsdt < 1 || maxOrderUsdt > 100000000)) throw new Error("Customer maximum order must be between 1 and 100,000,000 USDT.");
      if (minOrderUsdt !== null && maxOrderUsdt !== null && maxOrderUsdt < minOrderUsdt) throw new Error("Customer maximum order must be at least the minimum.");
      const now = new Date().toISOString();
      const record = { uid, tradingEnabled:body.tradingEnabled, minOrderUsdt, maxOrderUsdt, updatedAt:now, updatedBy:admin.uid };
      const existing = await getDocument(env, "userTradeControls", uid);
      if (existing) await patchDocument(env, "userTradeControls", uid, record);
      else await createDocument(env, "userTradeControls", record, uid);
      await createAudit(env, admin.uid, "user_trade_controls.updated", uid, record);
      return { success:true, control:record };
    }
    if (path === "/admin/trade-controls") {
      const minOrderUsdt = Number(body.minOrderUsdt);
      const maxOrderUsdt = Number(body.maxOrderUsdt);
      const allowedAssets = Array.isArray(body.allowedAssets)
        ? [...new Set(body.allowedAssets.map(value => String(value).trim().toUpperCase()))]
        : [];
      if (!Number.isFinite(minOrderUsdt) || minOrderUsdt < 1 || minOrderUsdt > 10000000) throw new Error("Minimum order value must be between 1 and 10,000,000 USDT.");
      if (!Number.isFinite(maxOrderUsdt) || maxOrderUsdt < minOrderUsdt || maxOrderUsdt > 100000000) throw new Error("Maximum order value must be at least the minimum and no more than 100,000,000 USDT.");
      if (!allowedAssets.length || allowedAssets.length > 100 || allowedAssets.some(asset => !/^[A-Z0-9]{2,15}$/.test(asset))) throw new Error("Enter between 1 and 100 valid asset symbols, separated by commas.");
      const current = await getDocument(env, "platformSettings", "tradeControls");
      const now = new Date().toISOString();
      const controls = {
        enabled: body.enabled === true,
        quickTradesEnabled: body.quickTradesEnabled === true,
        minOrderUsdt,
        maxOrderUsdt,
        allowedAssets,
        durationPayoutTiers: quickTradeTiersFromControls(current).map(({ min, max, rate, seconds, label }) => ({ min, max, rate, seconds, label })),
        executionMode: "customer_orders",
        settlementMode: "server_market_price",
        updatedAt: now,
        updatedBy: admin.uid
      };
      const write = current
        ? updateFirestoreWrite("platformSettings", "tradeControls", controls, current._updateTime)
        : createFirestoreWrite("platformSettings", "tradeControls", controls);
      await commitFirestoreWrites(env, [write]);
      await createAudit(env, admin.uid, "trade_controls.updated", "tradeControls", {
        enabled: controls.enabled, quickTradesEnabled: controls.quickTradesEnabled, minOrderUsdt, maxOrderUsdt, allowedAssets, executionMode: controls.executionMode, settlementMode: controls.settlementMode
      });
      return { success: true, controls };
    }
    if (path === "/admin/notifications") {
      const title = String(body.title || "").trim().slice(0,120);
      const message = String(body.message || "").trim().slice(0,4000);
      const uid = String(body.uid || "").trim();
      const audience = body.audience === "all" ? "all" : "user";
      if (!title || !message) throw new Error("Enter a notification title and message");
      let recipients;
      if (audience === "all") recipients = (await listAuthUsers(env)).filter(user => !user.disabled).map(user => user.uid);
      else {
        if (!uid) throw new Error("Choose a registered user");
        const target = await getDocument(env,"users",uid);
        const authUser = (await listAuthUsers(env)).find(user => user.uid === uid);
        if (!authUser || authUser.disabled) throw new Error("The selected customer account is unavailable");
        recipients = [uid];
      }
      if (!recipients.length) throw new Error("No eligible recipients were found");
      if (recipients.length > 1000) throw new Error("Audience is too large for one notification batch");
      const createdAt = new Date().toISOString();
      for (const recipient of recipients) {
        await createDocument(env,"notifications",{uid:recipient,title,body:message,message,type:"admin",read:false,createdAt,createdBy:admin.uid});
      }
      await createAudit(env,admin.uid,"notification.sent",audience === "all" ? "all-users" : uid,{recipientCount:recipients.length,title});
      return {success:true,recipientCount:recipients.length};
    }
    if (path === "/admin/support-threads/direct") {
      const uid=String(body.uid||"").trim();
      const subject=String(body.subject||"").trim().slice(0,120);
      const message=String(body.message||"").trim().slice(0,4000);
      if(!uid||!subject||!message)throw new Error("Choose a customer and enter a subject and message.");
      const [authUsers,profiles]=await Promise.all([listAuthUsers(env),listDocuments(env,"users",1000)]);
      const authUser=authUsers.find(user=>user.uid===uid&&!user.disabled);
      if(!authUser) {const e=new Error("The selected customer account is unavailable.");e.status=404;throw e;}
      const profile=profiles.find(user=>user.id===uid)||{};
      const now=new Date().toISOString();
      const thread=await createDocument(env,"supportThreads",{uid,subject,status:"open",createdAt:now,updatedAt:now,lastMessage:message.slice(0,240),lastSender:"admin",unreadByAdmin:false,unreadByUser:true,createdBy:admin.uid,directMessage:true});
      const saved=await createDocument(env,"supportMessages",{threadId:thread.id,uid,senderUid:admin.uid,senderRole:"admin",message,createdAt:now,edited:false});
      await createAudit(env,admin.uid,"support.direct_message_sent",thread.id,{uid,subject});
      await createUserActivity(env,uid,"support_message","BIBYT Support sent you a private message",{threadId:thread.id});
      return {success:true,thread:{...thread,customerName:profile.displayName||authUser.displayName||authUser.email||"Customer",email:authUser.email||profile.email||""},message:saved};
    }
    if (path === "/admin/communications") {
      const title=String(body.title||"").trim().slice(0,120);
      const message=String(body.message||"").trim().slice(0,4000);
      const uid=String(body.uid||"").trim();
      const audience=body.audience==="all"?"all":"user";
      const includeInbox=body.includeInbox!==false;
      const sendEmail=body.sendEmail===true;
      if(!title||!message)throw new Error("Enter an email subject and message.");
      if(!includeInbox&&!sendEmail)throw new Error("Choose at least one delivery method.");
      const authUsers=await listAuthUsers(env);
      let recipients;
      if(audience==="all")recipients=authUsers.filter(user=>!user.disabled);
      else {if(!uid)throw new Error("Choose a registered customer.");const target=authUsers.find(user=>user.uid===uid&&!user.disabled);if(!target)throw new Error("The selected customer account is unavailable.");recipients=[target];}
      if(!recipients.length)throw new Error("No eligible recipients were found.");
      if(recipients.length>100)throw new Error("Send to a maximum of 100 customers at a time.");
      const gmailMailbox=sendEmail?await getDocument(env,"gmailOAuth","support-mailbox"):null;
      const emailConfigured=Boolean(gmailMailbox?.connected);
      let inboxSent=0,emailSent=0,emailFailed=0,emailSkipped=0;
      const createdAt=new Date().toISOString();
      for(const recipient of recipients){
        if(includeInbox){await createDocument(env,"notifications",{uid:recipient.uid,title,body:message,message,type:"admin",read:false,createdAt,createdBy:admin.uid});inboxSent++;}
        if(sendEmail){
          if(!emailConfigured||!recipient.email){emailSkipped++;continue;}
          try{
            await sendGmailMessage(env,{getDocument},recipient.email,title,message);
            emailSent++;
          }catch{emailFailed++;}
        }
      }
      await createAudit(env,admin.uid,"communication.sent",audience==="all"?"all-users":uid,{recipientCount:recipients.length,inboxSent,emailSent,emailFailed,emailSkipped,title});
      return {success:true,recipientCount:recipients.length,inboxSent,emailSent,emailFailed,emailSkipped,emailConfigured};
    }
    const supportReplyMatch = path.match(/^\/admin\/support-threads\/([^/]+)\/messages$/);
    if (supportReplyMatch) {
      const id = decodeURIComponent(supportReplyMatch[1]);
      const thread = await getDocument(env, "supportThreads", id);
      if (!thread) { const e = new Error("Support conversation not found"); e.status = 404; throw e; }
      const message = String(body.message || "").trim().slice(0,4000);
      if (!message) throw new Error("Enter a reply");
      const now = new Date().toISOString();
      const saved = await createDocument(env, "supportMessages", { threadId:id, uid:thread.uid, senderUid:admin.uid, senderRole:"admin", message, createdAt:now, edited:false });
      await patchDocument(env, "supportThreads", id, { updatedAt:now, lastMessage:message.slice(0,240), lastSender:"admin", status:"pending", unreadByAdmin:false, unreadByUser:true });
      await createAudit(env, admin.uid, "support.reply_sent", id, { uid:thread.uid });
      await createUserActivity(env, thread.uid, "support_reply", "BIBYT Support replied to your conversation", { threadId:id });
      return { success:true, message:saved };
    }
    const supportEditMatch = path.match(/^\/admin\/support-messages\/([^/]+)\/edit$/);
    if (supportEditMatch) {
      const id = decodeURIComponent(supportEditMatch[1]);
      const current = await getDocument(env, "supportMessages", id);
      if (!current) { const e = new Error("Message not found"); e.status = 404; throw e; }
      const message = String(body.message || "").trim().slice(0,4000);
      if (!message) throw new Error("Message cannot be empty");
      await patchDocument(env, "supportMessages", id, { message, edited:true, editedAt:new Date().toISOString(), editedBy:admin.uid });
      await createAudit(env, admin.uid, "support.message_edited", id, { threadId:current.threadId });
      return { success:true, id, edited:true };
    }
    if ((match = path.match(/^\/admin\/users\/([^/]+)\/status$/))) {
      const uid = decodeURIComponent(match[1]);
      if (!["active", "suspended"].includes(body.status)) throw new Error("Status must be active or suspended");
      if (uid === admin.uid && body.status === "suspended") throw new Error("You cannot suspend your own administrator account");
      const targetAdmin = await getDocument(env, "admins", uid);
      if (targetAdmin?.enabled === true) throw new Error("An enabled administrator cannot be suspended from the user list. Use a separately authorized admin-role change.");
      const token = await getGoogleAccessToken(env);
      const response = await fetch(IDENTITY_ROOT + "/accounts:update", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ localId: uid, disableUser: body.status === "suspended" })
      });
      if (!response.ok) throw new Error("Firebase Authentication account status update failed");
      await upsertUserStatus(env, uid, {
        accountStatus: body.status, adminUpdatedAt: new Date().toISOString(), adminUpdatedBy: admin.uid
      });
      await createAudit(env, admin.uid, "user.status_changed", uid, { status: body.status });
      await createUserActivity(env, uid, "account_status", "Account status changed to " + body.status, { status:body.status, actorUid:admin.uid });
      return { success: true, uid, status: body.status };
    }
    if ((match = path.match(/^\/admin\/wallet-requests\/([^/]+)\/review$/))) {
      const id = decodeURIComponent(match[1]);
      const current = await getDocument(env, "walletRequests", id);
      if (!current) throw new Error("Wallet request not found");
      if (current.type === "withdrawal") {
      if (current.status === "completed") {
        const completedLedger = await getDocument(env, "walletLedger", "wd_" + id);
        if (completedLedger) return { success: true, id, status: "completed", payoutTxid: completedLedger.payoutTxid, alreadyProcessed: true };
        const inconsistent = new Error("Completed withdrawal is missing its wallet ledger record. Manual reconciliation is required.");
        inconsistent.status = 409; throw inconsistent;
      }
      if (!["pending", "approved"].includes(current.status)) {
        const e = new Error("Only pending or approved withdrawals can be reviewed.");
        e.status = 409; throw e;
      }
      const wallets = (await queryDocuments(env, "wallets", "uid", current.uid, 100))
        .filter(item => String(item.asset || item.coin || "").toUpperCase() === String(current.asset || "").toUpperCase());
      if (wallets.length !== 1) { const e = new Error("Withdrawal wallet record is missing or duplicated. Reconcile it before review."); e.status = 409; throw e; }
      const wallet = wallets[0], decimals = assetDecimals(current.asset);
      if (wallet.available !== undefined || wallet.total !== undefined) { const e = new Error("Legacy wallet fields must be reconciled before withdrawal settlement."); e.status = 409; throw e; }
      const amountUnits = decimalAmountToUnits(String(current.amount), decimals);
      const balanceUnits = decimalAmountToUnits(String(wallet.balance ?? "0"), decimals);
      const reservedUnits = decimalAmountToUnits(String(wallet.reserved ?? "0"), decimals);
      if (reservedUnits < amountUnits || balanceUnits < amountUnits) { const e = new Error("Reserved amount does not match this withdrawal. Manual reconciliation required."); e.status = 409; throw e; }
      const now = new Date().toISOString();

      if (body.status === "rejected") {
        const nextReserved = reservedUnits - amountUnits;
        const writes = [
          updateFirestoreWrite("walletRequests", id, {
            status: "rejected", reserved: false, reviewedAt: now, reviewedBy: admin.uid,
            updatedAt: now, adminNote: String(body.adminNote || "").slice(0,500)
          }, current._updateTime),
          updateFirestoreWrite("wallets", wallet.id, {
            uid: current.uid, asset: String(current.asset).toUpperCase(),
            balance: Number(balanceUnits)/(10**decimals), reserved: Number(nextReserved)/(10**decimals), updatedAt: now
          }, wallet._updateTime),
          createFirestoreWrite("adminAuditLogs", crypto.randomUUID(), {
            actorUid: admin.uid, action: "wallet_request.withdrawal_rejected", targetId: id,
            details: { uid: current.uid, asset: current.asset, amount: current.amount, reason: String(body.adminNote || "").slice(0,500) }, createdAt: now
          }),
          createFirestoreWrite("userActivity", crypto.randomUUID(), {
            uid: current.uid, type: "withdrawal_rejected",
            description: "Your withdrawal request was rejected and reserved funds were released",
            details: { requestId: id, asset: current.asset, amount: current.amount }, createdAt: now
          }),
          createFirestoreWrite("notifications", crypto.randomUUID(), {
            uid: current.uid, title: "Withdrawal rejected",
            body: "Your withdrawal request was rejected. Reserved funds have been returned to your available balance.",
            message: "Your withdrawal was rejected and funds released.", type: "wallet",
            read: false, relatedId: id, createdAt: now
          })
        ];
        await commitFirestoreWrites(env, writes);
        return { success: true, id, status: "rejected", fundsReleased: true };
      }

      if (body.status === "approved") {
        if (current.status === "approved") return { success: true, id, status: "approved", fundsReserved: true, alreadyProcessed: true };
        if (current.status !== "pending") { const e = new Error("Only pending withdrawals can be approved."); e.status = 409; throw e; }
        const note = String(body.adminNote || "Withdrawal approved; funds remain reserved until the external payout is sent and its transaction reference is recorded.").slice(0,500);
        await commitFirestoreWrites(env, [
          updateFirestoreWrite("walletRequests", id, {
            status: "approved", reserved: true, reviewedAt: now, reviewedBy: admin.uid,
            updatedAt: now, adminNote: note
          }, current._updateTime),
          createFirestoreWrite("adminAuditLogs", crypto.randomUUID(), {
            actorUid: admin.uid, action: "wallet_request.withdrawal_approved", targetId: id,
            details: { uid: current.uid, asset: current.asset, amount: current.amount, network: current.network, destinationAddress: current.destinationAddress, fundsRemainReserved: true },
            createdAt: now
          }),
          createFirestoreWrite("userActivity", crypto.randomUUID(), {
            uid: current.uid, type: "withdrawal_approved",
            description: "Your withdrawal was approved; the amount remains reserved while payout is being arranged",
            details: { requestId: id, asset: current.asset, amount: current.amount }, createdAt: now
          }),
          createFirestoreWrite("notifications", crypto.randomUUID(), {
            uid: current.uid, title: "Withdrawal approved",
            body: "Your withdrawal was approved and is awaiting payout. The amount remains reserved.",
            message: "Your withdrawal is approved and awaiting payout.", type: "wallet",
            read: false, relatedId: id, createdAt: now
          })
        ]);
        return { success: true, id, status: "approved", fundsReserved: true };
      }

      if (body.status === "completed") {
        if (current.status !== "approved") { const e = new Error("Approve the withdrawal before confirming its payout."); e.status = 409; throw e; }
        const payoutTxid = String(body.payoutTxid || body.txid || "").trim();
        if (!/^[A-Za-z0-9:_-]{20,180}$/.test(payoutTxid)) {
          const e = new Error("A valid external network transaction ID is required to record a payout."); e.status = 400; throw e;
        }
        const priorPayouts = await queryDocuments(env, "walletLedger", "payoutTxid", payoutTxid, 100);
        if (priorPayouts.some(entry => entry.requestId !== id)) {
          const e = new Error("This payout transaction ID is already recorded against another withdrawal."); e.status = 409; throw e;
        }
        const nextBalance = balanceUnits - amountUnits;
        const nextReserved = reservedUnits - amountUnits;
        const balanceAfter = Number(nextBalance) / (10 ** decimals);
        const amount = Number(amountUnits) / (10 ** decimals);
        const note = String(body.adminNote || "Administrator confirms that the external payout was sent. Transaction reference recorded; not independently verified by the Worker.").slice(0,500);
        const ledgerId = "wd_" + id;
        const writes = [
          updateFirestoreWrite("walletRequests", id, {
            status: "completed", reserved: false, reviewedAt: current.reviewedAt || now,
            reviewedBy: current.reviewedBy || admin.uid, completedAt: now, completedBy: admin.uid,
            payoutTxid, payoutVerification: "admin_attested", settlementType: "external_transaction_reference",
            balanceAfter, updatedAt: now, adminNote: note
          }, current._updateTime),
          updateFirestoreWrite("wallets", wallet.id, {
            uid: current.uid, asset: String(current.asset).toUpperCase(),
            balance: balanceAfter, reserved: Number(nextReserved) / (10 ** decimals), updatedAt: now
          }, wallet._updateTime),
          createFirestoreWrite("walletLedger", ledgerId, {
            uid: current.uid, walletId: wallet.id, type: "withdrawal",
            asset: String(current.asset).toUpperCase(), amount, signedAmount: -amount,
            balanceBefore: Number(balanceUnits) / (10 ** decimals), balanceAfter,
            reservedReleased: amount, network: current.network, destinationAddress: current.destinationAddress,
            requestId: id, payoutTxid, payoutVerification: "admin_attested",
            status: "completed", settlementType: "external_transaction_reference",
            reviewedAt: current.reviewedAt || now, reviewedBy: current.reviewedBy || admin.uid,
            completedAt: now, completedBy: admin.uid, adminNote: note,
            createdAt: now, createdBy: admin.uid
          }),
          createFirestoreWrite("adminAuditLogs", crypto.randomUUID(), {
            actorUid: admin.uid, action: "wallet_request.withdrawal_payout_recorded",
            targetId: id, details: {
              uid: current.uid, asset: current.asset, amount, network: current.network,
              destinationAddress: current.destinationAddress, payoutTxid,
              payoutVerification: "admin_attested"
            }, createdAt: now
          }),
          createFirestoreWrite("userActivity", crypto.randomUUID(), {
            uid: current.uid, type: "withdrawal_completed",
            description: "Your withdrawal payout was recorded with its external transaction reference",
            details: { requestId: id, asset: current.asset, amount, network: current.network, payoutTxid },
            createdAt: now
          }),
          createFirestoreWrite("notifications", crypto.randomUUID(), {
            uid: current.uid, title: "Withdrawal payout recorded",
            body: "Your withdrawal was marked completed with the submitted network transaction reference.",
            message: "Your withdrawal payout reference is available in Wallet history.", type: "wallet",
            read: false, relatedId: id, createdAt: now
          })
        ];
        await commitFirestoreWrites(env, writes);
        return { success: true, id, status: "completed", payoutTxid, balanceAfter, payoutVerification: "admin_attested" };
      }
      const invalid = new Error("Choose approve, reject or confirm a sent payout with its transaction ID.");
      invalid.status = 400; throw invalid;
    }
      if (body.status === "approved") {
        if (current.status === "approved") {
          const existingLedger = await getDocument(env, "walletLedger", id);
          if (existingLedger) return { success: true, id, status: "approved", alreadyCredited: true };
          const inconsistent = new Error("This request is marked approved but its wallet ledger entry is missing. Manual reconciliation is required.");
          inconsistent.status = 409;
          throw inconsistent;
        }
        if (current.status !== "pending" || current.type !== "deposit") {
          const invalid = new Error("Only pending deposit requests can be credited through this approval endpoint. Withdrawals require a separate payout settlement.");
          invalid.status = 409;
          throw invalid;
        }
        // Shared-address payments cannot identify their sender on-chain.
        // Require an explicit administrator attestation and an audit note before
        // any shared-address deposit can be credited. Chain verification below
        // is repeated immediately before the atomic wallet/ledger commit.
        if (current.addressMode === "shared") {
          const attributionNote = String(body.adminNote || "").trim();
          if (body.sharedAddressAttributionConfirmed !== true || attributionNote.length < 8) {
            const attribution = new Error("Before crediting a shared-address deposit, confirm that you independently matched the payment to this customer and enter an audit note of at least 8 characters. No balance was changed.");
            attribution.status = 409;
            throw attribution;
          }
        }
        if (env.ENABLE_VERIFIED_DEPOSIT_CREDITS !== "true") {
          const disabled = new Error("Verified deposit crediting is not enabled for this BIBYT environment. No wallet balance was changed.");
          disabled.status = 503;
          throw disabled;
        }
        const verification = await verifyStoredDeposit(env, current);
        if (!verification.verified) {
          await patchDocument(env, "walletRequests", id, {
            chainStatus: verification.status,
            confirmations: verification.confirmations,
            requiredConfirmations: verification.requiredConfirmations,
            updatedAt: new Date().toISOString()
          });
          const waiting = new Error("The transaction is still confirming on its blockchain network. The wallet has not been credited.");
          waiting.status = 409;
          throw waiting;
        }
        const asset = String(current.asset).toUpperCase();
        const existingWallets = (await queryDocuments(env, "wallets", "uid", current.uid, 100))
          .filter(item => String(item.asset || item.coin || "").toUpperCase() === asset);
        if (existingWallets.length > 1) {
          const conflict = new Error("More than one wallet record exists for this user and asset. Reconcile the existing records before crediting this deposit.");
          conflict.status = 409;
          throw conflict;
        }
        const wallet = existingWallets[0] || null;
        const walletId = wallet?.id || (current.uid + "_" + asset);
        const decimals = assetDecimals(asset);
        const amountUnits = decimalAmountToUnits(current.amount, decimals);
        // Only the canonical "balance" field may be used for financial writes.
        // Legacy available/total fields must be explicitly migrated before credits
        // are enabled; silently choosing one can overwrite or double-count funds.
        if (wallet && (wallet.available !== undefined || wallet.total !== undefined)) {
          const legacy = new Error("This wallet still contains legacy available/total balance fields. Reconcile it to the canonical balance field before any credit. No balance was changed.");
          legacy.status = 409;
          throw legacy;
        }
        const oldBalance = wallet?.balance ?? "0";
        const oldUnits = decimalAmountToUnits(String(oldBalance), decimals);
        const newUnits = oldUnits + amountUnits;
        if (newUnits > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Wallet balance exceeds the safe accounting limit.");
        const balanceAfter = Number(newUnits) / (10 ** decimals);
        const now = new Date().toISOString();
        const requestUpdate = {
          status: "approved", chainStatus: "verified",
          confirmations: verification.confirmations,
          requiredConfirmations: verification.requiredConfirmations,
          reviewedAt: now, reviewedBy: admin.uid,
          creditedAt: now, walletId, balanceAfter, updatedAt: now,
          adminNote: String(body.adminNote || "").slice(0, 500),
          attributionStatus: current.addressMode === "shared" ? "admin_confirmed" : (current.attributionStatus || "address_assigned"),
          attributionConfirmedBy: current.addressMode === "shared" ? admin.uid : undefined,
          attributionConfirmedAt: current.addressMode === "shared" ? now : undefined
        };
        const walletUpdate = {
          uid: current.uid, asset: String(current.asset).toUpperCase(),
          balance: balanceAfter, reserved: Number(wallet?.reserved || 0), updatedAt: now
        };
        const ledger = {
          uid: current.uid, walletId, type: "deposit", asset: String(current.asset).toUpperCase(),
          amount: Number(amountUnits) / (10 ** decimals), balanceAfter,
          network: current.network, txid: current.txid, requestId: id,
          status: "completed", createdAt: now, createdBy: admin.uid
        };
        const writes = [
          updateFirestoreWrite("walletRequests", id, requestUpdate, current._updateTime),
          wallet
            ? updateFirestoreWrite("wallets", walletId, walletUpdate, wallet._updateTime)
            : createFirestoreWrite("wallets", walletId, walletUpdate),
          createFirestoreWrite("walletLedger", id, ledger),
          createFirestoreWrite("adminAuditLogs", crypto.randomUUID(), {
            actorUid: admin.uid, action: "wallet_request.deposit_approved",
            targetId: id, details: { uid: current.uid, asset: current.asset, amount: current.amount, txid: current.txid },
            createdAt: now
          }),
          createFirestoreWrite("userActivity", crypto.randomUUID(), {
            uid: current.uid, type: "deposit_credited",
            description: "Your verified deposit was credited to your wallet",
            details: { requestId: id, asset: current.asset, amount: current.amount },
            createdAt: now
          }),
          createFirestoreWrite("notifications", crypto.randomUUID(), {
            uid: current.uid, title: "Deposit received",
            body: "Your verified deposit has been credited to your wallet.",
            message: "Your verified deposit has been credited to your wallet.",
            type: "wallet", read: false, relatedId: id, createdAt: now
          })
        ];
        await commitFirestoreWrites(env, writes);
        return { success: true, id, status: "approved", asset: current.asset, amount: current.amount, balanceAfter };
      }
      if (body.status !== "rejected") throw new Error("Wallet request status must be approved or rejected");
      if (current.status !== "pending") throw new Error("Only pending wallet requests can be reviewed");
      await patchDocument(env, "walletRequests", id, {
        status: "rejected", reviewedAt: new Date().toISOString(), reviewedBy: admin.uid,
        adminNote: String(body.adminNote || "").slice(0, 500)
      });
      await createAudit(env, admin.uid, "wallet_request.rejected", id, { uid: current.uid, type: current.type });
      await createUserActivity(env, current.uid, "wallet_request", (current.type || "Wallet") + " request rejected", { requestId:id, type:current.type });
      return { success: true, id, status: "rejected" };
    }
    if ((match = path.match(/^\/admin\/kyc-requests\/([^/]+)\/review$/))) {
      const id = decodeURIComponent(match[1]);
      if (!["approved", "rejected"].includes(body.status)) throw new Error("KYC status must be approved or rejected");
      const current=await getDocument(env,"kycSubmissions",id);
      if (!current || current.status !== "pending") throw new Error("Only pending KYC submissions can be reviewed");
      const reviewedAt=new Date().toISOString();
      await patchDocument(env,"kycSubmissions",id,{status:body.status,reviewedAt,reviewedBy:admin.uid,adminNote:String(body.adminNote||"").slice(0,500)});
      await createAudit(env, admin.uid, "kyc.reviewed", id, { uid: current.uid, status: body.status });
      await createUserActivity(env, current.uid, "kyc_review", "KYC status changed to " + body.status, { requestId:id, status:body.status });
      return { success: true, id, status: body.status };
    }
    if ((match = path.match(/^\/admin\/support-threads\/([^/]+)\/status$/))) {
      const id = decodeURIComponent(match[1]);
      if (!["open", "pending", "closed"].includes(body.status)) throw new Error("Invalid support status");
      await patchDocument(env, "supportThreads", id, {
        status: body.status, updatedAt: new Date().toISOString(), assignedTo: admin.uid
      });
      await createAudit(env, admin.uid, "support.status_changed", id, { status: body.status });
      return { success: true, id, status: body.status };
    }
  }
  const e = new Error("Endpoint not found"); e.status = 404; throw e;
}
export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(settleDueQuickTrades(env));
    ctx.waitUntil(settleDueDemoTrades(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const requestOrigin = request.headers.get("Origin") || "";
    if (requestOrigin && !ALLOWED_ORIGINS.has(requestOrigin)) return new Response("Origin not allowed", { status: 403 });
    const origin = ALLOWED_ORIGINS.has(requestOrigin) ? requestOrigin : "https://bibyt-exchange.web.app";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Origin"
    }});
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ success: true, service: "BIBYT Admin API", status: "online", version: "2.0.0" }, 200, origin);
    }
    if (url.pathname === "/auth/gmail/callback") {
      return handleGmailCallback(request, env, { getDocument, createDocument, patchDocument, createAudit });
    }
    if (url.pathname.startsWith('/kyc/')) {
      try { const claims=await requireUser(request); const result=await handleKycUser(request,env,url,claims); return json(result,200,origin); }
      catch(error) { const status=error.status || 400; return json({success:false,error:error.message||'KYC request failed'},status,origin); }
    }
    if (url.pathname === "/market/ticker" && request.method === "GET") {
      const hosts = ["https://data-api.binance.vision", "https://api.binance.com", "https://api1.binance.com", "https://api2.binance.com", "https://api3.binance.com", "https://api4.binance.com"];
      const readTickerFeed = async (path) => {
        const responses = hosts.map(async host => {
          const upstream = await fetch(host + path, {
            headers: { "Accept": "application/json" },
            cf: { cacheTtl: 5, cacheEverything: true },
            signal: AbortSignal.timeout(8000)
          });
          if (!upstream.ok) throw new Error("Market source returned " + upstream.status);
          const payload = await upstream.json();
          if (!Array.isArray(payload) || !payload.length) throw new Error("Market source returned no tickers");
          return payload;
        });
        return await Promise.any(responses);
      };
      try {
        let tickers;
        let source = "Binance Spot · 24h ticker";
        try {
          tickers = await readTickerFeed("/api/v3/ticker/24hr");
        } catch (_) {
          // Last-resort public price endpoint keeps the market list usable during
          // regional 24-hour ticker outages; unavailable 24h fields stay blank.
          tickers = await readTickerFeed("/api/v3/ticker/price");
          source = "Binance Spot · price fallback";
        }
        const items = tickers
          .filter(item => typeof item.symbol === "string" && item.symbol.endsWith("USDT") && Number(item.lastPrice ?? item.price) > 0)
          .map(item => ({
            symbol: item.symbol,
            lastPrice: item.lastPrice ?? item.price,
            priceChangePercent: item.priceChangePercent ?? null,
            quoteVolume: item.quoteVolume ?? null
          }));
        if (!items.length) throw new Error("No USDT market prices were returned");
        return json({ success: true, source, items, updatedAt: new Date().toISOString() }, 200, origin);
      } catch (error) {
        return json({ success: false, error: "Live Binance market data is temporarily unavailable. Please retry shortly." }, 503, origin);
      }
    }
    if (url.pathname.startsWith("/wallet/") &&
        url.pathname.replace(/\/+$/, "") !== "/wallet/deposit-addresses") {
      try {
        const claims = await requireUser(request);
        const result = await handleWalletUser(request, env, url, claims);
        return json(result, 200, origin);
      } catch (error) {
        const status = error.status || (error.message?.includes("not found") ? 404 : 400);
        return json({ success: false, error: error.message || "Wallet request failed" }, status, origin);
      }
    }
    const supportUploadMatch=url.pathname.match(/^\/support\/threads\/([^/]+)\/attachments$/);
    const supportDownloadMatch=url.pathname.match(/^\/support\/threads\/([^/]+)\/attachments\/([^/]+)$/);
    if (supportUploadMatch || (supportDownloadMatch && request.method==="GET")) {
      try {
        const claims=await requireUser(request);
        const threadId=decodeURIComponent((supportUploadMatch||supportDownloadMatch)[1]);
        const thread=await getDocument(env,"supportThreads",threadId);
        if(!thread || thread.uid!==claims.sub || thread.status==="closed") { const e=new Error("Support conversation unavailable"); e.status=403; throw e; }
        if(supportUploadMatch && request.method==="POST") return json(await supportAttachmentUpload(request,env,thread,claims.sub,"user"),200,origin);
        if(supportDownloadMatch) return await supportAttachmentDownload(env,threadId,decodeURIComponent(supportDownloadMatch[2]),claims.sub,false,origin);
        return json({success:false,error:"Method not allowed"},405,origin);
      } catch(error) { return json({success:false,error:error.message||"Attachment request failed"},error.status||400,origin); }
    }
    if (url.pathname.startsWith("/support/")) {
      try {
        const claims = await requireUser(request);
        const result = await handleSupportUser(request, env, url, claims);
        return json(result, 200, origin);
      } catch (error) {
        const status = error.status || (error.message?.includes("not found") ? 404 : 400);
        return json({ success:false, error:error.message || "Support request failed" }, status, origin);
      }
    }
    if (url.pathname.replace(/\/+$/, "") === "/wallet/deposit-addresses" && request.method === "GET") {
      try {
        const items = await listDocuments(env, "depositAddresses", 100);
        return json({ success: true, items: items.filter(item => item.enabled === true).map(({id,asset,network,address}) => ({
          id, asset, network, address,
          verificationAvailable: isDepositVerificationSupported(asset, network, env),
          creditApprovalEnabled: env.ENABLE_VERIFIED_DEPOSIT_CREDITS === "true"
        })) }, 200, origin);
      } catch (error) {
        return json({ success: false, error: error.message || "Could not load deposit addresses" }, 500, origin);
      }
    }
    if (!url.pathname.startsWith("/admin/")) return json({ success: false, error: "Endpoint not found" }, 404, origin);
    try {
      const admin = await requireAdmin(request, env);
      const adminAttachmentUpload=url.pathname.match(/^\/admin\/support-threads\/([^/]+)\/attachments$/);
      const adminAttachmentDownload=url.pathname.match(/^\/admin\/support-threads\/([^/]+)\/attachments\/([^/]+)$/);
      if(adminAttachmentUpload || (adminAttachmentDownload && request.method==="GET")) {
        const threadId=decodeURIComponent((adminAttachmentUpload||adminAttachmentDownload)[1]);
        const thread=await getDocument(env,"supportThreads",threadId);
        if(!thread) { const e=new Error("Support conversation not found"); e.status=404; throw e; }
        if(adminAttachmentUpload && request.method==="POST") return json(await supportAttachmentUpload(request,env,thread,admin.uid,"admin"),200,origin);
        if(adminAttachmentDownload) return await supportAttachmentDownload(env,threadId,decodeURIComponent(adminAttachmentDownload[2]),admin.uid,true,origin);
        return json({success:false,error:"Method not allowed"},405,origin);
      }
      const kycDocumentMatch = url.pathname.match(/^\/admin\/kyc-requests\/([^/]+)\/document$/);
      if (kycDocumentMatch && request.method === "GET") {
        try {
          const documentResponse = await handleKycAdminDocument(env, decodeURIComponent(kycDocumentMatch[1]), url.searchParams.get("side") || "");
          const headers = new Headers(documentResponse.headers);
          headers.set("Access-Control-Allow-Origin", origin);
          headers.set("Vary", "Origin");
          return new Response(documentResponse.body, { status: documentResponse.status, headers });
        } catch (error) {
          const status = error.status || 400;
          return json({ success: false, error: error.message || "Could not load KYC document" }, status, origin);
        }
      }
      const result = await handleAdmin(request, env, url, admin);
      return json(result, 200, origin);
    } catch (error) {
      const status = error.status || (error.message?.includes("not found") ? 404 : 400);
      return json({ success: false, error: error.message || "Request failed" }, status, origin);
    }
  }
};
