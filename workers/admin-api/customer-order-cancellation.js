import { QUOTE_ASSET_DECIMALS, assetDecimals, decimalToUnits, unitsToDecimal } from "./internal-matching-engine.js";
import { calculateCancellationRelease } from "./internal-order-accounting.js";

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Plan release of only the unfilled part of a customer's reserved order.
 * The caller must atomically commit walletUpdate and the order cancellation
 * using both returned/read update-time preconditions.
 */
export function planCustomerOrderCancellation({ order, wallet, now = new Date().toISOString() }) {
  if (!order || !String(order.id || "").trim() || !String(order.uid || "").trim()) {
    throw new TypeError("A customer order is required for cancellation.");
  }
  if (!wallet || !String(wallet.id || "").trim()) {
    const error = new Error("The reserved customer wallet is required for cancellation.");
    error.status = 409; throw error;
  }
  if (wallet.uid !== order.uid) {
    const error = new Error("The selected wallet does not belong to this customer.");
    error.status = 403; throw error;
  }
  if (!wallet._updateTime) {
    const error = new Error("The wallet must be read with an update-time version before release.");
    error.status = 409; throw error;
  }
  if (wallet.available !== undefined || wallet.total !== undefined) {
    const error = new Error("This wallet uses legacy balance fields and requires reconciliation.");
    error.status = 409; throw error;
  }
  const release = calculateCancellationRelease(order);
  if (String(wallet.asset || "").toUpperCase() !== release.asset) {
    const error = new Error("The selected wallet asset does not match the order reservation.");
    error.status = 409; throw error;
  }
  const decimals = release.asset === "USDT" ? QUOTE_ASSET_DECIMALS : assetDecimals(release.asset);
  const balanceUnits = decimalToUnits(String(wallet.balance ?? "0"), decimals);
  const reservedUnits = decimalToUnits(String(wallet.reserved ?? "0"), decimals);
  const releaseUnits = decimalToUnits(release.amount, decimals);
  if (reservedUnits > balanceUnits || reservedUnits < releaseUnits) {
    const error = new Error("The wallet reservation does not reconcile with the remaining order amount.");
    error.status = 409; throw error;
  }
  if (balanceUnits > MAX_SAFE || reservedUnits > MAX_SAFE) {
    const error = new Error("Wallet amount exceeds the safe accounting limit.");
    error.status = 409; throw error;
  }
  return {
    release,
    expectedUpdateTime: wallet._updateTime,
    walletUpdate: {
      uid: wallet.uid,
      asset: release.asset,
      balance: Number(balanceUnits) / (10 ** decimals),
      reserved: Number(reservedUnits - releaseUnits) / (10 ** decimals),
      updatedAt: String(now)
    },
    availableAfter: unitsToDecimal(balanceUnits - reservedUnits + releaseUnits, decimals)
  };
}
