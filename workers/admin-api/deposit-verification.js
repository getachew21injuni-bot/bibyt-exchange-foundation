const TRON_API = "https://api.trongrid.io";
const TRANSFER_TOPIC = "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

function fail(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function hexBytes(value) {
  if (typeof value !== "string" || !/^[0-9a-f]+$/i.test(value) || value.length % 2) fail("Invalid TRON address encoding.");
  return Uint8Array.from(value.match(/.{2}/g), byte => parseInt(byte, 16));
}

async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

function base58Decode(value) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let number = 0n;
  for (const char of value) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) fail("Invalid TRON address.");
    number = number * 58n + BigInt(digit);
  }
  const body = [];
  while (number > 0n) {
    body.unshift(Number(number & 255n));
    number >>= 8n;
  }
  for (let i = 0; i < value.length && value[i] === "1"; i++) body.unshift(0);
  return Uint8Array.from(body);
}

async function tronAddressPayload(address) {
  const decoded = base58Decode(address);
  if (decoded.length !== 25) fail("Invalid TRON address length.");
  const payload = decoded.slice(0, 21);
  const first = await sha256(payload);
  const second = await sha256(first);
  for (let i = 0; i < 4; i++) {
    if (decoded[21 + i] !== second[i]) fail("Invalid TRON address checksum.");
  }
  if (payload[0] !== 0x41) fail("Address is not on the TRON network.");
  return Array.from(payload.slice(1), byte => byte.toString(16).padStart(2, "0")).join("");
}

function decimalToUnits(amount, decimals) {
  const value = String(amount ?? "").trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) fail("Enter a valid deposit amount.");
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals) fail("Deposit amount has too many decimal places.");
  return BigInt(whole) * (10n ** BigInt(decimals)) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
}

async function tronPost(path, body, apiKey, fetchImpl) {
  const response = await fetchImpl(TRON_API + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { "TRON-PRO-API-KEY": apiKey } : {})
    },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("TRON network verification is temporarily unavailable.");
    error.status = 502;
    throw error;
  }
  return data;
}

/**
 * Verify one USDT TRC20 Transfer event. This function is read-only: it never
 * signs, broadcasts, or moves funds. The token contract and decimals must be
 * supplied by trusted server configuration, never by a customer request.
 */
export async function verifyUsdtTrc20Deposit({
  txid,
  expectedAddress,
  expectedAmount,
  tokenContract,
  tokenDecimals = 6,
  minConfirmations = 20,
  apiKey,
  fetchImpl = fetch
}) {
  if (!/^[0-9a-f]{64}$/i.test(String(txid || ""))) fail("Enter a valid TRON transaction ID.");
  if (!Number.isInteger(tokenDecimals) || tokenDecimals < 0 || tokenDecimals > 18) fail("Invalid token decimal configuration.");
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1) fail("Invalid confirmation requirement.");
  if (!tokenContract || !expectedAddress) fail("The receiving asset and address are not configured.");

  const [destinationHex, contractHex] = await Promise.all([
    tronAddressPayload(expectedAddress),
    tronAddressPayload(tokenContract)
  ]);
  const requiredUnits = decimalToUnits(expectedAmount, tokenDecimals);
  if (requiredUnits <= 0n) fail("Deposit amount must be greater than zero.");

  const info = await tronPost("/wallet/gettransactioninfobyid", { value: txid }, apiKey, fetchImpl);
  if (!info || !info.id) fail("Transaction was not found on the TRON network.");
  if (String(info.id).toLowerCase() !== String(txid).toLowerCase()) {
    fail("The TRON provider returned a different transaction ID.");
  }
  if (info.receipt?.result !== "SUCCESS") fail("The TRON transaction has not completed successfully.");
  if (!Number.isInteger(info.blockNumber)) fail("The transaction is not yet included in a confirmed block.");

  const logs = Array.isArray(info.log) ? info.log : [];
  const matching = logs.filter(log => {
    const topics = log.topics || [];
    const logContract = String(log.address || "").toLowerCase().replace(/^41/, "");
    return logContract === contractHex &&
      String(topics[0] || "").toLowerCase() === TRANSFER_TOPIC &&
      String(topics[2] || "").slice(-40).toLowerCase() === destinationHex;
  });
  if (!matching.length) fail("No USDT transfer to the configured receiving address was found in this transaction.");

  const receivedUnits = matching.reduce((total, log) => {
    const data = String(log.data || "");
    if (!/^[0-9a-f]{1,64}$/i.test(data)) fail("The TRON transfer amount is invalid.");
    return total + BigInt("0x" + data);
  }, 0n);
  if (receivedUnits !== requiredUnits) {
    fail("The total verified on-chain USDT transfer amount does not match the submitted amount.");
  }

  const head = await tronPost("/wallet/getnowblock", {}, apiKey, fetchImpl);
  const currentHeight = Number(head?.block_header?.raw_data?.number);
  if (!Number.isInteger(currentHeight) || currentHeight < info.blockNumber) {
    const error = new Error("TRON confirmation status is temporarily unavailable.");
    error.status = 502;
    throw error;
  }
  const confirmations = currentHeight - info.blockNumber + 1;
  return {
    verified: confirmations >= minConfirmations,
    status: confirmations >= minConfirmations ? "verified" : "confirming",
    network: "TRON",
    asset: "USDT",
    txid: String(txid).toLowerCase(),
    destination: expectedAddress,
    amount: String(expectedAmount),
    blockNumber: info.blockNumber,
    confirmations,
    requiredConfirmations: minConfirmations
  };
}
