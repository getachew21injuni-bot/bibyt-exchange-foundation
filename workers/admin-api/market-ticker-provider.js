const BINANCE_HOSTS = [
  "https://data-api.binance.vision",
  "https://api.binance.com",
  "https://api1.binance.com",
  "https://api2.binance.com",
  "https://api3.binance.com",
  "https://api4.binance.com"
];

async function readBinance(fetchImpl, path) {
  const responses = BINANCE_HOSTS.map(async host => {
    const response = await fetchImpl(host + path, {
      headers: { Accept: "application/json" },
      cf: { cacheTtl: 5, cacheEverything: true },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error("Binance returned " + response.status);
    const payload = await response.json();
    if (!Array.isArray(payload) || !payload.length) throw new Error("Binance returned no tickers");
    return payload;
  });
  return Promise.any(responses);
}

async function readOkx(fetchImpl) {
  const response = await fetchImpl("https://www.okx.com/api/v5/market/tickers?instType=SPOT", {
    headers: { Accept: "application/json" },
    cf: { cacheTtl: 5, cacheEverything: true },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error("OKX returned " + response.status);
  const payload = await response.json();
  if (payload?.code !== "0" || !Array.isArray(payload.data) || !payload.data.length) {
    throw new Error("OKX returned no spot tickers");
  }
  const items = payload.data
    .filter(ticker => typeof ticker.instId === "string" && ticker.instId.endsWith("-USDT"))
    .map(ticker => {
      const lastPrice = Number(ticker.last);
      const open24h = Number(ticker.open24h);
      const quoteVolume = Number(ticker.volCcy24h);
      return {
        symbol: ticker.instId.replace("-", ""),
        lastPrice,
        priceChangePercent: open24h > 0 ? ((lastPrice / open24h) - 1) * 100 : null,
        quoteVolume: Number.isFinite(quoteVolume) && quoteVolume >= 0 ? quoteVolume : null
      };
    })
    .filter(item => Number.isFinite(item.lastPrice) && item.lastPrice > 0);
  if (!items.length) throw new Error("OKX returned no valid USDT spot prices");
  return items;
}

export async function fetchMarketTickers(fetchImpl = fetch) {
  try {
    let tickers;
    let source = "Binance Spot · 24h ticker";
    try {
      tickers = await readBinance(fetchImpl, "/api/v3/ticker/24hr");
    } catch (_) {
      tickers = await readBinance(fetchImpl, "/api/v3/ticker/price");
      source = "Binance Spot · price fallback";
    }
    const items = tickers
      .filter(item => typeof item.symbol === "string" && item.symbol.endsWith("USDT") &&
        Number(item.lastPrice ?? item.price) > 0)
      .map(item => ({
        symbol: item.symbol,
        lastPrice: Number(item.lastPrice ?? item.price),
        priceChangePercent: item.priceChangePercent == null ? null : Number(item.priceChangePercent),
        quoteVolume: item.quoteVolume == null ? null : Number(item.quoteVolume)
      }));
    if (!items.length) throw new Error("Binance returned no valid USDT prices");
    return { items, source };
  } catch (binanceError) {
    const items = await readOkx(fetchImpl);
    return { items, source: "OKX Spot · 24h ticker" };
  }
}
