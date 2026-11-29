const BINANCE_TICKER_URL = "https://api.binance.com/api/v3/ticker/price";
export function approvedUsdtPairs(settings) {
  if (!settings || settings.spotEnabled !== true || settings.paused !== false) return [];
  if (!Array.isArray(settings.allowedPairs)) return [];
  return [...new Set(settings.allowedPairs
    .map(value => String(value || "").trim().toUpperCase())
    .filter(value => /^[A-Z0-9]{2,15}\/USDT$/.test(value)))]
    .slice(0, 100);
}
export async function fetchApprovedSpotPrices(settings, fetchImpl = fetch) {
  const pairs = approvedUsdtPairs(settings);
  if (!pairs.length) return [];
  try {
    const response = await fetchImpl(BINANCE_TICKER_URL, {
      headers: { Accept: "application/json" }
    });
    if (!response.ok) return pairs.map(pair => ({ pair, available: false }));
    const rows = await response.json();
    if (!Array.isArray(rows)) return pairs.map(pair => ({ pair, available: false }));
    const prices = new Map(rows.map(row => [String(row?.symbol || ""), Number(row?.price)]));
    return pairs.map(pair => {
      const symbol = pair.replace("/", "");
      const price = prices.get(symbol);
      return Number.isFinite(price) && price > 0
        ? { pair, price, source: "Binance Spot", available: true }
        : { pair, available: false };
    });
  } catch {
    return pairs.map(pair => ({ pair, available: false }));
  }
}
