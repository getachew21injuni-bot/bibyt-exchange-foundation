import {
  BASE_ASSET_DECIMALS,
  QUOTE_ASSET_DECIMALS,
  assetDecimals,
  decimalToUnits,
  unitsToDecimal,
  quoteUnitsForFill
} from "./internal-matching-engine.js";

function parseMarket(market) {
  const match = String(market || "").match(/^([A-Z0-9]{2,15})\/USDT$/);
  if (!match) throw new TypeError("Only configured BASE/USDT markets are supported.");
  return { baseAsset: match[1], quoteAsset: "USDT" };
}

function validateOrder(order, side) {
  if (!order || order.side !== side || !String(order.uid || "").trim()) {
    throw new TypeError("A valid customer " + side + " order is required.");
  }
  const { baseAsset, quoteAsset } = parseMarket(order.market);
  const price = decimalToUnits(order.limitPrice, QUOTE_ASSET_DECIMALS);
  const baseDecimals = assetDecimals(baseAsset);
  const quantity = decimalToUnits(order.remainingQuantity, baseDecimals);
  if (price <= 0n || quantity <= 0n) throw new RangeError("Order price and quantity must be positive.");
  return { baseAsset, quoteAsset, price, quantity, baseDecimals };
}

function signedDecimal(units, decimals) {
  const value = BigInt(units);
  const absolute = value < 0n ? -value : value;
  return (value < 0n ? "-" : "") + unitsToDecimal(absolute, decimals);
}

function delta(asset, balanceUnits, reservedUnits) {
  const decimals = asset === "USDT" ? QUOTE_ASSET_DECIMALS : assetDecimals(asset);
  return {
    asset,
    balanceDelta: signedDecimal(balanceUnits, decimals),
    reservedDelta: signedDecimal(reservedUnits, decimals)
  };
}

export function calculateOrderReservation(order) {
  if (!order || !["buy", "sell"].includes(order.side)) throw new TypeError("Order side must be buy or sell.");
  const values = validateOrder(order, order.side);
  const reserveUnits = order.side === "buy"
    ? quoteUnitsForFill(values.price, values.quantity, values.baseDecimals)
    : values.quantity;
  const asset = order.side === "buy" ? values.quoteAsset : values.baseAsset;
  return {
    uid: order.uid,
    asset,
    amount: unitsToDecimal(reserveUnits, asset === "USDT" ? QUOTE_ASSET_DECIMALS : assetDecimals(asset))
  };
}

export function calculateCancellationRelease(order) {
  const reservation = calculateOrderReservation(order);
  return { ...reservation, balanceDelta: "0", reservedDelta: "-" + reservation.amount };
}

/**
 * Produce exact wallet deltas for one already-reserved fill. `balance` is the
 * customer's total asset balance and `reserved` is a subset of that balance.
 * The caller must apply all deltas, order updates, fill and ledger rows in one
 * Firestore commit guarded by all read document updateTime preconditions.
 */
export function calculateFillSettlement({ buyOrder, sellOrder, quantity, executionPrice }) {
  const buy = validateOrder(buyOrder, "buy");
  const sell = validateOrder(sellOrder, "sell");
  if (buyOrder.market !== sellOrder.market) throw new TypeError("Fill orders must use the same market.");
  if (buyOrder.uid === sellOrder.uid) throw new TypeError("Customers cannot trade with their own orders.");
  const fillQuantity = decimalToUnits(quantity, buy.baseDecimals);
  const price = decimalToUnits(executionPrice, QUOTE_ASSET_DECIMALS);
  if (fillQuantity <= 0n || fillQuantity > buy.quantity || fillQuantity > sell.quantity) {
    throw new RangeError("Fill quantity exceeds an order's remaining quantity.");
  }
  if (price <= 0n || price > buy.price || price < sell.price) {
    throw new RangeError("Execution price must cross both customer limit prices.");
  }
  const quote = quoteUnitsForFill(price, fillQuantity, buy.baseDecimals);
  const buyerReserved = quoteUnitsForFill(buy.price, fillQuantity, buy.baseDecimals);
  const baseAsset = buy.baseAsset;
  const quoteAsset = buy.quoteAsset;
  return {
    quantity: unitsToDecimal(fillQuantity, buy.baseDecimals),
    executionPrice: unitsToDecimal(price, QUOTE_ASSET_DECIMALS),
    quoteAmount: unitsToDecimal(quote, QUOTE_ASSET_DECIMALS),
    wallets: [
      { uid: buyOrder.uid, ...delta(quoteAsset, -quote, -buyerReserved) },
      { uid: buyOrder.uid, ...delta(baseAsset, fillQuantity, 0n) },
      { uid: sellOrder.uid, ...delta(baseAsset, -fillQuantity, -fillQuantity) },
      { uid: sellOrder.uid, ...delta(quoteAsset, quote, 0n) }
    ]
  };
}
