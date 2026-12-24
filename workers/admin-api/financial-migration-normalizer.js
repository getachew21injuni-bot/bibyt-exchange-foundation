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
      if (!isJavaScriptSafeInteger(balanceUnits)) errors.push("balance_exceeds_javascript_safe_integer");
      if (BigInt(balanceUnits) < 0n) errors.push("negative_balance");
    } catch (error) {
      errors.push("invalid_balance:" + error.message);
    }
  }
  try {
    reservedUnits = decimalToSignedUnits(data.reserved ?? "0", decimals ?? 0).toString();
    if (!isSqliteInt64(reservedUnits)) errors.push("reserved_exceeds_sqlite_int64");
    if (!isJavaScriptSafeInteger(reservedUnits)) errors.push("reserved_exceeds_javascript_safe_integer");
    if (BigInt(reservedUnits) < 0n) errors.push("negative_reserved");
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

function textValue(value) {
  return value === null || value === undefined ? "" : String(value).trim();
}
function required(errors, value, label) {
  if (!textValue(value)) errors.push("missing_" + label);
}
function optionalText(value) {
  return value === null || value === undefined || value === "" ? null : String(value);
}
function signedUnitsOrZero(value, decimals, errors, label) {
  if (value === null || value === undefined || value === "") return "0";
  try {
    const units = decimalToSignedUnits(value, decimals);
    if (!isSqliteInt64(units) || !isJavaScriptSafeInteger(units)) errors.push(label + "_outside_safe_integer_range");
    return units.toString();
  } catch (error) {
    errors.push("invalid_" + label + ":" + error.message);
    return "0";
  }
}
function sourceData(document) {
  return document?.sourceDocument?.fields
    ? decodeFirestoreFields(document.sourceDocument.fields)
    : (document?.data && typeof document.data === "object" ? document.data : {});
}

const FINANCIAL_TABLE_BY_COLLECTION = {
  wallets: "wallets", walletLedger: "wallet_ledger", walletRequests: "wallet_requests",
  depositTxIndex: "deposit_tx_index", walletTransfers: "wallet_transfers",
  walletConversions: "wallet_conversions", orders: "orders", tradeFills: "trade_fills",
  activeTrades: "quick_trades", tradeLedger: "trade_ledger", adminAuditLogs: "financial_audit"
};

export function normalizeFinancialDocument(collection, document) {
  if (collection === "wallets") {
    const wallet = normalizeWalletDocument(document);
    const data = sourceData(document);
    const updatedAt = data.updatedAt || wallet.sourceUpdateTime || wallet.sourceCreateTime;
    const errors = [...wallet.errors];
    if (!updatedAt) errors.push("missing_updated_at");
    const row = {
      id: wallet.id, uid: wallet.uid, asset: wallet.asset, decimals: wallet.decimals,
      balance_units: wallet.balanceUnits, reserved_units: wallet.reservedUnits,
      source_update_time: wallet.sourceUpdateTime, source_created_at: wallet.sourceCreateTime,
      updated_at: optionalText(updatedAt),
      legacy_document_json: JSON.stringify(document?.sourceDocument || document || {})
    };
    return { table: "wallets", id: wallet.id, row, errors, valid: errors.length === 0 };
  }
  const data = sourceData(document);
  const id = String(document?.id || document?.sourceDocument?.name?.split("/").pop() || "");
  const errors = [];
  if (!id) errors.push("missing_document_id");
  const legacy = JSON.stringify(document?.sourceDocument || document || {});
  const row = { id, legacy_document_json: legacy };
  const setRequired = (column, value, label = column) => {
    required(errors, value, label);
    row[column] = optionalText(value);
  };
  const setOptional = (column, value) => { row[column] = optionalText(value); };
  const setAmount = (column, value, asset, label) => {
    const decimals = assetDecimals(asset);
    row[column] = signedUnitsOrZero(value, decimals, errors, label);
    return decimals;
  };
  switch (collection) {
    case "walletLedger": {
      const asset = textValue(data.asset).toUpperCase();
      setRequired("uid", data.uid);
      setRequired("asset", asset);
      const decimals = asset ? assetDecimals(asset) : 0;
      setRequired("entry_type", data.type, "type");
      row.decimals = decimals;
      const entryType = textValue(data.type).toLowerCase();
      const hasBalanceDelta = data.signedAmount !== undefined || data.balanceDelta !== undefined;
      const knownZeroDelta = ["quick_trade_reservation", "trade_order_reservation", "order_reservation", "trade_order_cancel_release"].includes(entryType);
      if (!hasBalanceDelta && !knownZeroDelta) errors.push("missing_balance_delta");
      row.delta_units = signedUnitsOrZero(data.signedAmount ?? data.balanceDelta ?? "0", decimals, errors, "delta");
      row.amount_units = data.amount === undefined ? null : signedUnitsOrZero(data.amount, decimals, errors, "amount");
      row.balance_after_units = data.balanceAfter === undefined ? null : signedUnitsOrZero(data.balanceAfter, decimals, errors, "balance_after");
      const released = textValue(data.reservedReleased ?? data.releasedAmount);
      let reservedDelta = data.reservedDelta;
      if (reservedDelta === undefined) {
        if (released) reservedDelta = "-" + released.replace(/^-/, "");
        else if (["quick_trade_reservation", "trade_order_reservation", "order_reservation"].includes(entryType)) reservedDelta = data.amount;
        else if (["trade_order_cancel_release", "order_cancel_release"].includes(entryType)) reservedDelta = "-" + String(data.amount ?? "0").replace(/^-/, "");
        else if (entryType === "trade_fill_settlement") reservedDelta = "0";
        else reservedDelta = "0";
      }
      row.reserved_delta_units = signedUnitsOrZero(reservedDelta, decimals, errors, "reserved_delta");
      row.reserved_after_units = data.reservedAfter === undefined ? null : signedUnitsOrZero(data.reservedAfter, decimals, errors, "reserved_after");
      setOptional("wallet_id", data.walletId);
      setOptional("related_id", data.relatedId || data.conversionId || data.transferId || data.tradeId || data.orderId);
      row.status = textValue(data.status) || "settled";
      setRequired("created_at", data.createdAt, "created_at");
      row.source_update_time = document?.updateTime || document?.sourceDocument?.updateTime || null;
      break;
    }
    case "walletRequests": {
      const type = textValue(data.type).toLowerCase();
      if (!["deposit", "withdrawal"].includes(type)) errors.push("invalid_request_type");
      setRequired("uid", data.uid);
      row.request_type = type;
      setRequired("asset", textValue(data.asset).toUpperCase());
      setRequired("amount_text", data.amount, "amount");
      setRequired("status", data.status);
      setOptional("network", data.network);
      setOptional("txid", data.txid);
      setOptional("payout_txid", data.payoutTxid);
      setRequired("created_at", data.createdAt, "created_at");
      setOptional("updated_at", data.updatedAt);
      row.source_update_time = document?.updateTime || document?.sourceDocument?.updateTime || null;
      break;
    }
    case "depositTxIndex": {
      setRequired("request_id", data.requestId);
      setRequired("uid", data.uid);
      setRequired("network", data.network);
      setRequired("txid", data.txid);
      setRequired("created_at", data.createdAt, "created_at");
      break;
    }
    case "walletTransfers": {
      setRequired("sender_uid", data.senderUid);
      setRequired("recipient_uid", data.recipientUid);
      setRequired("asset", textValue(data.asset).toUpperCase());
      setRequired("amount_text", data.amount, "amount");
      setRequired("status", data.status);
      setRequired("created_at", data.createdAt, "created_at");
      break;
    }
    case "walletConversions": {
      setRequired("uid", data.uid);
      setRequired("from_asset", textValue(data.fromAsset).toUpperCase(), "from_asset");
      setRequired("to_asset", textValue(data.toAsset).toUpperCase(), "to_asset");
      setRequired("from_amount_text", data.fromAmount, "from_amount");
      setRequired("to_amount_text", data.toAmount, "to_amount");
      setOptional("rate_text", data.rate);
      setRequired("status", data.status);
      setRequired("created_at", data.createdAt, "created_at");
      break;
    }
    case "orders": {
      setRequired("uid", data.uid);
      setRequired("market", data.market);
      setRequired("side", data.side);
      row.order_type = "limit";
      setRequired("status", data.status);
      setRequired("base_asset", textValue(data.baseAsset).toUpperCase(), "base_asset");
      setRequired("quote_asset", textValue(data.quoteAsset).toUpperCase(), "quote_asset");
      setOptional("price_text", data.limitPrice);
      setRequired("quantity_text", data.originalQuantity, "quantity");
      row.filled_quantity_text = textValue(data.filledQuantity) || "0";
      setRequired("remaining_quantity_text", data.remainingQuantity, "remaining_quantity");
      setOptional("reserved_asset", data.reservedAsset);
      setOptional("reserved_amount_text", data.reservedAmount);
      setRequired("created_at", data.createdAt, "created_at");
      setOptional("updated_at", data.updatedAt);
      row.source_update_time = document?.updateTime || document?.sourceDocument?.updateTime || null;
      break;
    }
    case "tradeFills": {
      setRequired("maker_order_id", data.makerOrderId);
      setRequired("taker_order_id", data.takerOrderId);
      setRequired("buyer_uid", data.buyerUid);
      setRequired("seller_uid", data.sellerUid);
      setRequired("market", data.market);
      setRequired("price_text", data.price, "price");
      setRequired("quantity_text", data.quantity, "quantity");
      setRequired("quote_amount_text", data.quoteAmount, "quote_amount");
      setRequired("status", data.status);
      setOptional("execution_mode", data.executionMode);
      setRequired("created_at", data.createdAt, "created_at");
      break;
    }
    case "activeTrades": {
      setRequired("uid", data.uid);
      setRequired("asset", textValue(data.asset).toUpperCase());
      setRequired("side", data.side);
      setRequired("status", data.status);
      setRequired("amount_text", data.amount, "amount");
      setOptional("entry_price_text", data.entryPrice);
      setOptional("exit_price_text", data.exitPrice);
      setOptional("pnl_text", data.pnlUSDT);
      setOptional("expires_at", data.expiresAt);
      setRequired("created_at", data.createdAt, "created_at");
      setOptional("completed_at", data.completedAt);
      row.source_update_time = document?.updateTime || document?.sourceDocument?.updateTime || null;
      break;
    }
    case "tradeLedger": {
      setOptional("uid", data.uid);
      setOptional("trade_id", data.tradeId);
      setOptional("order_id", data.orderId);
      setOptional("fill_id", data.fillId);
      setRequired("entry_type", data.type, "type");
      setOptional("asset", data.asset ? textValue(data.asset).toUpperCase() : null);
      setOptional("amount_text", data.amount);
      setRequired("created_at", data.createdAt, "created_at");
      break;
    }
    case "adminAuditLogs": {
      const action = textValue(data.action);
      if (!/^(wallet|trade)\./.test(action)) {
        return { table: null, id, row: null, errors: [], valid: true, skipped: true, skipReason: "non_financial_audit_record" };
      }
      setOptional("actor_uid", data.actorUid);
      setOptional("target_uid", data.details?.uid || data.details?.recipientUid || data.details?.senderUid);
      setRequired("action", action);
      setOptional("entity_type", action.split(".")[0]);
      setOptional("entity_id", data.targetId);
      setRequired("created_at", data.createdAt, "created_at");
      row.metadata_json = JSON.stringify(data.details || {});
      break;
    }
    default:
      errors.push("unsupported_collection");
  }
  if (collection === "depositTxIndex") {
    row.source_document_json = legacy;
    delete row.legacy_document_json;
  }
  return { table: FINANCIAL_TABLE_BY_COLLECTION[collection] || null, id, row, errors, valid: errors.length === 0 };
}

const CANONICAL_COLUMNS = {
  wallets: ["id","uid","asset","decimals","balance_units","reserved_units","source_update_time","source_created_at","updated_at","legacy_document_json"],
  wallet_ledger: ["id","uid","wallet_id","asset","decimals","entry_type","delta_units","amount_units","balance_after_units","reserved_delta_units","reserved_after_units","related_id","status","created_at","source_update_time","legacy_document_json"],
  wallet_requests: ["id","uid","request_type","asset","amount_text","status","network","txid","payout_txid","created_at","updated_at","source_update_time","legacy_document_json"],
  deposit_tx_index: ["id","request_id","uid","network","txid","created_at","source_document_json"],
  wallet_transfers: ["id","sender_uid","recipient_uid","asset","amount_text","status","created_at","legacy_document_json"],
  wallet_conversions: ["id","uid","from_asset","to_asset","from_amount_text","to_amount_text","rate_text","status","created_at","legacy_document_json"],
  orders: ["id","uid","market","side","order_type","status","base_asset","quote_asset","price_text","quantity_text","filled_quantity_text","remaining_quantity_text","reserved_asset","reserved_amount_text","created_at","updated_at","source_update_time","legacy_document_json"],
  trade_fills: ["id","maker_order_id","taker_order_id","buyer_uid","seller_uid","market","price_text","quantity_text","quote_amount_text","status","execution_mode","created_at","legacy_document_json"],
  quick_trades: ["id","uid","asset","side","status","amount_text","entry_price_text","exit_price_text","pnl_text","expires_at","created_at","completed_at","source_update_time","legacy_document_json"],
  trade_ledger: ["id","uid","trade_id","order_id","fill_id","entry_type","asset","amount_text","created_at","legacy_document_json"],
  financial_audit: ["id","actor_uid","target_uid","action","entity_type","entity_id","created_at","metadata_json","legacy_document_json"]
};

export function buildCanonicalInsertStatement(normalized) {
  if (!normalized || normalized.valid !== true || !normalized.table || !normalized.row || typeof normalized.row !== "object") {
    throw new TypeError("Only valid normalized financial records can be inserted into canonical tables.");
  }
  const allowed = CANONICAL_COLUMNS[normalized.table];
  if (!allowed) throw new TypeError("Unsupported canonical financial table.");
  const columns = Object.keys(normalized.row);
  if (!columns.length || columns.some(column => !allowed.includes(column)) || !columns.includes("id")) {
    throw new TypeError("Normalized row contains an unsupported or missing canonical column.");
  }
  const values = columns.map(column => normalized.row[column] === undefined ? null : normalized.row[column]);
  const sql = "INSERT INTO " + normalized.table + " (" + columns.join(", ") + ") VALUES (" +
    columns.map(() => "?").join(", ") + ") ON CONFLICT(id) DO NOTHING";
  return { sql, values, table: normalized.table, id: normalized.id };
}

export function analyzeCanonicalWalletLedger(wallets, ledger) {
  const walletRows = Array.isArray(wallets) ? wallets : [];
  const ledgerRows = Array.isArray(ledger) ? ledger : [];
  const keyOf = row => JSON.stringify([String(row.uid || ""), String(row.asset || "").toUpperCase()]);
  const walletGroups = new Map();
  for (const wallet of walletRows) {
    const key = keyOf(wallet);
    const group = walletGroups.get(key) || [];
    group.push(wallet);
    walletGroups.set(key, group);
  }
  const duplicateWallets = [...walletGroups.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => ({ key: JSON.parse(key), walletIds: group.map(row => row.id) }));
  const byWalletId = new Map();
  const byUidAsset = new Map();
  for (const entry of ledgerRows) {
    if (entry.wallet_id) {
      const group = byWalletId.get(entry.wallet_id) || [];
      group.push(entry);
      byWalletId.set(entry.wallet_id, group);
    } else {
      const key = keyOf(entry);
      const group = byUidAsset.get(key) || [];
      group.push(entry);
      byUidAsset.set(key, group);
    }
  }
  const latestOf = entries => [...entries].sort((a, b) =>
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  )[0] || null;
  const mismatches = [];
  const ambiguousLedgerLinks = [];
  for (const wallet of walletRows) {
    const direct = byWalletId.get(wallet.id) || [];
    const fallback = byUidAsset.get(keyOf(wallet)) || [];
    const candidates = direct.length ? direct : fallback;
    if (!direct.length && walletGroups.get(keyOf(wallet))?.length > 1 && fallback.length) {
      ambiguousLedgerLinks.push({ walletId: wallet.id, uid: wallet.uid, asset: wallet.asset, ledgerEntries: fallback.length });
      continue;
    }
    const latest = latestOf(candidates);
    if (!latest) continue;
    const differences = {};
    if (latest.balance_after_units !== null && latest.balance_after_units !== undefined &&
        String(latest.balance_after_units) !== String(wallet.balance_units)) {
      differences.balance = { walletUnits: String(wallet.balance_units), latestLedgerUnits: String(latest.balance_after_units) };
    }
    if (latest.reserved_after_units !== null && latest.reserved_after_units !== undefined &&
        String(latest.reserved_after_units) !== String(wallet.reserved_units)) {
      differences.reserved = { walletUnits: String(wallet.reserved_units), latestLedgerUnits: String(latest.reserved_after_units) };
    }
    if (Object.keys(differences).length) {
      mismatches.push({ walletId: wallet.id, uid: wallet.uid, asset: wallet.asset, latestLedgerId: latest.id, createdAt: latest.created_at, differences });
    }
  }
  return {
    wallets: walletRows.length,
    ledgerEntries: ledgerRows.length,
    duplicateWalletGroups: duplicateWallets.length,
    duplicateWallets,
    latestLedgerMismatches: mismatches.length,
    mismatches,
    ambiguousLedgerLinks
  };
}
