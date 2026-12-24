import { assetDecimals } from "./internal-matching-engine.js";

const SQLITE_INT64_MAX = 9223372036854775807n;
const SQLITE_INT64_MIN = -9223372036854775808n;
const JS_SAFE_INT_MAX = BigInt(Number.MAX_SAFE_INTEGER);
const JS_SAFE_INT_MIN = -JS_SAFE_INT_MAX;

export function decodeFirestoreValue(value) {
  if (!value || typeof value !== "object") return undefined;
  if (Object.hasOwn(value, "nullValue")) return null;
  if (Object.hasOwn(value, "stringValue")) return value.stringValue;
  if (Object.hasOwn(value, "integerValue")) return String(value.integerValue);
  if (Object.hasOwn(value, "doubleValue")) return String(value.doubleValue);
  if (Object.hasOwn(value, "booleanValue")) return value.booleanValue;
  if (Object.hasOwn(value, "timestampValue")) return value.timestampValue;
  if (Object.hasOwn(value, "bytesValue")) return value.bytesValue;
  if (Object.hasOwn(value, "referenceValue")) return value.referenceValue;
  if (Object.hasOwn(value, "geoPointValue")) return value.geoPointValue;
  if (Object.hasOwn(value, "arrayValue")) return (value.arrayValue?.values || []).map(decodeFirestoreValue);
  if (Object.hasOwn(value, "mapValue")) return decodeFirestoreFields(value.mapValue?.fields || {});
  return undefined;
}

export function decodeFirestoreFields(fields) {
  return Object.fromEntries(Object.entries(fields || {}).map(([key, value]) => [key, decodeFirestoreValue(value)]));
}

function expandScientificDecimal(text) {
  const match = String(text).match(/^(-?)(\d+)(?:\.(\d*))?[eE]([+-]?\d+)$/);
  if (!match) return text;
  const exponent = Number(match[4]);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 100) throw new RangeError("Decimal exponent is outside the supported range.");
  const digits = match[2] + (match[3] || "");
  const decimalPosition = match[2].length + exponent;
  let expanded;
  if (decimalPosition <= 0) expanded = "0." + "0".repeat(-decimalPosition) + digits;
  else if (decimalPosition >= digits.length) expanded = digits + "0".repeat(decimalPosition - digits.length);
  else expanded = digits.slice(0, decimalPosition) + "." + digits.slice(decimalPosition);
  return (match[1] || "") + expanded;
}

export function decimalToSignedUnits(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new TypeError("Invalid asset decimal precision.");
  const text = expandScientificDecimal(String(value ?? "").trim());
  const match = text.match(/^(-?)(\d+)(?:\.(\d*))?$/);
  if (!match) throw new TypeError("Amount is not a valid decimal value.");
  const fraction = match[3] || "";
  if (fraction.length > decimals && /[1-9]/.test(fraction.slice(decimals))) {
    throw new RangeError("Amount exceeds the asset's supported decimal precision.");
  }
  const scale = 10n ** BigInt(decimals);
  const units = BigInt(match[2]) * scale + BigInt(fraction.slice(0, decimals).padEnd(decimals, "0") || "0");
  return (match[1] === "-" ? -1n : 1n) * units;
}

export function isSqliteInt64(value) {
  const units = BigInt(value);
  return units >= SQLITE_INT64_MIN && units <= SQLITE_INT64_MAX;
}

export function isJavaScriptSafeInteger(value) {
  const units = BigInt(value);
  return units >= JS_SAFE_INT_MIN && units <= JS_SAFE_INT_MAX;
}

export function normalizeWalletDocument(document) {
  const errors = [];
  const data = document?.sourceDocument?.fields
    ? decodeFirestoreFields(document.sourceDocument.fields)
    : (document?.data && typeof document.data === "object" ? document.data : {});
  const id = String(document?.id || document?.sourceDocument?.name?.split("/").pop() || "");
  const uid = String(data.uid || "").trim();
  const asset = String(data.asset || data.coin || "").trim().toUpperCase();
  if (!id) errors.push("missing_document_id");
  if (!uid) errors.push("missing_uid");
  if (!asset || !/^[A-Z0-9]{2,15}$/.test(asset)) errors.push("invalid_asset");
  if (Object.hasOwn(data, "available") || Object.hasOwn(data, "total")) errors.push("legacy_wallet_fields_require_manual_reconciliation");
  if (!Object.hasOwn(data, "balance")) errors.push("missing_balance");
  const decimals = asset ? assetDecimals(asset) : null;
  let balanceUnits = null;
  let reservedUnits = null;
  if (Object.hasOwn(data, "balance") && decimals !== null) {
    try {
      balanceUnits = decimalToSignedUnits(data.balance, decimals).toString();
      if (!isSqliteInt64(balanceUnits)) errors.push("balance_exceeds_sqlite_int64");
      if (!isJavaScriptSafeInteger(balanceUnits)) errors.push("balance_exceeds_javascript_safe_integer");\n      if (BigInt(balanceUnits) < 0n) errors.push("negative_balance");
    } catch (error) {
      errors.push("invalid_balance:" + error.message);
    }
  }
  try {
    reservedUnits = decimalToSignedUnits(data.reserved ?? "0", decimals ?? 0).toString();
    if (!isSqliteInt64(reservedUnits)) errors.push("reserved_exceeds_sqlite_int64");
    if (!isJavaScriptSafeInteger(reservedUnits)) errors.push("reserved_exceeds_javascript_safe_integer");\n    if (BigInt(reservedUnits) < 0n) errors.push("negative_reserved");
  } catch (error) {
    errors.push("invalid_reserved:" + error.message);
  }
  if (balanceUnits !== null && reservedUnits !== null && BigInt(reservedUnits) > BigInt(balanceUnits)) {
    errors.push("reserved_exceeds_balance");
  }
  return {
    valid: errors.length === 0, id, uid, asset, decimals, balanceUnits, reservedUnits,
    sourceUpdateTime: document?.updateTime || document?.sourceDocument?.updateTime || null,
    sourceCreateTime: document?.createTime || document?.sourceDocument?.createTime || null,
    errors, sourceDocument: document?.sourceDocument || null
  };
}

export function analyzeWalletDocuments(documents) {
  const normalized = (documents || []).map(normalizeWalletDocument);
  const counts = new Map();
  for (const wallet of normalized) {
    const key = JSON.stringify([wallet.uid, wallet.asset]);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const duplicateKeys = new Set([...counts].filter(([, count]) => count > 1).map(([key]) => key));
  const rows = normalized.map(wallet => {
    const duplicate = duplicateKeys.has(JSON.stringify([wallet.uid, wallet.asset]));
    return { ...wallet, valid: wallet.valid && !duplicate,
      errors: duplicate ? [...wallet.errors, "duplicate_wallet_uid_asset"] : wallet.errors };
  });
  return {
    total: rows.length,
    valid: rows.filter(row => row.valid).length,
    invalid: rows.filter(row => !row.valid).length,
    duplicateGroups: duplicateKeys.size,
    rows
  };
}

export function selectLatestSourceDocuments(records) {
  const grouped = new Map();
  for (const record of records || []) {
    const id = String(record.source_document_id || "");
    if (!id) continue;
    const current = grouped.get(id) || [];
    current.push(record);
    grouped.set(id, current);
  }
  const selected = [];
  const conflicts = [];
  for (const [id, versions] of grouped) {
    versions.sort((a, b) =>
      String(b.source_update_time || "").localeCompare(String(a.source_update_time || "")) ||
      String(b.imported_at || "").localeCompare(String(a.imported_at || ""))
    );
    const latestTime = versions[0]?.source_update_time || null;
    const latest = versions.filter(item => (item.source_update_time || null) === latestTime);
    const hashes = new Set(latest.map(item => item.source_hash));
    if (hashes.size > 1) {
      conflicts.push({ id, updateTime: latestTime, hashes: hashes.size });
      continue;
    }
    selected.push(versions[0]);
  }
  return { selected, conflicts, sourceDocuments: grouped.size };
}
