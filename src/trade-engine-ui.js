import { auth, db } from './auth.js'
import { collection, onSnapshot, query, where, orderBy, limit } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'

const functions = getFunctions(undefined, 'us-central1')
const ensureWalletAccount = httpsCallable(functions, 'ensureWalletAccount')
const createPlanTrade = httpsCallable(functions, 'createPlanTrade')
const listAwaitingAdminTrades = httpsCallable(functions, 'listAwaitingAdminTrades')
const setTradeResult = httpsCallable(functions, 'setTradeResult')

const tiers = [
  { min: 100, max: 4999.99, rate: 12, seconds: 30, label: '100–4,999.99 USDT' },
  { min: 5000, max: 9999.99, rate: 15, seconds: 60, label: '5,000–9,999.99 USDT' },
  { min: 10000, max: 24999.99, rate: 18, seconds: 90, label: '10,000–24,999.99 USDT' },
  { min: 25000, max: 49999.99, rate: 21, seconds: 120, label: '25,000–49,999.99 USDT' },
  { min: 50000, max: 99999.99, rate: 24, seconds: 180, label: '50,000–99,999.99 USDT' },
  { min: 100000, max: Infinity, rate: 27, seconds: 360, label: '100,000+ USDT' }
]
const fmt = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const tierFor = amount => tiers.find(t => amount >= t.min && amount <= t.max)

export function renderPlanTradePanel() {
  return `
  <section class="server-trade-panel">
    <div class="section-heading"><div><div class="eyebrow">SERVER-RECORDED PLAN TRADES</div><h2>Investment trade</h2><p>Your saved investment tiers apply. An administrator assigns the result after the countdown expires.</p></div><span class="preview-tag">ADMIN RESULT REQUIRED</span></div>
    <div class="server-trade-grid">
      <div class="server-trade-form" id="serverTradeForm">
        <label class="field-label" for="serverTradeAsset">Asset</label>
        <select class="trade-input" id="serverTradeAsset">
          <option value="BTC">BTC / USDT</option><option value="ETH">ETH / USDT</option><option value="BNB">BNB / USDT</option><option value="SOL">SOL / USDT</option><option value="XRP">XRP / USDT</option><option value="DOGE">DOGE / USDT</option><option value="XAUUSD">Gold / XAUUSD</option>
        </select>
        <div class="server-side-choice"><button type="button" class="active-buy" data-server-side="buy">Buy</button><button type="button" data-server-side="sell">Sell</button></div>
        <label class="field-label" for="serverTradeAmount">Investment amount (USDT)</label>
        <input class="trade-input" id="serverTradeAmount" type="number" min="100" step="0.01" value="100" placeholder="Minimum 100 USDT">
        <div class="server-tier-preview" id="serverTierPreview">12% · 30 seconds · risk amount 12.00 USDT</div>
        <p class="investment-disclaimer">The principal is not deducted. The plan risk amount is reserved while the trade is active. On settlement, only the percentage amount is added or deducted.</p>
        <button type="button" class="button button-primary server-trade-confirm" id="serverTradeConfirm">Confirm trade</button>
        <p class="auth-error" id="serverTradeError" role="alert"></p>
      </div>
      <div class="server-trade-history">
        <div class="wallet-panel-heading"><div><span class="eyebrow">YOUR SERVER HISTORY</span><h3>Active trades & history</h3></div><span class="wallet-asset-count" id="serverTradeCount">0 records</span></div>
        <div id="serverTradeList"><p class="wallet-helper">Sign in to load your server-saved trades.</p></div>
      </div>
    </div>
    <p class="table-disclaimer">Trade outcomes are assigned by BIBYT administrators, not by live market-price movement. This is not a market-executed order or a guaranteed return.</p>
  </section>`
}

function tradeRow(trade) {
  const now = Date.now()
  const remaining = Math.max(0, Math.ceil(((trade.expiresAt?.toMillis?.() ?? trade.expiresAt ?? 0) - now) / 1000))
  const status = trade.status === 'active' && remaining === 0 ? 'Awaiting admin result' : trade.status === 'settled' ? `Settled · ${String(trade.result || '').toUpperCase()}` : trade.status.replaceAll('_', ' ')
  const delta = trade.profitLoss == null ? 'Pending' : (trade.profitLoss >= 0 ? '+' : '') + fmt(trade.profitLoss) + ' USDT'
  const outcomeGraph = trade.status === 'settled' ? `<div class="trade-outcome-chart"><small>Plan result · not market price</small><svg viewBox="0 0 180 42" role="img" aria-label="Plan outcome visualization"><path d="M2 34 H178" stroke="currentColor" opacity=".25" fill="none"/><path d="${trade.result === 'win' ? 'M3 32 L35 29 L65 26 L95 19 L125 15 L177 5' : 'M3 5 L35 10 L65 14 L95 21 L125 27 L177 34'}" fill="none" stroke="${trade.result === 'win' ? '#28b783' : '#d85a65'}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><strong>${delta}</strong></div>` : ''
  return `<article class="server-trade-row">
    <div><strong>${esc(trade.asset)} / USDT · ${esc(trade.side?.toUpperCase())}</strong><small>${fmt(trade.amount)} USDT · ${trade.rate}% · ${trade.durationSeconds}s</small></div>
    <div class="server-trade-status"><strong>${esc(status)}</strong><small>${trade.status === 'active' ? remaining + 's remaining' : delta}</small></div>
    ${outcomeGraph}
  </article>`
}

export function bindPlanTradePanel(root, notify) {
  const amountInput = root.querySelector('#serverTradeAmount')
  const preview = root.querySelector('#serverTierPreview')
  const error = root.querySelector('#serverTradeError')
  const button = root.querySelector('#serverTradeConfirm')
  const list = root.querySelector('#serverTradeList')
  const count = root.querySelector('#serverTradeCount')
  let side = 'buy'
  let unsubscribe = null
  let tick = null
  let records = []
  const orderBook = root.querySelector('#liveOrderBook')
  const assetSelect = root.querySelector('#tradeAsset')
  const loadOrderBook = async () => {
    if (!orderBook) return
    const asset = assetSelect?.value || 'BTC'
    if (asset.startsWith('XAU')) { orderBook.innerHTML = '<p class="wallet-helper">No exchange depth feed is available for this gold reference.</p>'; return }
    try {
      const symbol = asset + 'USDT'
      const response = await fetch('https://data-api.binance.vision/api/v3/depth?symbol=' + encodeURIComponent(symbol) + '&limit=8', { cache: 'no-store' })
      if (!response.ok) throw new Error('Depth feed unavailable')
      const data = await response.json()
      const asks = (data.asks || []).slice(0, 6).reverse()
      const bids = (data.bids || []).slice(0, 6)
      const row = (level, type) => '<div class="order-book-row ' + type + '"><strong>' + Number(level[0]).toLocaleString('en-US',{maximumFractionDigits:6}) + '</strong><span>' + Number(level[1]).toLocaleString('en-US',{maximumFractionDigits:5}) + '</span></div>'
      orderBook.innerHTML = asks.map(x => row(x, 'ask')).join('') + '<div class="order-book-spread">Exchange depth · ' + esc(symbol) + '</div>' + bids.map(x => row(x, 'bid')).join('')
    } catch (e) { orderBook.innerHTML = '<p class="wallet-helper">Market depth is temporarily unavailable.</p>' }
  }
  loadOrderBook()
  const bookTimer = setInterval(loadOrderBook, 5000)
  assetSelect?.addEventListener('change', loadOrderBook)
  root.querySelectorAll('[data-orderbook-side]').forEach(b => b.addEventListener('click', () => {
    root.querySelector('[data-server-side="' + b.dataset.orderbookSide + '"]')?.click()
    root.querySelector('#serverTradeForm')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }))
  const updatePreview = () => {
    const amount = Number(amountInput?.value)
    const tier = tierFor(amount)
    if (preview) preview.textContent = tier ? `${tier.rate}% · ${tier.seconds} seconds · risk amount ${fmt(amount * tier.rate / 100)} USDT` : 'Enter at least 100 USDT to match a tier.'
  }
  root.querySelectorAll('[data-server-side]').forEach(b => b.addEventListener('click', () => {
    side = b.dataset.serverSide
    root.querySelectorAll('[data-server-side]').forEach(x => x.classList.toggle('active-buy', x === b && side === 'buy'))
    root.querySelectorAll('[data-server-side]').forEach(x => x.classList.toggle('active-sell', x === b && side === 'sell'))
  }))
  amountInput?.addEventListener('input', updatePreview)
  updatePreview()

  const renderRecords = () => {
    if (!list) return
    if (!records.length) list.innerHTML = '<p class="wallet-helper">No trade records yet.</p>'
    else list.innerHTML = records.map(tradeRow).join('')
    if (count) count.textContent = records.length + ' records'
  }
  if (auth.currentUser) {
    ensureWalletAccount().catch(err => console.warn('BIBYT wallet initialization:', err))
    const q = query(collection(db, 'trades'), where('uid', '==', auth.currentUser.uid), orderBy('createdAt', 'desc'), limit(50))
    unsubscribe = onSnapshot(q, snap => {
      records = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      renderRecords()
    }, err => { if (list) list.innerHTML = '<p class="wallet-helper">Trade history is unavailable until Firestore rules are published.</p>'; console.warn(err) })
    tick = setInterval(renderRecords, 1000)
  }
  button?.addEventListener('click', async () => {
    if (!auth.currentUser) { notify('Please sign in before creating a trade.'); return }
    const amount = Number(amountInput?.value)
    if (!tierFor(amount)) { if (error) error.textContent = 'The minimum investment is 100 USDT.'; return }
    button.disabled = true
    button.textContent = 'Saving trade…'
    if (error) error.textContent = ''
    try {
      const response = await createPlanTrade({ amount, asset: root.querySelector('#serverTradeAsset')?.value || 'BTC', side })
      notify(`Trade saved on the server. ${response.data.durationSeconds}s countdown started.`)
    } catch (e) {
      if (error) error.textContent = e?.message || 'Trade could not be created.'
    } finally {
      button.disabled = false
      button.textContent = 'Confirm trade'
    }
  })
  return () => { unsubscribe?.(); if (tick) clearInterval(tick); clearInterval(bookTimer) }
}

export function renderAdminTradePanel() {
  return `
    <div class="admin-trade-control">
      <div class="admin-safe-note"><strong>Admin-only settlement</strong><span>Only an authenticated admin with the server-side admin claim and an enabled admins/{uid} record can assign Win or Lose. Each settlement is atomic and audited.</span></div>
      <div class="admin-trade-toolbar"><button class="button button-outline" id="refreshAdminTrades">Refresh pending trades</button><span id="adminTradeMessage" aria-live="polite">Pending result queue</span></div>
      <div id="adminTradeQueue"><p class="wallet-helper">Select Refresh to load trades awaiting an administrator result.</p></div>
    </div>`
}

export function bindAdminTradePanel(root) {
  const queue = root.querySelector('#adminTradeQueue')
  const message = root.querySelector('#adminTradeMessage')
  const refresh = root.querySelector('#refreshAdminTrades')
  if (!queue || !refresh) return
  const load = async () => {
    refresh.disabled = true
    if (message) message.textContent = 'Loading secure trade queue…'
    try {
      const response = await listAwaitingAdminTrades()
      const trades = response.data.trades || []
      queue.innerHTML = trades.length ? trades.map(t => `
        <article class="admin-pending-trade">
          <div><strong>${esc(t.asset)} · ${esc(t.side?.toUpperCase())}</strong><small>User ${esc(t.uid)} · ${fmt(t.amount)} USDT · ${t.rate}% · ${t.durationSeconds}s</small><small>Result amount: ${fmt(t.riskAmount)} USDT</small></div>
          <div class="admin-result-actions"><button class="button admin-win" data-result="win" data-trade-id="${esc(t.id)}">Win +${fmt(t.riskAmount)}</button><button class="button admin-lose" data-result="lose" data-trade-id="${esc(t.id)}">Lose −${fmt(t.riskAmount)}</button></div>
        </article>`).join('') : '<p class="wallet-helper">No trades are waiting for an admin result.</p>'
      if (message) message.textContent = trades.length + ' trades awaiting result'
    } catch (e) {
      queue.innerHTML = '<p class="auth-error">Unable to load the admin trade queue. Verify the admin claim, admins document and Functions deployment.</p>'
      if (message) message.textContent = e?.message || 'Admin queue unavailable'
    } finally { refresh.disabled = false }
  }
  refresh.addEventListener('click', load)
  queue.addEventListener('click', async event => {
    const button = event.target.closest('[data-result]')
    if (!button) return
    if (!window.confirm(`Confirm ${button.dataset.result.toUpperCase()} for this expired trade?`)) return
    button.disabled = true
    try {
      await setTradeResult({ tradeId: button.dataset.tradeId, result: button.dataset.result })
      if (message) message.textContent = 'Result recorded and wallet ledger settled.'
      await load()
    } catch (e) {
      button.disabled = false
      if (message) message.textContent = e?.message || 'Settlement failed'
    }
  })
}
