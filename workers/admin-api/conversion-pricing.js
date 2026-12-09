const API = "https://data-api.binance.vision/api/v3/ticker/price?symbol=";
const validPrice = value => {
  const price = Number(value);
  return price > 0 && Number.isFinite(price) ? price : null;
};

async function tickerPrice(pair, fetchImpl) {
  try {
    const response = await fetchImpl(API + encodeURIComponent(pair), {
      headers: { Accept: "application/json" },
      cf: { cacheTtl: 15, cacheEverything: true }
    });
    if (!response.ok) return null;
    const data = await response.json().catch(() => ({}));
    return validPrice(data?.price);
  } catch {
    return null;
  }
}

export async function getBinanceConversionPrice(asset, fetchImpl = fetch) {
  const symbol = String(asset || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,15}$/.test(symbol)) {
    const error = new Error("Choose a supported wallet asset.");
    error.status = 400;
    throw error;
  }
  if (symbol === "USDT") return 1;

  const direct = await tickerPrice(symbol + "USDT", fetchImpl);
  if (direct) return direct;

  // Convert through liquid Binance quote markets. Every leg is fetched live;
  // no synthetic or cached-in-code token price is used.
  const quoteAssets = ["USDC", "BTC", "ETH", "BNB", "FDUSD", "TUSD"];
  for (const quote of quoteAssets) {
    const [assetQuote, quoteUsdt] = await Promise.all([
      tickerPrice(symbol + quote, fetchImpl),
      tickerPrice(quote + "USDT", fetchImpl)
    ]);
    if (assetQuote && quoteUsdt) return assetQuote * quoteUsdt;
  }

  // Some Binance markets are listed in the reverse direction (e.g. USDTXYZ).
  const inverseDirect = await tickerPrice("USDT" + symbol, fetchImpl);
  if (inverseDirect) return 1 / inverseDirect;

  for (const quote of ["BTC", "ETH", "BNB", "USDC", "FDUSD", "TUSD"]) {
    const [quoteAsset, quoteUsdt] = await Promise.all([
      tickerPrice(quote + symbol, fetchImpl),
      tickerPrice(quote + "USDT", fetchImpl)
    ]);
    if (quoteAsset && quoteUsdt) return quoteUsdt / quoteAsset;
  }

  const error = new Error(symbol + " has no available Binance spot conversion route. Choose another asset. No wallet balance was changed.");
  error.status = 409;
  throw error;
}
