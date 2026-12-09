const BASES = [
  "https://data-api.binance.vision/api/v3/ticker/price",
  "https://api.binance.com/api/v3/ticker/price",
  "https://api1.binance.com/api/v3/ticker/price",
  "https://api2.binance.com/api/v3/ticker/price",
  "https://api3.binance.com/api/v3/ticker/price",
  "https://api.binance.us/api/v3/ticker/price"
];
const QUOTES = ["USDT","USDC","FDUSD","TUSD","USDP","BTC","ETH","BNB","TRY","EUR","BRL","GBP","AUD","BIDR","IDRT","RUB","UAH","DAI","PAX","BUSD","UST","JPY","ZAR","PLN","RON","ARS","NGN","BKRW","BEUR","BVND","VAI"];
const validPrice = value => { const price = Number(value); return price > 0 && Number.isFinite(price) ? price : null; };

async function fetchAllPrices(fetchImpl, requiredAsset) {
  const merged = new Map();
  const pairAssets = new Map();
  for (const base of BASES) {
    try {
      const response = await fetchImpl(base, { headers:{Accept:"application/json"}, cf:{cacheTtl:10,cacheEverything:true} });
      if (!response.ok) continue;
      const data = await response.json().catch(() => null);
      if (!Array.isArray(data) || !data.length) continue;
      const prices = new Map();
      for (const item of data) {
        const price = validPrice(item?.price);
        if (price) prices.set(String(item.symbol || "").toUpperCase(), price);
      }
      for (const [symbol, price] of prices) merged.set(symbol, price);
      // Binance exchangeInfo supplies exact base/quote symbols, including newer
      // quote assets that are not in a hard-coded suffix list.
      try {
        const metadataUrl = base.replace("/ticker/price", "/exchangeInfo");
        const metadataResponse = await fetchImpl(metadataUrl, { headers:{Accept:"application/json"}, cf:{cacheTtl:300,cacheEverything:true} });
        if (metadataResponse.ok) {
          const metadata = await metadataResponse.json().catch(() => null);
          for (const item of metadata?.symbols || []) {
            if (item?.symbol && item?.baseAsset && item?.quoteAsset && item.status === "TRADING" && item.isSpotTradingAllowed !== false) {
              pairAssets.set(String(item.symbol).toUpperCase(), [String(item.baseAsset).toUpperCase(), String(item.quoteAsset).toUpperCase()]);
            }
          }
        }
      } catch { /* exact metadata is an enhancement; retain safe known-pair parsing */ }
      merged.pairAssets = pairAssets;
      if (requiredAsset && findUsdtRoute(requiredAsset, merged)) return merged;
    } catch { /* try another Binance market-data host */ }
  }
  return merged.size ? merged : null;
}

function findUsdtRoute(asset, prices) {
  if (asset === "USDT") return 1;
  const graph = new Map();
  const add = (from,to,rate) => { if (!graph.has(from)) graph.set(from,[]); graph.get(from).push([to,rate]); };
  for (const [pair,price] of prices) {
    const metadataPair = prices.pairAssets?.get(pair);
    const quote = metadataPair?.[1] || QUOTES.find(candidate => pair.endsWith(candidate) && pair.length > candidate.length);
    const base = metadataPair?.[0] || (quote ? pair.slice(0,-quote.length) : "");
    if (!quote) continue;
    if (!base || base === quote) continue;
    add(base,quote,price); add(quote,base,1/price);
  }
  const queue = [[asset,1,0]], visited = new Set([asset]);
  while (queue.length) {
    const [current,rate,depth] = queue.shift();
    if (current === "USDT") return rate;
    if (depth >= 4) continue;
    for (const [next,leg] of graph.get(current) || []) {
      if (visited.has(next)) continue;
      visited.add(next); queue.push([next,rate*leg,depth+1]);
    }
  }
  return null;
}

async function tickerPrice(pair,fetchImpl) {
  for (const base of BASES) {
    for (const endpoint of [base, base.replace("/ticker/price","/avgPrice")]) {
      try {
        const response = await fetchImpl(endpoint+"?symbol="+encodeURIComponent(pair),{headers:{Accept:"application/json"},cf:{cacheTtl:10,cacheEverything:true}});
        if (!response.ok) continue;
        const data = await response.json().catch(() => ({}));
        const price = validPrice(data?.price);
        if (price) return price;
      } catch { /* try another Binance market-data endpoint */ }
    }
  }
  return null;
}

export async function getBinanceConversionPrice(asset,fetchImpl=fetch) {
  const symbol = String(asset||"").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,15}$/.test(symbol)) { const error=new Error("Choose a supported wallet asset."); error.status=400; throw error; }
  if (symbol === "USDT") return 1;
  const snapshot = await fetchAllPrices(fetchImpl,symbol);
  const snapshotPrice = snapshot ? findUsdtRoute(symbol,snapshot) : null;
  if (snapshotPrice) return snapshotPrice;
  for (const quote of ["USDT","USDC","BTC","ETH","BNB","FDUSD","TUSD","TRY","EUR"]) {
    const [direct,inverse,quoteUsdt] = await Promise.all([
      tickerPrice(symbol+quote,fetchImpl), tickerPrice(quote+symbol,fetchImpl),
      quote === "USDT" ? Promise.resolve(1) : tickerPrice(quote+"USDT",fetchImpl)
    ]);
    if (direct && quoteUsdt) return direct*quoteUsdt;
    if (inverse && quoteUsdt) return quoteUsdt/inverse;
  }
  const error=new Error(symbol+" has no available Binance spot conversion route. Choose another asset. No wallet balance was changed."); error.status=409; throw error;
}
