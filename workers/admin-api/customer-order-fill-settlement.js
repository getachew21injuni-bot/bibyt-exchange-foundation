import { BASE_ASSET_DECIMALS, QUOTE_ASSET_DECIMALS, assetDecimals, decimalToUnits, unitsToDecimal } from "./internal-matching-engine.js";
import { calculateOrderReservation } from "./internal-order-accounting.js";

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

function signedUnits(value, decimals) {
  const text = String(value ?? "").trim();
  const negative = text.startsWith("-");
  const absolute = negative ? text.slice(1) : text.startsWith("+") ? text.slice(1) : text;
  const units = decimalToUnits(absolute, decimals);
  return negative ? -units : units;
}

/**
 * Calculate a guarded wallet update for one already-matched customer fill.
 * The caller must atomically commit this update with the other three wallet
 * updates, both order updates and the fill/ledger records.
 */
export function planCustomerFillWalletUpdate({ wallet, delta, now = new Date().toISOString() }) {
  if (!wallet || !String(wallet.id || "").trim() || !delta) {
    const error = new Error("A customer wallet and settlement delta are required.");
    error.status = 409; throw error;
  }
  if (wallet.uid !== delta.uid) {
    const error = new Error("A settlement wallet does not belong to the expected customer.");
    error.status = 403; throw error;
  }
  const asset = String(delta.asset || "").toUpperCase();
  if (!/^[A-Z0-9]{2,15}$/.test(asset) || String(wallet.asset || "").toUpperCase() !== asset) {
    const error = new Error("A settlement wallet asset does not match the fill.");
    error.status = 409; throw error;
  }
  if (!wallet._updateTime) {
    const error = new Error("Every settlement wallet must have an update-time version.");
    error.status = 409; throw error;
  }
  if (wallet.available !== undefined || wallet.total !== undefined) {
    const error = new Error("A legacy wallet must be reconciled before trade settlement.");
    error.status = 409; throw error;
  }
  const decimals = asset === "USDT" ? QUOTE_ASSET_DECIMALS : assetDecimals(asset);
  const balance = decimalToUnits(String(wallet.balance ?? "0"), decimals);
  const reserved = decimalToUnits(String(wallet.reserved ?? "0"), decimals);
  const balanceDelta = signedUnits(delta.balanceDelta, decimals);
  const reservedDelta = signedUnits(delta.reservedDelta, decimals);
  const nextBalance = balance + balanceDelta;
  const nextReserved = reserved + reservedDelta;
  if (reserved > balance || nextBalance < 0n || nextReserved < 0n || nextReserved > nextBalance) {
    const error = new Error("The fill would create an invalid or insufficient wallet balance.");
    error.status = 409; throw error;
  }
  if (nextBalance > MAX_SAFE || nextReserved > MAX_SAFE) {
    const error = new Error("Wallet amount exceeds the safe settlement limit.");
    error.status = 409; throw error;
  }
  return {
    expectedUpdateTime: wallet._updateTime,
    walletUpdate: {
      uid: wallet.uid, asset,
      balance: Number(nextBalance) / (10 ** decimals),
      reserved: Number(nextReserved) / (10 ** decimals),
      updatedAt: String(now)
    },
    balanceAfter: unitsToDecimal(nextBalance, decimals),
    reservedAfter: unitsToDecimal(nextReserved, decimals)
  };
}

/** Calculate exact cumulative and remaining quantities after one fill. */
export function planCustomerFillOrderUpdate({ order, fillQuantity, now = new Date().toISOString() }) {
  if (!order || !String(order.id || "").trim() || !String(order.uid || "").trim() ||
      !["open", "partially_filled"].includes(order.status) || !order._updateTime) {
    const error = new Error("A current open customer order is required for settlement.");
    error.status = 409; throw error;
  }
  const baseAsset = String(order.market || "").split("/")[0];
  const baseDecimals = assetDecimals(baseAsset);
  const fillUnits = decimalToUnits(fillQuantity, baseDecimals);
  const remainingUnits = decimalToUnits(String(order.remainingQuantity), baseDecimals);
  const originalUnits = decimalToUnits(String(order.originalQuantity), baseDecimals);
  const filledUnits = decimalToUnits(String(order.filledQuantity ?? "0"), baseDecimals);
  if (fillUnits <= 0n || fillUnits > remainingUnits || filledUnits + fillUnits > originalUnits) {
    const error = new Error("The fill quantity exceeds the order's remaining quantity.");
    error.status = 409; throw error;
  }
  const nextRemaining = remainingUnits - fillUnits;
  const nextFilled = filledUnits + fillUnits;
  const remainingQuantity = unitsToDecimal(nextRemaining, baseDecimals);
  const updatedOrder = {
    status: nextRemaining === 0n ? "filled" : "partially_filled",
    remainingQuantity,
    filledQuantity: unitsToDecimal(nextFilled, baseDecimals),
    updatedAt: String(now),
    lastFillAt: String(now)
  };
  const reservation = nextRemaining > 0n
    ? calculateOrderReservation({ ...order, remainingQuantity })
    : { asset: order.reservedAsset, amount: "0" };
  updatedOrder.reservedAmount = reservation.amount;
  return { expectedUpdateTime: order._updateTime, updatedOrder, remainingQuantity, filledQuantity: updatedOrder.filledQuantity };
}
