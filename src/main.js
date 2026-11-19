import './style.css'

const app = document.querySelector('#app')

const state = {
  page: 'home',
  marketFilter: 'All assets',
  search: '',
  markets: [],
  marketStatus: 'loading',
  lastUpdated: null,
  mobileMenu: false
}

const featured = [
  { symbol: 'BTCUSDT', base: 'BTC', name: 'Bitcoin', category: 'Crypto', icon: '₿', tone: 'orange' },
  { symbol: 'ETHUSDT', base: 'ETH', name: 'Ethereum', category: 'Crypto', icon: '◆', tone: 'purple' },
  { symbol: 'BNBUSDT', base: 'BNB', name: 'BNB', category: 'Crypto', icon: '⬡', tone: 'gold' },
  { symbol: 'SOLUSDT', base: 'SOL', name: 'Solana', category: 'Crypto', icon: '◎', tone: 'teal' },
  { symbol: 'XRPUSDT', base: 'XRP', name: 'XRP', category: 'Crypto', icon: '✕', tone: 'blue' },
  { symbol: 'DOGEUSDT', base: 'DOGE', name: 'Dogecoin', category: 'Crypto', icon: 'Ð', tone: 'yellow' }
]

const navItems = [
  { id: 'home', label: 'Home' },
  { id: 'markets', label: 'Markets' },
  { id: 'trade', label: 'Trade' },
  { id: 'explore', label: 'Explore' },
  { id: 'wallet', label: 'Wallet' }
]

const money = (value, digits = 2) => {
  if (!Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value)
}

const signedPercent = value => {
  if (!Number.isFinite(value)) return '—'
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`
}

function iconMarkup(item) {
  return `<span class="coin-icon ${item.tone}">${item.icon}</span>`
}

function marketRows() {
  const query = state.search.trim().toLowerCase()
  return state.markets.filter(item => {
    const matchesFilter = state.marketFilter === 'All assets' || item.category === state.marketFilter
    const matchesSearch = !query || `${item.name} ${item.base} ${item.category}`.toLowerCase().includes(query)
    return matchesFilter && matchesSearch
  })
}

function renderMarketTable(limit = Infinity) {
  const rows = marketRows().slice(0, limit)
  if (!rows.length) {
    return `<div class="empty-state"><span class="empty-icon">⌕</span><strong>No matching markets</strong><p>Try another asset name or symbol.</p></div>`
  }
  return rows.map((item, index) => `
    <button class="market-row" data-chart="${item.base}" aria-label="View ${item.name} chart">
      <span class="market-rank">${index + 1}</span>
      <span class="asset-cell">${iconMarkup(item)}<span><strong>${item.name}</strong><small>${item.base} · ${item.category}</small></span></span>
      <strong class="price-cell">${item.price == null ? '—' : '$' + money(item.price, item.price < 1 ? 5 : 2)}</strong>
      <span class="change-pill ${(item.change || 0) >= 0 ? 'positive' : 'negative'}">${signedPercent(item.change)}</span>
      <span class="volume-cell">${item.volume == null ? '—' : '$' + money(item.volume, 0)}</span>
      <span class="row-arrow">↗</span>
    </button>
  `).join('')
}

function marketCard(item) {
  return `
    <button class="asset-card" data-chart="${item.base}">
      <span class="asset-card-top">${iconMarkup(item)}<span class="asset-card-name"><strong>${item.base}</strong><small>${item.name}</small></span><span class="card-arrow">↗</span></span>
      <strong class="asset-card-price">${item.price == null ? '—' : '$' + money(item.price, item.price < 1 ? 5 : 2)}</strong>
      <span class="asset-card-bottom"><span class="change-pill ${(item.change || 0) >= 0 ? 'positive' : 'negative'}">${signedPercent(item.change)}</span><span class="mini-label">24h change</span></span>
    </button>
  `
}

function render() {
  const featuredMarkets = featured.map(f => state.markets.find(m => m.base === f.base)).filter(Boolean)
  const featuredMarkup = featuredMarkets.length
    ? featuredMarkets.slice(0, 4).map(marketCard).join('')
    : '<div class="loading-card">Connecting to public market data…</div>'

  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <a class="brand" href="#home" data-page="home" aria-label="BIBYT home"><span class="brand-mark">B</span><span>BIBYT</span></a>
        <button class="mobile-menu-toggle" id="mobileMenuToggle" aria-label="Toggle navigation" aria-expanded="${state.mobileMenu}">☰</button>
        <nav class="main-nav ${state.mobileMenu ? 'open' : ''}" aria-label="Main navigation">
          ${navItems.map(item => `<button class="nav-link ${state.page === item.id ? 'active' : ''}" data-page="${item.id}">${item.label}</button>`).join('')}
        </nav>
        <div class="top-actions">
          <button class="icon-button theme-toggle" id="themeToggle" aria-label="Toggle theme">◐</button>
          <button class="button button-quiet" data-action="login">Log in</button>
          <button class="button button-primary" data-action="signup">Create account <span>↗</span></button>
        </div>
      </header>

      <main>
        <section class="page-section ${state.page === 'home' ? 'visible' : ''}" id="page-home">
          <div class="hero-section">
            <div class="hero-copy">
              <div class="eyebrow"><span class="live-dot"></span> DIGITAL ASSET MARKETS</div>
              <h1>See the market.<br /><span>Find your next move.</span></h1>
              <p class="hero-description">Explore cryptocurrency and gold markets with a clearer view of prices, market activity and the tools that matter.</p>
              <div class="hero-actions">
                <button class="button button-primary button-large" data-page="markets">Explore markets <span>→</span></button>
                <button class="button button-outline button-large" data-page="trade">Discover BIBYT</button>
              </div>
              <div class="hero-note"><span class="shield-icon">◇</span> Market information for informed decisions. Digital assets involve risk.</div>
            </div>
            <div class="hero-visual" aria-label="Abstract digital market illustration">
              <div class="visual-orbit orbit-one"></div><div class="visual-orbit orbit-two"></div>
              <div class="visual-glow"></div>
              <div class="visual-core"><span>B</span></div>
              <div class="float-tag tag-top"><span class="live-dot"></span> Market overview</div>
              <div class="float-tag tag-bottom"><span class="tag-spark">↗</span> Explore assets</div>
              <div class="visual-grid"></div>
            </div>
          </div>

          <section class="market-overview section-block">
            <div class="section-heading">
              <div><div class="eyebrow">MARKET SNAPSHOT</div><h2>Markets at a glance</h2><p>Public market prices, refreshed automatically.</p></div>
              <button class="text-link" data-page="markets">View all markets <span>→</span></button>
            </div>
            <div class="asset-card-grid">${featuredMarkup}</div>
            <div class="data-footnote"><span class="live-dot"></span><span id="marketStatus">${statusText()}</span><span class="footnote-spacer"></span><span>Public market data · Not investment advice</span></div>
          </section>

          <section class="insight-section section-block">
            <div class="section-heading"><div><div class="eyebrow">BUILT FOR CLARITY</div><h2>Everything in one view</h2><p>A considered starting point for your digital asset journey.</p></div></div>
            <div class="feature-grid">
              <article class="feature-card"><span class="feature-icon blue">⌁</span><h3>Market discovery</h3><p>Explore crypto assets and gold with clear pricing and market movement.</p><button class="text-link" data-page="markets">Explore markets →</button></article>
              <article class="feature-card"><span class="feature-icon violet">◷</span><h3>Trading workspace</h3><p>A dedicated space for charts, market analysis and order tools as they are developed.</p><button class="text-link" data-page="trade">Explore trading →</button></article>
              <article class="feature-card"><span class="feature-icon mint">◇</span><h3>Account and wallet</h3><p>Account and wallet services will be connected through secure, verified systems.</p><button class="text-link" data-page="wallet">Explore wallet →</button></article>
            </div>
          </section>
        </section>

        <section class="page-section ${state.page === 'markets' ? 'visible' : ''}" id="page-markets">
          <div class="page-heading"><div><div class="eyebrow">DISCOVER DIGITAL ASSETS</div><h1>Markets</h1><p>Follow cryptocurrency markets and gold in one place.</p></div><div class="market-live-status"><span class="live-dot"></span><span id="marketStatusPage">${statusText()}</span></div></div>
          <div class="market-toolbar"><div class="filter-tabs">${['All assets', 'Crypto', 'Gold'].map(f => `<button class="filter-tab ${state.marketFilter === f ? 'selected' : ''}" data-filter="${f}">${f}</button>`).join('')}</div><label class="search-box"><span>⌕</span><input id="marketSearch" value="${escapeHtml(state.search)}" placeholder="Search assets" aria-label="Search assets" /><kbd>/</kbd></label></div>
          <div class="market-table-wrap"><div class="market-table-head"><span>#</span><span>Asset</span><span>Last price</span><span>24h change</span><span>24h volume</span><span></span></div><div id="marketRows">${renderMarketTable()}</div></div>
          <p class="table-disclaimer">Prices are indicative public market data and may be delayed. Always verify prices before making financial decisions.</p>
        </section>

        <section class="page-section ${state.page === 'trade' ? 'visible' : ''}" id="page-trade">
          <div class="page-heading"><div><div class="eyebrow">TRADING WORKSPACE</div><h1>Trade</h1><p>A workspace for market analysis and trading tools.</p></div></div>
          <div class="workspace-panel"><div class="workspace-symbol">⌁</div><h2>Trading tools are being prepared</h2><p>The next stage will add interactive charts, asset selection, order previews, risk information and secure order processing.</p><div class="workspace-points"><span>01 · Live market connection</span><span>02 · Charting and analysis</span><span>03 · Secure order services</span></div><button class="button button-primary" data-page="markets">Explore live markets <span>→</span></button></div>
        </section>

        <section class="page-section ${state.page === 'explore' ? 'visible' : ''}" id="page-explore">
          <div class="page-heading"><div><div class="eyebrow">ON-CHAIN EXPLORER</div><h1>Explore</h1><p>A place to look up blockchain activity across supported networks.</p></div></div>
          <div class="workspace-panel"><div class="workspace-symbol">⌕</div><h2>Blockchain explorer is coming next</h2><p>We will connect verified block explorer data so you can look up transaction hashes, wallet addresses and blocks without exposing private keys.</p><div class="workspace-points"><span>Transaction lookup</span><span>Wallet address lookup</span><span>Network-specific explorer links</span></div></div>
        </section>

        <section class="page-section ${state.page === 'wallet' ? 'visible' : ''}" id="page-wallet">
          <div class="page-heading"><div><div class="eyebrow">YOUR ASSETS</div><h1>Wallet</h1><p>A secure home for digital asset account services.</p></div></div>
          <div class="workspace-panel"><div class="workspace-symbol">◇</div><h2>Wallet services are not connected yet</h2><p>We will build deposit, withdrawal, conversion and transfer workflows only after secure server-side verification and transaction controls are ready.</p><div class="workspace-points"><span>Deposit and withdrawal review</span><span>Supported assets and networks</span><span>Transaction history and security</span></div><button class="button button-primary" data-action="signup">Create an account <span>→</span></button></div>
        </section>
      </main>

      <footer class="site-footer"><a class="brand footer-brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a><p>Explore cryptocurrency and gold markets, charts and portfolio tools.</p><span>© ${new Date().getFullYear()} BIBYT. Digital assets involve risk.</span></footer>
    </div>
    <div class="chart-modal" id="chartModal" aria-hidden="true"><div class="chart-backdrop" data-close-chart></div><div class="chart-dialog"><div class="chart-dialog-head"><div><span class="eyebrow">MARKET CHART</span><h2 id="chartTitle">Asset chart</h2></div><button class="icon-button" data-close-chart aria-label="Close chart">✕</button></div><div id="chartMount" class="chart-mount"></div><p class="chart-note">Chart provided by TradingView. Market data may differ across providers.</p></div></div>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>
  `

  bindEvents()
}

function statusText() {
  if (state.marketStatus === 'loading') return 'Connecting to market data'
  if (state.marketStatus === 'error') return 'Market data temporarily unavailable'
  return state.lastUpdated ? `Live data updated ${state.lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Market data connected'
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
}

function bindEvents() {
  app.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.page)))
  app.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
    state.marketFilter = button.dataset.filter
    refreshMarketView()
  }))
  app.querySelectorAll('[data-chart]').forEach(button => button.addEventListener('click', () => openChart(button.dataset.chart)))
  app.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => showToast('Secure account registration and login are the next development stage.')))
  app.querySelectorAll('[data-close-chart]').forEach(button => button.addEventListener('click', closeChart))
  document.querySelector('#mobileMenuToggle')?.addEventListener('click', () => {
    state.mobileMenu = !state.mobileMenu
    render()
  })
  document.querySelector('#themeToggle')?.addEventListener('click', toggleTheme)
  document.querySelector('#marketSearch')?.addEventListener('input', event => {
    state.search = event.target.value
    const cursor = event.target.selectionStart
    const rows = document.querySelector('#marketRows')
    if (rows) rows.innerHTML = renderMarketTable()
    bindChartRows(rows)
    const input = document.querySelector('#marketSearch')
    input?.focus()
    input?.setSelectionRange(cursor, cursor)
  })
}

function bindChartRows(root) {
  root?.querySelectorAll('[data-chart]').forEach(button => button.addEventListener('click', () => openChart(button.dataset.chart)))
}

function refreshMarketView() {
  const rows = document.querySelector('#marketRows')
  if (rows) rows.innerHTML = renderMarketTable()
  bindChartRows(rows)
  document.querySelectorAll('[data-filter]').forEach(button => button.classList.toggle('selected', button.dataset.filter === state.marketFilter))
}

function navigate(page) {
  if (!navItems.some(item => item.id === page)) return
  state.page = page
  state.mobileMenu = false
  history.replaceState({ page }, '', `#${page}`)
  render()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function toggleTheme() {
  const dark = document.documentElement.dataset.theme !== 'light'
  document.documentElement.dataset.theme = dark ? 'light' : 'dark'
  localStorage.setItem('bibyt-theme', dark ? 'light' : 'dark')
}

function showToast(message) {
  const toast = document.querySelector('#toast')
  if (!toast) return
  toast.textContent = message
  toast.classList.add('show')
  window.clearTimeout(showToast.timer)
  showToast.timer = window.setTimeout(() => toast.classList.remove('show'), 3600)
}

function openChart(base) {
  const modal = document.querySelector('#chartModal')
  const title = document.querySelector('#chartTitle')
  const mount = document.querySelector('#chartMount')
  if (!modal || !mount) return
  const asset = state.markets.find(item => item.base === base)
  title.textContent = asset ? `${asset.name} · ${asset.base}/USDT` : `${base} market chart`
  const symbol = base === 'XAU' ? 'OANDA:XAUUSD' : `BINANCE:${base}USDT`
  mount.innerHTML = `<iframe title="${escapeHtml(base)} market chart" src="https://www.tradingview.com/widgetembed/?symbol=${encodeURIComponent(symbol)}&interval=60&hidesidetoolbar=0&symboledit=1&saveimage=0&toolbarbg=%23f1f3f6&theme=dark&style=1&timezone=Etc%2FUTC&withdateranges=1&hideideas=1" allowtransparency="true" frameborder="0" loading="lazy"></iframe>`
  modal.classList.add('open')
  modal.setAttribute('aria-hidden', 'false')
  document.body.classList.add('modal-open')
}

function closeChart() {
  const modal = document.querySelector('#chartModal')
  if (!modal) return
  modal.classList.remove('open')
  modal.setAttribute('aria-hidden', 'true')
  document.querySelector('#chartMount').innerHTML = ''
  document.body.classList.remove('modal-open')
}

async function loadMarkets() {
  try {
    const response = await fetch('https://data-api.binance.vision/api/v3/ticker/24hr', { cache: 'no-store' })
    if (!response.ok) throw new Error('Market provider response was not successful')
    const tickers = await response.json()
    const bySymbol = new Map(tickers.map(ticker => [ticker.symbol, ticker]))
    const crypto = featured.map(asset => {
      const ticker = bySymbol.get(asset.symbol)
      if (!ticker) return null
      return {
        ...asset,
        price: Number(ticker.lastPrice),
        change: Number(ticker.priceChangePercent),
        volume: Number(ticker.quoteVolume)
      }
    }).filter(Boolean)
    let gold = []
    try {
      const goldResponse = await fetch('https://xaus.com/api/v1/spot?compact=1', { cache: 'no-store' })
      if (goldResponse.ok) {
        const payload = await goldResponse.json()
        const price = Number(payload.price ?? payload.gold ?? payload.data?.price)
        if (Number.isFinite(price) && price > 0) gold = [{ base: 'XAU', name: 'Gold', category: 'Gold', icon: 'Au', tone: 'gold', price, change: Number(payload.changePercent ?? payload.change_percent), volume: null }]
      }
    } catch { /* Gold provider may be unavailable; crypto data remains useful. */ }
    state.markets = [...crypto, ...gold]
    state.marketStatus = state.markets.length ? 'ready' : 'error'
    state.lastUpdated = new Date()
  } catch (error) {
    state.marketStatus = 'error'
    console.warn('BIBYT market data could not be refreshed:', error)
  }
  render()
}

window.addEventListener('hashchange', () => {
  const page = location.hash.slice(1)
  if (navItems.some(item => item.id === page)) {
    state.page = page
    render()
  }
})

window.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeChart()
  if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    if (state.page === 'markets') {
      event.preventDefault()
      document.querySelector('#marketSearch')?.focus()
    }
  }
})

const savedTheme = localStorage.getItem('bibyt-theme')
if (savedTheme === 'light') document.documentElement.dataset.theme = 'light'

state.page = navItems.some(item => item.id === location.hash.slice(1)) ? location.hash.slice(1) : 'home'
render()
loadMarkets()
window.setInterval(loadMarkets, 60000)
