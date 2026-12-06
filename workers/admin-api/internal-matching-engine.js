/**
 * BIBYT internal limit-order matching primitives.
 *
 * This module is deliberately pure: it does not read/write Firestore, move
 * balances, or claim a fill has been settled. The Worker must persist the
 * returned order/fill changes with wallet reservations and ledger entries in
 * one conditional Firestore commit before reporting execution to a customer.
 */
export const BASE_ASSET_DECIMALS = 8;
export const QUOTE_ASSET_DECIMALS = 6;

export function assetDecimals(asset) {
  const symbol = String(asset || "").trim().toUpperCase();
  if (["USDT", "USDC", "XRP"].includes(symbol)) return 6;
  if (symbol === "SOL") return 9;
  return BASE_ASSET_DECIMALS;
}
const ACTIVE_ORDER_STATES = new Set(["open", "partially_filled"]);

export function decimalToUnits(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new TypeError("Invalid decimal precision.");
  }
  const text = String(value ?? "").trim();
  const match = text.match(/^(\d+)(?:\.(\d*))?$/);
  if (!match) throw new TypeError("Enter a positive decimal amount without exponent notation.");
  const whole = match[1];
  const fraction = match[2] || "";
  if (fraction.length > decimals) {
    const extra = fraction.slice(decimals);
    if (/[1-9]/.test(extra)) throw new RangeError("Amount exceeds the supported decimal precision.");
  }
  const kept = fraction.slice(0, decimals).padEnd(decimals, "0");
  return BigInt(whole) * (10n ** BigInt(decimals)) + BigInt(kept || "0");
}

export function unitsToDecimal(units, decimals) {
  const amount = BigInt(units);
  if (amount < 0n) throw new RangeError("Negative amounts are not supported.");
  const scale = 10n ** BigInt(decimals);
  const whole = amount / scale;
  const fraction = (amount % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}

export function quoteUnitsForFill(priceUnits, baseQuantityUnits, baseDecimals = BASE_ASSET_DECIMALS) {
  const product = BigInt(priceUnits) * BigInt(baseQuantityUnits);
  const divisor = 10n ** BigInt(baseDecimals);
  // Round half-up to the quote asset's smallest unit.
  return (product + divisor / 2n) / divisor;
}

function compareTimePriority(a, b) {
  const time = String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
  if (time) return time;
  const sequenceA = Number.isSafeInteger(a.sequence) ? a.sequence : Number.MAX_SAFE_INTEGER;
  const sequenceB = Number.isSafeInteger(b.sequence) ? b.sequence : Number.MAX_SAFE_INTEGER;
  if (sequenceA !== sequenceB) return sequenceA - sequenceB;
  return String(a.id).localeCompare(String(b.id));
}

function validateOrder(order, label) {
  if (!order || typeof order !== "object") throw new TypeError(label + " is required.");
  if (!String(order.id || "").trim() || !String(order.uid || "").trim()) {
    throw new TypeError(label + " must include an order ID and customer UID.");
  }
  if (!/^[A-Z0-9]{2,15}\/USDT$/.test(String(order.market || ""))) {
    throw new TypeError(label + " must use a supported BASE/USDT market.");
  }
  if (!["buy", "sell"].includes(order.side)) throw new TypeError(label + " has an invalid side.");
  const baseAsset = String(order.market).split("/")[0];
  const baseDecimals = assetDecimals(baseAsset);
  const price = decimalToUnits(order.limitPrice, QUOTE_ASSET_DECIMALS);
  const remaining = decimalToUnits(order.remainingQuantity, baseDecimals);
  if (price <= 0n || remaining <= 0n) throw new RangeError(label + " price and remaining quantity must be positive.");
  return { price, remaining, baseAsset, baseDecimals };
}

/**
 * Match an incoming limit order against eligible resting orders.
 * Better prices execute first; equal prices use time/sequence/ID priority.
 * Self-trading is excluded. Any unfilled quantity remains open.
 *
 * Amounts in returned fill records are decimal strings to avoid JS float drift.
 */
export function matchLimitOrder(incoming, restingOrders = []) {
  const incomingValues = validateOrder(incoming, "Incoming order");
  if (!Array.isArray(restingOrders)) throw new TypeError("Resting orders must be an array.");

  const oppositeSide = incoming.side === "buy" ? "sell" : "buy";
  const candidates = [];
  const seenIds = new Set([String(incoming.id)]);

  for (const order of restingOrders) {
    if (!order || !ACTIVE_ORDER_STATES.has(order.status)) continue;
    if (String(order.market || "") !== incoming.market || order.side !== oppositeSide) continue;
    if (String(order.uid || "") === String(incoming.uid || "")) continue;
    if (seenIds.has(String(order.id))) throw new TypeError("Duplicate order IDs were supplied to the matcher.");
    seenIds.add(String(order.id));
    const values = validateOrder(order, "Resting order");
    const crosses = incoming.side === "buy"
      ? values.price <= incomingValues.price
      : values.price >= incomingValues.price;
    if (crosses) candidates.push({ order, ...values });
  }

  candidates.sort((a, b) => {
    if (a.price !== b.price) {
      if (incoming.side === "buy") return a.price < b.price ? -1 : 1;
      return a.price > b.price ? -1 : 1;
    }
    return compareTimePriority(a.order, b.order);
  });

  let remaining = incomingValues.remaining;
  const fills = [];
  const restingUpdates = [];

  for (const candidate of candidates) {
    if (remaining === 0n) break;
    const quantity = remaining < candidate.remaining ? remaining : candidate.remaining;
    const quote = quoteUnitsForFill(candidate.price, quantity, incomingValues.baseDecimals);
    const buyerUid = incoming.side === "buy" ? incoming.uid : candidate.order.uid;
    const sellerUid = incoming.side === "sell" ? incoming.uid : candidate.order.uid;
    fills.push({
      makerOrderId: candidate.order.id,
      takerOrderId: incoming.id,
      makerUid: candidate.order.uid,
      takerUid: incoming.uid,
      buyerUid,
      sellerUid,
      market: incoming.market,
      price: unitsToDecimal(candidate.price, QUOTE_ASSET_DECIMALS),
      quantity: unitsToDecimal(quantity, incomingValues.baseDecimals),
      quoteAmount: unitsToDecimal(quote, QUOTE_ASSET_DECIMALS)
    });
    const makerRemaining = candidate.remaining - quantity;
    restingUpdates.push({
      id: candidate.order.id,
      remainingQuantity: unitsToDecimal(makerRemaining, candidate.baseDecimals),
      status: makerRemaining === 0n ? "filled" : "partially_filled"
    });
    remaining -= quantity;
  }

  return {
    orderId: incoming.id,
    fills,
    restingUpdates,
    remainingQuantity: unitsToDecimal(remaining, incomingValues.baseDecimals),
    status: remaining === 0n ? "filled" : (fills.length ? "partially_filled" : "open")
  };
}
