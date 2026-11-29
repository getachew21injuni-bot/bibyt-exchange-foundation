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
  const results = await Promise.all(pairs.map(async pair => {
    const symbol = pair.replace("/", "");
    const url = BINANCE_TICKER_URL + "?symbol=" + encodeURIComponent(symbol);
    try {
      const response = await fetchImpl(url, { headers: { Accept: "application/json" } });
      if (!response.ok) return { pair, available: false };
      const data = await response.json();
      const price = Number(data?.price);
      if (!Number.isFinite(price) || price <= 0 || data?.symbol !== symbol) {
        return { pair, available: false };
      }
      return { pair, price, source: "Binance Spot", available: true };
    } catch {
      return { pair, available: false };
    }
  }));
  return results;
}
