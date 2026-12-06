import { BASE_ASSET_DECIMALS, QUOTE_ASSET_DECIMALS, assetDecimals, decimalToUnits, unitsToDecimal } from "./internal-matching-engine.js";
import { calculateOrderReservation } from "./internal-order-accounting.js";

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Pure reservation planner. The caller must commit walletUpdate with the
 * returned updateTime precondition and the order/ledger/audit records in one
 * Firestore transaction. This function never writes or changes a balance.
 */
export function planCustomerOrderReservation({ order, wallet, now = new Date().toISOString() }) {
  if (!order || !String(order.id || "").trim() || !String(order.uid || "").trim()) {
    throw new TypeError("A validated customer order is required.");
  }
  if (!wallet || !String(wallet.id || "").trim()) {
    const error = new Error("A funded customer wallet is required before placing this order.");
    error.status = 409;
    throw error;
  }
  if (wallet.uid !== order.uid) {
    const error = new Error("The selected wallet does not belong to this customer.");
    error.status = 403;
    throw error;
  }
  const reservation = calculateOrderReservation(order);
  if (wallet.asset !== reservation.asset) {
    const error = new Error("The selected wallet asset does not match the order reservation.");
    error.status = 409;
    throw error;
  }
  if (!wallet._updateTime) {
    const error = new Error("The wallet must be read with an update-time version before reservation.");
    error.status = 409;
    throw error;
  }
  if (wallet.available !== undefined || wallet.total !== undefined) {
    const error = new Error("This wallet uses legacy balance fields and requires reconciliation.");
    error.status = 409;
    throw error;
  }
  const decimals = reservation.asset === "USDT" ? QUOTE_ASSET_DECIMALS : assetDecimals(reservation.asset);
  const balanceUnits = decimalToUnits(String(wallet.balance ?? "0"), decimals);
  const reservedUnits = decimalToUnits(String(wallet.reserved ?? "0"), decimals);
  const reserveUnits = decimalToUnits(reservation.amount, decimals);
  if (reservedUnits > balanceUnits) {
    const error = new Error("The wallet reserved amount exceeds its total balance; reconciliation is required.");
    error.status = 409;
    throw error;
  }
  if (balanceUnits - reservedUnits < reserveUnits) {
    const error = new Error("Insufficient available " + reservation.asset + " balance for this order.");
    error.status = 409;
    throw error;
  }
  const nextReserved = reservedUnits + reserveUnits;
  if (balanceUnits > MAX_SAFE || nextReserved > MAX_SAFE) {
    const error = new Error("Wallet amount exceeds the safe accounting limit.");
    error.status = 409;
    throw error;
  }
  return {
    reservation,
    expectedUpdateTime: wallet._updateTime,
    availableBefore: unitsToDecimal(balanceUnits - reservedUnits, decimals),
    walletUpdate: {
      uid: wallet.uid,
      asset: wallet.asset,
      balance: Number(balanceUnits) / (10 ** decimals),
      reserved: Number(nextReserved) / (10 ** decimals),
      updatedAt: String(now)
    }
  };
}
