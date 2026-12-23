import {
  BASE_ASSET_DECIMALS,
  QUOTE_ASSET_DECIMALS,
  assetDecimals,
  decimalToUnits,
  quoteUnitsForFill,
  unitsToDecimal
} from "./internal-matching-engine.js";

const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{16,80}$/;
const MARKET_PATTERN = /^([A-Z0-9]{2,15})\/USDT$/;

/**
 * Missing global settings must never silently authorize customer trading.
 * A missing per-user permission inherits the global setting. An explicit
 * per-user false remains a hard deny; legacy records without this field do
 * not accidentally lock an account that the Admin UI shows as enabled.
 */
export function isTradingEnabledByAdmin({ controls, userControls = null, quickTrade = false } = {}) {
  if (!controls || controls.enabled !== true) return false;
  if (quickTrade && controls.quickTradesEnabled !== true) return false;
  if (userControls && userControls.tradingEnabled === false) return false;
  if (userControls && userControls.tradingEnabled !== undefined &&
      userControls.tradingEnabled !== null && userControls.tradingEnabled !== true) return false;
  return true;
}

/**
 * Pure validation for an authenticated customer's limit-order request.
 * It does not reserve funds, persist an order, or match orders.
 */
export function validateCustomerLimitOrderRequest({ uid, body, controls, userControls = null }) {
  if (!String(uid || "").trim()) throw new TypeError("An authenticated customer is required.");
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new TypeError("A valid order request is required.");
  }
  const clientOrderId = String(body.clientOrderId || "").trim();
  if (!ORDER_ID_PATTERN.test(clientOrderId)) {
    throw new TypeError("A valid client order reference is required.");
  }
  const market = String(body.market || "").trim().toUpperCase();
  const match = market.match(MARKET_PATTERN);
  if (!match) throw new TypeError("Only BASE/USDT limit-order markets are supported.");
  const baseAsset = match[1];
  if (!controls || controls.enabled !== true) {
    const error = new Error("Customer limit orders are currently paused by BIBYT administration.");
    error.status = 403;
    throw error;
  }
  if (userControls && userControls.tradingEnabled !== true) {
    const error = new Error("Trading access for this account is paused by BIBYT administration.");
    error.status = 403;
    throw error;
  }
  if (!Array.isArray(controls.allowedAssets) ||
      !controls.allowedAssets.map(value => String(value).toUpperCase()).includes(baseAsset)) {
    const error = new Error("This asset is not enabled for customer limit orders.");
    error.status = 400;
    throw error;
  }
  const side = String(body.side || "").trim().toLowerCase();
  if (!["buy", "sell"].includes(side)) throw new TypeError("Order side must be buy or sell.");
  const baseDecimals = assetDecimals(baseAsset);
  const priceUnits = decimalToUnits(body.limitPrice, QUOTE_ASSET_DECIMALS);
  const quantityUnits = decimalToUnits(body.quantity, baseDecimals);
  if (priceUnits <= 0n || quantityUnits <= 0n) {
    throw new RangeError("Limit price and quantity must be positive.");
  }
  const quoteUnits = quoteUnitsForFill(priceUnits, quantityUnits, baseDecimals);
  if (quoteUnits <= 0n) throw new RangeError("Order value is below the supported precision.");
  const notional = Number(quoteUnits) / (10 ** QUOTE_ASSET_DECIMALS);
  const min = Number(userControls?.minOrderUsdt ?? controls.minOrderUsdt ?? 0);
  const max = Number(userControls?.maxOrderUsdt ?? controls.maxOrderUsdt ?? Number.MAX_SAFE_INTEGER);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min ||
      notional < min || notional > max) {
    const error = new Error("Order value is outside the current BIBYT trading limits.");
    error.status = 400;
    throw error;
  }
  return {
    id: clientOrderId,
    uid: String(uid),
    market,
    baseAsset,
    quoteAsset: "USDT",
    side,
    limitPrice: unitsToDecimal(priceUnits, QUOTE_ASSET_DECIMALS),
    originalQuantity: unitsToDecimal(quantityUnits, baseDecimals),
    remainingQuantity: unitsToDecimal(quantityUnits, baseDecimals),
    quoteAmount: unitsToDecimal(quoteUnits, QUOTE_ASSET_DECIMALS)
  };
}
