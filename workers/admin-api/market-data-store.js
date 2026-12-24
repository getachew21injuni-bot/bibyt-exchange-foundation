let lastPersistedPeriod = 0;

export async function persistMarketSnapshot(env, items, source, capturedAt) {
  if (!env?.BIBYT_DB || !Array.isArray(items) || !items.length) return false;
  const timestamp = Date.parse(capturedAt);
  if (!Number.isFinite(timestamp)) return false;
  const periodStart = Math.floor(timestamp / 300000) * 300000;
  if (lastPersistedPeriod === periodStart) return false;

  const selected = items
    .filter(item => /^[A-Z0-9]{3,24}$/.test(String(item.symbol || "")) &&
      Number.isFinite(Number(item.lastPrice)) && Number(item.lastPrice) > 0)
    .sort((a, b) => Number(b.quoteVolume || 0) - Number(a.quoteVolume || 0))
    .slice(0, 50);
  if (!selected.length) return false;

  const statements = [
    env.BIBYT_DB.prepare(
      "INSERT OR IGNORE INTO market_snapshot_runs (period_start, source, captured_at) VALUES (?, ?, ?)"
    ).bind(periodStart, String(source || "unknown"), capturedAt),
    ...selected.map(item => env.BIBYT_DB.prepare(
      "INSERT OR IGNORE INTO market_ticker_snapshots (period_start, symbol, last_price, price_change_percent, quote_volume, source, captured_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).bind(
      periodStart,
      String(item.symbol),
      Number(item.lastPrice),
      item.priceChangePercent == null || item.priceChangePercent === "" ? null : Number(item.priceChangePercent),
      item.quoteVolume == null || item.quoteVolume === "" ? null : Number(item.quoteVolume),
      String(source || "unknown"),
      capturedAt
    ))
  ];

  await env.BIBYT_DB.batch(statements);
  lastPersistedPeriod = periodStart;
  return true;
}
