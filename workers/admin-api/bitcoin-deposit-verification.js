const MEMPOOL_API = "https://mempool.space/api";

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function decimalToSatoshis(amount) {
  const value = String(amount ?? "").trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) fail("Enter a valid BTC deposit amount.");
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > 8) fail("BTC deposit amount has more than 8 decimal places.");
  return BigInt(whole) * 100000000n + BigInt((fraction + "0".repeat(8)).slice(0, 8) || "0");
}

async function getJson(url) {
  let response;
  try {
    response = await fetch(url, { headers: { Accept: "application/json" } });
  } catch {
    fail("Bitcoin blockchain verification service is temporarily unavailable.", 502);
  }
  if (!response.ok) {
    if (response.status === 404) fail("The transaction was not found on the Bitcoin network.");
    fail("Bitcoin blockchain verification service is temporarily unavailable.", 502);
  }
  const body = await response.text();
  try { return JSON.parse(body); } catch { return body; }
}

/**
 * Read-only Bitcoin mainnet deposit verification using the public mempool.space API.
 * Matches the exact receiving address and exact satoshi amount; never broadcasts
 * transactions or moves funds.
 */
export async function verifyBitcoinDeposit({
  txid,
  expectedAddress,
  expectedAmount,
  minConfirmations = 2
}) {
  if (!/^[0-9a-f]{64}$/i.test(String(txid || ""))) fail("Enter a valid Bitcoin transaction ID.");
  if (typeof expectedAddress !== "string" || !expectedAddress.trim()) fail("The Bitcoin receiving address is not configured.");
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1) fail("Invalid Bitcoin confirmation requirement.");
  const requiredSatoshis = decimalToSatoshis(expectedAmount);
  if (requiredSatoshis <= 0n) fail("BTC deposit amount must be greater than zero.");

  const id = String(txid).toLowerCase();
  const transaction = await getJson(MEMPOOL_API + "/tx/" + id);
  if (String(transaction.txid || "").toLowerCase() !== id) fail("The Bitcoin provider returned a different transaction ID.");
  const outputs = Array.isArray(transaction.vout) ? transaction.vout : [];
  const receivedSatoshis = outputs.reduce((total, output) => {
    if (String(output.scriptpubkey_address || "") !== expectedAddress) return total;
    const value = Number(output.value);
    if (!Number.isSafeInteger(value) || value < 0) fail("The Bitcoin transaction contains an invalid output value.");
    return total + BigInt(value);
  }, 0n);
  if (receivedSatoshis !== requiredSatoshis) {
    fail("The total BTC sent to the configured receiving address does not match the submitted amount.");
  }

  const status = transaction.status || {};
  if (status.confirmed !== true || !Number.isInteger(status.block_height)) {
    return {
      verified: false, status: "confirming", network: "BITCOIN", asset: "BTC",
      txid: id, destination: expectedAddress, amount: String(expectedAmount),
      blockNumber: null, confirmations: 0, requiredConfirmations: minConfirmations
    };
  }
  const tip = await getJson(MEMPOOL_API + "/blocks/tip/height");
  const tipHeight = Number(tip);
  if (!Number.isInteger(tipHeight) || tipHeight < status.block_height) {
    fail("Bitcoin confirmation status is temporarily unavailable.", 502);
  }
  const confirmations = tipHeight - status.block_height + 1;
  return {
    verified: confirmations >= minConfirmations,
    status: confirmations >= minConfirmations ? "verified" : "confirming",
    network: "BITCOIN", asset: "BTC", txid: id,
    destination: expectedAddress, amount: String(expectedAmount),
    blockNumber: status.block_height, confirmations,
    requiredConfirmations: minConfirmations
  };
}
