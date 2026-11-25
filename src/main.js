import './style.css'
import { auth, readyAuth, watchAuth, loginWithEmail, registerWithEmail, logoutUser } from './auth.js'
import {
  ensureMyProfile, getMyProfile, getMyWallet, listMyWalletRequests, listMyKycRequests, listMySupportThreads,
  listMyNotifications, markNotificationRead, getMyAdminStatus, listAdminWalletRequests, listAdminKycRequests,
  listAdminSupportThreads
} from './firestore.js'
import { renderWalletWorkspace, renderAdminWorkspace, bindAccountWorkspace, bindSupportPanel } from './account-ui.js'
import { renderProfileWorkspace, bindProfileWorkspace } from './profile-ui.js'

const app = document.querySelector('#app')
const state = {
  page: 'home', showWelcome: !sessionStorage.getItem('bibyt-visitor-choice'), supportOpen: false, marketFilter: 'All assets', search: '', markets: [],
  marketStatus: 'loading', lastUpdated: null, mobileMenu: false,
  user: null, profile: null, authReady: false, authMode: 'login', isAdmin: false, notificationsOpen: false, wallet: null, walletRequests: [], kycRequests: [], supportThreads: [], notifications: [], adminWalletRequests: [], adminKycRequests: [], adminSupportThreads: [],
  selectedAsset: 'BTC', side: 'buy', orderType: 'market', amount: '100',
  quoteCurrency: 'USDT', watchlist: ['BTC', 'ETH', 'SOL'], orderPreview: null
}
const featured = [
  { symbol: 'BTCUSDT', base: 'BTC', name: 'Bitcoin', category: 'Crypto', icon: '₿', tone: 'orange' },
  { symbol: 'ETHUSDT', base: 'ETH', name: 'Ethereum', category: 'Crypto', icon: '◆', tone: 'purple' },
  { symbol: 'BNBUSDT', base: 'BNB', name: 'BNB', category: 'Crypto', icon: '⬡', tone: 'gold' },
  { symbol: 'SOLUSDT', base: 'SOL', name: 'Solana', category: 'Crypto', icon: '◎', tone: 'teal' },
  { symbol: 'XRPUSDT', base: 'XRP', name: 'XRP', category: 'Crypto', icon: '✕', tone: 'blue' },
  { symbol: 'DOGEUSDT', base: 'DOGE', name: 'Dogecoin', category: 'Crypto', icon: 'Ð', tone: 'yellow' }
]
const navItems = [{id:'home',label:'Home'},{id:'markets',label:'Markets'},{id:'trade',label:'Trade'},{id:'explore',label:'Browser'},{id:'wallet',label:'Wallet'},{id:'profile',label:'Profile'},{id:'admin',label:'Admin'}]
const money = (v,d=2) => Number.isFinite(v) ? new Intl.NumberFormat('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}).format(v) : '—'
const signed = v => Number.isFinite(v) ? `${v>=0?'+':''}${v.toFixed(2)}%` : '—'
const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const iconMarkup = item => `<span class="coin-icon ${item.tone}">${item.icon}</span>`
const getAsset = base => state.markets.find(m=>m.base===base) || featured.find(m=>m.base===base)
const statusText = () => state.marketStatus==='loading'?'Connecting to market data':state.marketStatus==='error'?'Market data temporarily unavailable':state.lastUpdated?`Updated ${state.lastUpdated.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`:'Market data connected'
function marketRows(){
 const q=state.search.trim().toLowerCase()
 return state.markets.filter(m=>(state.marketFilter==='All assets'||m.category===state.marketFilter)&&(!q||`${m.name} ${m.base} ${m.category}`.toLowerCase().includes(q)))
}
function marketTable(limit=Infinity){
 const rows=marketRows().slice(0,limit)
 if(!rows.length)return '<div class="empty-state"><span class="empty-icon">⌕</span><strong>No matching markets</strong><p>Try another asset name or symbol.</p></div>'
 return rows.map((m,i)=>`<button class="market-row" data-chart="${m.base}"><span class="market-rank">${i+1}</span><span class="asset-cell">${iconMarkup(m)}<span><strong>${m.name}</strong><small>${m.base} · ${m.category}</small></span></span><strong class="price-cell">${m.price==null?'—':'$'+money(m.price,m.price<1?5:2)}</strong><span class="change-pill ${(m.change||0)>=0?'positive':'negative'}">${signed(m.change)}</span><span class="volume-cell">${m.volume==null?'—':'$'+money(m.volume,0)}</span><span class="row-arrow">↗</span></button>`).join('')
}
function assetCard(m){
 return `<button class="asset-card" data-chart="${m.base}"><span class="asset-card-top">${iconMarkup(m)}<span class="asset-card-name"><strong>${m.base}</strong><small>${m.name}</small></span><span class="card-arrow">↗</span></span><strong class="asset-card-price">${m.price==null?'—':'$'+money(m.price,m.price<1?5:2)}</strong><span class="asset-card-bottom"><span class="change-pill ${(m.change||0)>=0?'positive':'negative'}">${signed(m.change)}</span><span class="mini-label">24h change</span></span></button>`
}
function render(){
 const cards=featured.map(f=>state.markets.find(m=>m.base===f.base)).filter(Boolean)
 const current=getAsset(state.selectedAsset)
 const price=current?.price
 const amount=Number(state.amount)
 const estimate=Number.isFinite(price)&&price>0&&Number.isFinite(amount)&&amount>0?amount/price:null
 app.innerHTML=`
 <div class="app-shell">
  <header class="topbar">
   <a class="brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a>
   <button class="mobile-menu-toggle" id="mobileMenuToggle" aria-label="Toggle navigation">☰</button>
   <nav class="main-nav ${state.mobileMenu?'open':''}" aria-label="Main navigation">${navItems.filter(n=>(n.id!=='wallet'||state.user)&&(n.id!=='profile'||state.user)&&(n.id!=='admin'||state.isAdmin)).map(n=>`<button class="nav-link ${state.page===n.id?'active':''}" data-page="${n.id}">${n.label}</button>`).join('')}</nav>
   <div class="top-actions"><button class="icon-button" id="themeToggle" aria-label="Toggle theme">◐</button>${state.user?`<button class="icon-button notification-bell" data-action="notifications" aria-label="Notifications">♢<span class="notification-count">${state.notifications.filter(n=>!n.read).length}</span></button><button class="button button-quiet" data-page="profile">Profile</button><span class="signed-in-label">${escapeHtml(state.user.email||'Account')}</span><button class="button button-quiet" data-action="logout">Log out</button>`:`<button class="button button-quiet" data-action="login">Log in</button><button class="button button-primary" data-action="signup">Create account <span>↗</span></button>`}</div>
  </header>
  ${state.user&&state.notificationsOpen?`<section class="notification-drawer"><div class="account-panel-heading"><div><span class="eyebrow">ACCOUNT UPDATES</span><h2>Notifications</h2></div><button class="button button-outline" data-action="notifications">Close</button></div>${state.notifications.length?state.notifications.map(n=>`<article class="account-list-row"><div><strong>${escapeHtml(n.title||'Notification')}</strong><small>${escapeHtml(n.body||'')}</small></div>${n.read?'<span class="account-status status-read">Read</span>':`<button class="button button-outline" data-mark-notification="${escapeHtml(n.id)}">Mark read</button>`}</article>`).join(''):'<p class="account-empty">You have no notifications.</p>'}</section>`:''}
  <div class="hot-coins-strip"><span class="hot-coins-label">● HOT MARKETS</span><div class="hot-coins-track" id="hotCoinsTrack">Loading market movers…</div></div>
  <main>
   <section class="page-section ${state.page==='home'?'visible':''}" id="page-home">
    <div class="hero-section"><div class="hero-copy"><div class="eyebrow"><span class="live-dot"></span> DIGITAL ASSET MARKETS</div><h1>Trade with a<br><span>clearer perspective.</span></h1><p class="hero-description">Discover cryptocurrency and gold markets, follow price movements and explore a modern trading workspace built around clarity.</p><div class="hero-actions"><button class="button button-primary button-large" data-page="markets">Explore markets <span>→</span></button><button class="button button-outline button-large" data-page="trade">Open trading view</button></div><div class="hero-note"><span class="shield-icon">◇</span> Market information for informed decisions. Digital assets involve risk.</div></div><div class="hero-visual"><div class="visual-orbit orbit-one"></div><div class="visual-orbit orbit-two"></div><div class="visual-glow"></div><div class="visual-core"><span>B</span></div><div class="float-tag tag-top"><span class="live-dot"></span> Market overview</div><div class="float-tag tag-bottom"><span class="tag-spark">↗</span> Explore assets</div><div class="visual-grid"></div></div></div>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">MARKET SNAPSHOT</div><h2>Markets at a glance</h2><p>Public market prices, refreshed automatically.</p></div><button class="text-link" data-page="markets">View all markets →</button></div><div class="asset-card-grid">${cards.length?cards.slice(0,4).map(assetCard).join(''):'<div class="loading-card">Connecting to public market data…</div>'}</div><div class="data-footnote"><span class="live-dot"></span><span>${statusText()}</span><span class="footnote-spacer"></span><span>Public market data · Not investment advice</span></div></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">THE BIBYT EXPERIENCE</div><h2>Markets, tools and insight</h2><p>Explore the platform before creating an account.</p></div></div><div class="feature-grid"><article class="feature-card"><span class="feature-icon blue">⌁</span><h3>Market discovery</h3><p>Compare crypto assets and gold with clear pricing and market movement.</p><button class="text-link" data-page="markets">Explore markets →</button></article><article class="feature-card"><span class="feature-icon violet">◷</span><h3>Trading workspace</h3><p>Review charts, order previews, market depth concepts and risk information.</p><button class="text-link" data-page="trade">Explore trading →</button></article></div></section>
   </section>
   <section class="page-section ${state.page==='markets'?'visible':''}" id="page-markets"><div class="page-heading"><div><div class="eyebrow">DISCOVER DIGITAL ASSETS</div><h1>Markets</h1><p>Follow cryptocurrency markets and gold in one place.</p></div><div class="market-live-status"><span class="live-dot"></span><span>${statusText()}</span></div></div><div class="market-toolbar"><div class="filter-tabs">${['All assets','Crypto','Gold'].map(f=>`<button class="filter-tab ${state.marketFilter===f?'selected':''}" data-filter="${f}">${f}</button>`).join('')}</div><label class="search-box"><span>⌕</span><input id="marketSearch" value="${escapeHtml(state.search)}" placeholder="Search assets" aria-label="Search assets"><kbd>/</kbd></label></div><div class="market-table-wrap"><div class="market-table-head"><span>#</span><span>Asset</span><span>Last price</span><span>24h change</span><span>24h volume</span><span></span></div><div id="marketRows">${marketTable()}</div></div><p class="table-disclaimer">Indicative public market data may be delayed or unavailable. Verify prices independently before making financial decisions.</p></section>
   <section class="page-section ${state.page==='trade'?'visible':''}" id="page-trade">
    <div class="page-heading"><div><div class="eyebrow">ADVANCED TRADING WORKSPACE</div><h1>Trade</h1><p>Explore public market charts and asset movement. Private trading controls require secure sign-in.</p></div><div class="market-live-status"><span class="live-dot"></span> Public market data</div></div>
    <div class="trade-layout">
     <div class="trade-main">
      <div class="trade-marketbar"><div class="trade-pair"><span class="pair-icon">${current?iconMarkup(current):'₿'}</span><div><strong>${current?.base||'BTC'} / USDT</strong><small>${current?.name||'Bitcoin'} · Spot market</small></div><select id="tradeAsset" aria-label="Select trading asset"><option value="BTC" ${state.selectedAsset==='BTC'?'selected':''}>BTC / USDT</option><option value="ETH" ${state.selectedAsset==='ETH'?'selected':''}>ETH / USDT</option><option value="BNB" ${state.selectedAsset==='BNB'?'selected':''}>BNB / USDT</option><option value="SOL" ${state.selectedAsset==='SOL'?'selected':''}>SOL / USDT</option><option value="XRP" ${state.selectedAsset==='XRP'?'selected':''}>XRP / USDT</option><option value="DOGE" ${state.selectedAsset==='DOGE'?'selected':''}>DOGE / USDT</option><option value="XAU" ${state.selectedAsset==='XAU'?'selected':''}>Gold / USDT</option></select></div><div class="trade-price"><strong>${price?'$'+money(price,price<1?5:2):'—'}</strong><span class="${(current?.change||0)>=0?'up':'down'}">${signed(current?.change)} 24h</span></div></div>
      <div class="chart-panel"><div class="chart-panel-head"><div><strong>Price chart</strong><small>Interactive chart supplied by TradingView</small></div><button class="text-link" data-chart="${state.selectedAsset}">Expand chart ↗</button></div><div class="trade-chart-frame" id="tradeChartFrame"><div class="chart-placeholder">Select an asset to load its chart.</div></div></div>
      <div class="trade-lower-grid"><div class="subpanel"><div class="subpanel-title"><strong>Market overview</strong><span>24 hours</span></div><div class="metric-line"><span>Last price</span><strong>${price?'$'+money(price,price<1?5:2):'—'}</strong></div><div class="metric-line"><span>24h change</span><strong class="${(current?.change||0)>=0?'up':'down'}">${signed(current?.change)}</strong></div><div class="metric-line"><span>24h volume</span><strong>${current?.volume?'$'+money(current.volume,0):'—'}</strong></div></div><div class="subpanel"><div class="subpanel-title"><strong>Market information</strong><span>Spot</span></div><p class="market-info-copy">Prices shown here come from public market data providers. Execution prices, spreads and available liquidity may differ by venue.</p><button class="text-link" data-page="markets">Browse all markets →</button></div></div>
     </div>
     <aside class="order-panel">
      <div class="order-panel-head"><strong>Spot order</strong><span class="preview-tag">ORDER PREVIEW</span></div>
      <div class="side-switch"><button type="button" data-side="buy" class="${state.side==='buy'?'active-buy':''}">Buy</button><button type="button" data-side="sell" class="${state.side==='sell'?'active-sell':''}">Sell</button></div>
      <div class="order-type-switch"><button type="button" data-order-type="market" class="${state.orderType==='market'?'chosen':''}">Market</button><button type="button" data-order-type="limit" class="${state.orderType==='limit'?'chosen':''}">Limit</button></div>
      <label class="field-label" for="orderAmount">Amount (USDT)</label>
      <div class="amount-input-wrap"><input class="trade-input" id="orderAmount" type="number" min="1" step="0.01" value="${escapeHtml(state.amount)}" inputmode="decimal"><span>USDT</span></div>
      <div class="quick-amounts"><button type="button" data-amount="25">$25</button><button type="button" data-amount="50">$50</button><button type="button" data-amount="100">$100</button><button type="button" data-amount="250">$250</button></div>
      ${state.orderType==='limit'?'<label class="field-label" for="limitPrice">Limit price (USDT)</label><input class="trade-input" id="limitPrice" type="number" min="0.00000001" step="any" placeholder="Enter your limit price">':''}
      <div class="order-summary"><div><span>Reference price</span><strong>${price?'$'+money(price,price<1?5:2):'Waiting for price'}</strong></div><div><span>Estimated quantity</span><strong>${estimate?money(estimate,6)+' '+state.selectedAsset:'—'}</strong></div><div><span>Order type</span><strong>${state.orderType.toUpperCase()}</strong></div></div>
      <button type="button" class="button ${state.side==='buy'?'button-buy':'button-sell'} order-preview-button" data-order-preview>Review ${state.side==='buy'?'Buy':'Sell'} order</button>
      ${orderPreviewMarkup}
      <p class="order-disclaimer">Quote preview only. Live order execution and wallet settlement are not connected yet. Digital assets can lose value.</p>
     </aside>
    </div>
    <section class="section-block trade-tiers"><div class="section-heading"><div><div class="eyebrow">TRADE CONFIGURATION</div><h2>Trade plans and controls</h2><p>Proposed settings are for review only and are not enabled trading offers.</p></div></div><div class="tier-notice">Any duration-based return rates or profit targets require independent legal, financial and risk review. BIBYT does not promise fixed or guaranteed returns.</div><div class="trade-controls-grid"><article><strong>Risk controls</strong><p>Balance checks, order limits, volatility checks, audit records and server-side validation before any live order.</p></article><article><strong>Supported markets</strong><p>Crypto spot pairs and gold market data can be explored. Live execution depends on approved providers and market availability.</p></article><article><strong>Trade history</strong><p>Authenticated users will see verified order status and settlement records; visitor accounts cannot access private activity.</p></article></div></section>
   </section>
   <section class="page-section ${state.page==='wallet'&&state.user?'visible':''}" id="page-wallet"><div class="page-heading"><div><div class="eyebrow">PRIVATE ACCOUNT AREA</div><h1>Wallet</h1><p>Manage wallet requests, account verification and private support conversations.</p></div></div><div id="walletWorkspace"></div></section>
   <section class="page-section ${state.page==='profile'&&state.user?'visible':''}" id="page-profile"><div class="page-heading"><div><div class="eyebrow">ACCOUNT SETTINGS</div><h1>Profile</h1><p>Manage your personal information, privacy, notifications and security.</p></div></div><div id="profileWorkspace"></div></section>
   <section class="page-section ${state.page==='admin'&&state.isAdmin?'visible':''}" id="page-admin"><div class="page-heading"><div><div class="eyebrow">BIBYT ADMINISTRATION</div><h1>Admin dashboard</h1><p>Review account requests and manage customer communications.</p></div></div><div id="adminWorkspace"></div></section>
   <section class="page-section ${state.page==='explore'?'visible':''}" id="page-explore"><div class="page-heading"><div><div class="eyebrow">ON-CHAIN EXPLORER</div><h1>Explore</h1><p>Look up blockchain activity across supported networks.</p></div></div><div class="workspace-panel"><div class="workspace-symbol">⌕</div><h2>Blockchain explorer connection is next</h2><p>Search transaction hashes, wallet addresses and blocks using verified network data. No private keys are requested.</p><div class="workspace-points"><span>Transaction lookup</span><span>Wallet address lookup</span><span>Network explorer links</span></div></div></section>
  </main>
  <footer class="site-footer"><a class="brand footer-brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a><p>Explore cryptocurrency and gold markets, charts and portfolio tools.</p><span>© ${new Date().getFullYear()} BIBYT. Digital assets involve risk.</span></footer>
 </div>
 <div class="chart-modal" id="chartModal" aria-hidden="true"><div class="chart-backdrop" data-close-chart></div><div class="chart-dialog"><div class="chart-dialog-head"><div><span class="eyebrow">MARKET CHART</span><h2 id="chartTitle">Asset chart</h2></div><button class="icon-button" data-close-chart>✕</button></div><div id="chartMount" class="chart-mount"></div><p class="chart-note">Chart provided by TradingView. Market data may differ across providers.</p></div></div><div class="visitor-welcome" id="visitorWelcome"><div class="welcome-backdrop"></div><div class="welcome-card"><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow">WELCOME TO BIBYT</div><h2>Your market journey<br><span>starts here.</span></h2><p>Sign in or create an account for your personal BIBYT experience. Or continue as a visitor to explore public cryptocurrency and gold markets.</p><div class="welcome-actions"><button class="button button-primary" id="welcomeLogin">Log in</button><button class="button button-outline" id="welcomeSignup">Create account</button></div><button class="visitor-continue" id="welcomeGuest">Continue exploring markets ↗</button><div class="welcome-safe">Private account information stays protected.</div></div></div><button class="support-launcher" id="supportLauncher">✦ AI Support <span class="support-status-dot"></span></button><section class="support-panel" id="supportPanel"><div class="support-head"><strong>BIBYT Assistant</strong><button id="supportClose">×</button></div><div class="support-chat" id="supportChat"><p class="bot-message">Hello! Ask me about public markets, gold, getting started or account safety.</p><button data-faq="markets">Explore markets</button><button data-faq="gold">Gold prices</button><button data-faq="security">Account security</button></div><form class="support-compose" id="supportForm"><input id="supportInput" placeholder="Ask a question…"><button>↑</button></form><small class="support-disclaimer">AI provider connection is not active yet. Never share passwords or private keys.</small></section><div class="auth-modal" id="authModal" aria-hidden="true"><div class="auth-backdrop" data-close-auth></div><form class="auth-card" id="authForm"><button type="button" class="auth-close" data-close-auth aria-label="Close">×</button><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow" id="authEyebrow">SECURE ACCOUNT ACCESS</div><h2 id="authTitle">Welcome back</h2><p id="authDescription">Log in to access your private account area.</p><label class="auth-label" for="authEmail">Email address</label><input id="authEmail" class="auth-input" type="email" autocomplete="email" required placeholder="you@example.com"><label class="auth-label" for="authPassword">Password</label><input id="authPassword" class="auth-input" type="password" autocomplete="current-password" minlength="6" required placeholder="At least 6 characters"><p class="auth-error" id="authError" role="alert"></p><button class="button button-primary auth-submit" id="authSubmit" type="submit">Log in</button><button class="auth-switch" id="authSwitch" type="button">New to BIBYT? Create an account</button><p class="auth-privacy">Your account is protected by Firebase Authentication. Never share your password.</p></form></div><div class="toast" id="toast" role="status" aria-live="polite"></div>`
 const profileMount=document.querySelector('#profileWorkspace')
  if(profileMount)profileMount.innerHTML=renderProfileWorkspace({user:state.user,profile:state.profile||{}})\n  bindProfileWorkspace({onSaved:refreshAccountData})\n  const walletMount=document.querySelector('#walletWorkspace')
 if(walletMount)walletMount.innerHTML=renderWalletWorkspace(state)
 const adminMount=document.querySelector('#adminWorkspace')
 if(adminMount)adminMount.innerHTML=renderAdminWorkspace({walletRequests:state.adminWalletRequests,kycRequests:state.adminKycRequests,supportThreads:state.adminSupportThreads})
 if(state.supportOpen)document.querySelector('#supportPanel')?.classList.add('open')
 bindAccountWorkspace({user:state.user,walletRequests:state.adminWalletRequests,kycRequests:state.adminKycRequests,onRefresh:refreshAccountData,toast:showToast})
 bindSupportPanel({user:state.user,toast:showToast})
 bindEvents()
 if(state.page==='trade')loadTradeChart();renderHotCoins()
}
async function refreshAccountData(){
 if(!state.user){state.profile=null;state.wallet=null;state.walletRequests=[];state.kycRequests=[];state.supportThreads=[];state.notifications=[];state.isAdmin=false;state.adminWalletRequests=[];state.adminKycRequests=[];state.adminSupportThreads=[];return}
 const uid=state.user.uid
 try{
  const [profile,wallet,walletRequests,kycRequests,supportThreads,notifications,isAdmin]=await Promise.all([
   getMyProfile().then(p=>p||ensureMyProfile(state.user.displayName||'')).catch(()=>null),getMyWallet().catch(()=>null),listMyWalletRequests().catch(()=>[]),listMyKycRequests().catch(()=>[]),
   listMySupportThreads().catch(()=>[]),listMyNotifications().catch(()=>[]),getMyAdminStatus().catch(()=>false)
  ])
  if(!state.user||state.user.uid!==uid)return
  state.profile=profile;state.wallet=wallet;state.walletRequests=walletRequests;state.kycRequests=kycRequests;state.supportThreads=supportThreads;state.notifications=notifications;state.isAdmin=isAdmin
  if(isAdmin){
   const [adminWalletRequests,adminKycRequests,adminSupportThreads]=await Promise.all([
    listAdminWalletRequests().catch(()=>[]),listAdminKycRequests().catch(()=>[]),listAdminSupportThreads().catch(()=>[])
   ])
   if(!state.user||state.user.uid!==uid)return
   state.adminWalletRequests=adminWalletRequests;state.adminKycRequests=adminKycRequests;state.adminSupportThreads=adminSupportThreads
  }else{
   state.adminWalletRequests=[];state.adminKycRequests=[];state.adminSupportThreads=[]
   if(state.page==='admin')state.page='home'
  }
  render()
 }catch(error){console.warn('BIBYT account data refresh failed:',error);showToast('Some account information could not be loaded.')}
}
function openAuth(mode){state.authMode=mode;const modal=document.querySelector('#authModal');const title=document.querySelector('#authTitle');const desc=document.querySelector('#authDescription');const submit=document.querySelector('#authSubmit');const sw=document.querySelector('#authSwitch');if(!modal)return;title.textContent=mode==='login'?'Welcome back':'Create your BIBYT account';desc.textContent=mode==='login'?'Log in to access your private account area.':'Create an account to access your private BIBYT area.';submit.textContent=mode==='login'?'Log in':'Create account';sw.textContent=mode==='login'?'New to BIBYT? Create an account':'Already have an account? Log in';document.querySelector('#authError').textContent='';modal.classList.add('open');modal.setAttribute('aria-hidden','false')}
function bindEvents(){
 const welcome=document.querySelector('#visitorWelcome'); if(state.showWelcome&&!state.user)welcome?.classList.add('open');
 const dismiss=()=>{state.showWelcome=false;welcome?.classList.remove('open');sessionStorage.setItem('bibyt-visitor-choice','guest')};
 const showAuth=openAuth;
 document.querySelectorAll('[data-close-auth]').forEach(b=>b.addEventListener('click',()=>{const m=document.querySelector('#authModal');m?.classList.remove('open');m?.setAttribute('aria-hidden','true')}));
 document.querySelector('#authSwitch')?.addEventListener('click',()=>showAuth(state.authMode==='login'?'signup':'login'));
 document.querySelector('#authForm')?.addEventListener('submit',async e=>{e.preventDefault();const email=document.querySelector('#authEmail').value.trim();const password=document.querySelector('#authPassword').value;const error=document.querySelector('#authError');const submit=document.querySelector('#authSubmit');error.textContent='';submit.disabled=true;submit.textContent='Please wait…';try{await readyAuth;if(state.authMode==='login')await loginWithEmail(email,password);else await registerWithEmail(email,password);const m=document.querySelector('#authModal');m?.classList.remove('open');m?.setAttribute('aria-hidden','true');dismiss();showToast('You are signed in securely.')}catch(err){error.textContent=authErrorMessage(err)}finally{submit.disabled=false;submit.textContent=state.authMode==='login'?'Log in':'Create account'}});
 document.querySelector('#welcomeGuest')?.addEventListener('click',dismiss);
 document.querySelector('#welcomeLogin')?.addEventListener('click',()=>{dismiss();showAuth('login')});
 document.querySelector('#welcomeSignup')?.addEventListener('click',()=>{dismiss();showAuth('signup')});
 document.querySelector('#supportLauncher')?.addEventListener('click',()=>{const panel=document.querySelector('#supportPanel');panel?.classList.toggle('open');state.supportOpen=!!panel?.classList.contains('open')});
 document.querySelector('#supportClose')?.addEventListener('click',()=>{document.querySelector('#supportPanel')?.classList.remove('open');state.supportOpen=false});
 document.querySelectorAll('[data-faq]').forEach(b=>b.addEventListener('click',()=>supportAnswer(b.dataset.faq)));

 app.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)))
 app.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{state.marketFilter=b.dataset.filter;refreshMarketView()}))
 app.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.chart)))
 app.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.action==='logout')performLogout();else if(b.dataset.action==='login'||b.dataset.action==='signup')showAuth(b.dataset.action);else if(b.dataset.action==='notifications'){state.notificationsOpen=!state.notificationsOpen;render()}}))\n  app.querySelectorAll('[data-mark-notification]').forEach(b=>b.addEventListener('click',async()=>{try{await markNotificationRead(b.dataset.markNotification);await refreshAccountData()}catch(e){showToast(e.message||'Could not update notification.')}}))
 app.querySelectorAll('[data-close-chart]').forEach(b=>b.addEventListener('click',closeChart))
 app.querySelectorAll('[data-side]').forEach(b=>b.addEventListener('click',()=>{state.side=b.dataset.side;state.orderPreview=null;render()}))
 app.querySelectorAll('[data-order-type]').forEach(b=>b.addEventListener('click',()=>{state.orderType=b.dataset.orderType;state.orderPreview=null;render()}))
 app.querySelectorAll('[data-amount]').forEach(b=>b.addEventListener('click',()=>{state.amount=b.dataset.amount;state.orderPreview=null;render()}))
 app.querySelector('[data-order-preview]')?.addEventListener('click',()=>{const quote=getAsset(state.selectedAsset);const value=Number(state.amount);if(!state.user){openAuth('login');showToast('Sign in to access private trading.');return}if(!quote||!Number.isFinite(quote.price)||quote.price<=0){showToast('A current reference price is not available.');return}if(!Number.isFinite(value)||value<=0){showToast('Enter a valid amount greater than zero.');return}const limit=state.orderType==='limit'?Number(document.querySelector('#limitPrice')?.value):quote.price;if(!Number.isFinite(limit)||limit<=0){showToast('Enter a valid limit price.');return}state.orderPreview={side:state.side,base:state.selectedAsset,price:limit,amount:value,quantity:value/limit};render()})
 document.querySelector('#mobileMenuToggle')?.addEventListener('click',()=>{state.mobileMenu=!state.mobileMenu;render()})
 document.querySelector('#themeToggle')?.addEventListener('click',toggleTheme)
 document.querySelector('#tradeAsset')?.addEventListener('change',e=>{state.selectedAsset=e.target.value;state.orderPreview=null;render()})
 document.querySelector('#orderAmount')?.addEventListener('input',e=>{state.amount=e.target.value;state.orderPreview=null})
 document.querySelector('#marketSearch')?.addEventListener('input',e=>{state.search=e.target.value;const pos=e.target.selectionStart;const rows=document.querySelector('#marketRows');if(rows)rows.innerHTML=marketTable();bindChartRows(rows);const input=document.querySelector('#marketSearch');input?.focus();input?.setSelectionRange(pos,pos)})
}
function supportAnswer(q){const k=String(q).toLowerCase();let a='I can guide you on public markets, gold, getting started and account safety. The connected AI service is still being configured.';if(k.includes('market')||k.includes('crypto'))a='Open Markets to browse public cryptocurrency prices, 24-hour changes and charts. Prices may differ between providers.';else if(k.includes('gold')||k.includes('xau'))a='Gold is shown as XAU/USD when a verified market-data feed is available. Gold has different market hours and pricing sources from crypto.';else if(k.includes('security')||k.includes('password'))a='Never share your password, recovery phrase or private keys. Private account information belongs only in secure authenticated pages.';else if(k.includes('account')||k.includes('create'))a='Secure registration and login are being connected in the next development stage.';const c=document.querySelector('#supportChat');if(c){const p=document.createElement('p');p.className='bot-message';p.textContent=a;c.append(p);c.scrollTop=c.scrollHeight}}
function bindChartRows(root){root?.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.chart)))}
function refreshMarketView(){const rows=document.querySelector('#marketRows');if(rows)rows.innerHTML=marketTable();bindChartRows(rows);document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('selected',b.dataset.filter===state.marketFilter))}
function navigate(page){if(!navItems.some(n=>n.id===page))return;if(page==='admin'&&!state.isAdmin){showToast('Administrator access is required.');return}if((page==='wallet'||page==='profile')&&!state.user){openAuth('login');showToast('Please log in to access your private account.');return}state.page=page;state.mobileMenu=false;history.pushState({page},'',`#${page}`);render();window.scrollTo({top:0,behavior:'smooth'})}
async function performLogout(){try{await logoutUser();state.page='home';state.mobileMenu=false;history.replaceState({page:'home'},'',location.pathname);render();showToast('You have logged out. Private pages are locked.')}catch(e){showToast('Logout could not be completed. Please try again.')}}
function authErrorMessage(err){const code=err?.code||'';if(code.includes('user-not-found')||code.includes('invalid-credential')||code.includes('wrong-password'))return 'Email or password is incorrect.';if(code.includes('email-already-in-use'))return 'This email already has an account. Please log in.';if(code.includes('weak-password'))return 'Please use a stronger password (at least 6 characters).';if(code.includes('invalid-email'))return 'Please enter a valid email address.';if(code.includes('too-many-requests'))return 'Too many attempts. Please wait before trying again.';if(code.includes('network-request-failed'))return 'BIBYT could not reach Firebase Authentication. Check your internet connection, VPN, firewall or DNS, then try again.';if(code.includes('operation-not-allowed'))return 'Email and password sign-in is disabled in Firebase. Enable Authentication → Sign-in method → Email/Password.';if(code.includes('unauthorized-domain'))return 'This website domain is not authorized in Firebase Authentication. Add bibyt-exchange.web.app under Authentication → Settings → Authorized domains.';if(code.includes('api-key-not-valid')||code.includes('invalid-api-key'))return 'Firebase rejected the web API key. Check the BIBYT Web App configuration in Firebase Project settings.';if(code.includes('app-not-authorized'))return 'This BIBYT web app is not authorized for Firebase Authentication. Check its Firebase app configuration and authorized domains.';if(code.includes('timeout'))return 'Firebase Authentication timed out. Check your connection and retry.';return `Authentication failed (${code||'unknown error'}). ${err?.message||'Check Firebase Authentication settings and try again.'}`}
function toggleTheme(){const light=document.documentElement.dataset.theme!=='light';document.documentElement.dataset.theme=light?'light':'dark';localStorage.setItem('bibyt-theme',light?'light':'dark')}
function showToast(message){const t=document.querySelector('#toast');if(!t)return;t.textContent=message;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),3600)}
function chartUrl(base){const symbol=base==='XAU'?'OANDA:XAUUSD':`BINANCE:${base}USDT`;return `https://www.tradingview.com/widgetembed/?symbol=${encodeURIComponent(symbol)}&interval=60&hidesidetoolbar=0&symboledit=1&saveimage=0&theme=dark&style=1&timezone=Etc%2FUTC&withdateranges=1&hideideas=1`}
function openChart(base){const modal=document.querySelector('#chartModal'),mount=document.querySelector('#chartMount');if(!modal||!mount)return;const a=getAsset(base);document.querySelector('#chartTitle').textContent=`${a?.name||base} · ${base}/USDT`;mount.innerHTML=`<iframe title="${escapeHtml(base)} market chart" src="${chartUrl(base)}" loading="lazy" allowtransparency="true"></iframe>`;modal.classList.add('open');modal.setAttribute('aria-hidden','false');document.body.classList.add('modal-open')}
function closeChart(){const modal=document.querySelector('#chartModal');if(!modal)return;modal.classList.remove('open');modal.setAttribute('aria-hidden','true');document.querySelector('#chartMount').innerHTML='';document.body.classList.remove('modal-open')}
function renderHotCoins(){
 const e=document.querySelector('#hotCoinsTrack');if(!e)return;
 const list=['BTC','ETH','SOL','BNB','XRP','DOGE','XAU'].map(getAsset).filter(Boolean);
 e.innerHTML=list.map(a=>'<button class="hot-coin" data-hot="'+a.base+'"><b>'+a.base+'</b> '+(a.price?'$'+money(a.price,a.price<1?5:2):'—')+' <em class="'+((a.change||0)>=0?'up':'down')+'">'+signed(a.change)+'</em></button>').join('')||'Market feed is loading';
 e.querySelectorAll('[data-hot]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.hot)));
}
function loadTradeChart(){
 const mount=document.querySelector('#tradeChartFrame');
 if(mount)mount.innerHTML='<iframe title="Trading chart" src="'+chartUrl(state.selectedAsset)+'" loading="lazy" allowtransparency="true"></iframe>';
}
async function loadMarkets(){
 try{
  const response=await fetch('https://data-api.binance.vision/api/v3/ticker/24hr',{cache:'no-store'});
  if(!response.ok)throw new Error('Market provider unavailable');
  const tickers=await response.json(),bySymbol=new Map(tickers.map(t=>[t.symbol,t]));
  const crypto=featured.map(a=>{const t=bySymbol.get(a.symbol);return t?{...a,price:Number(t.lastPrice),change:Number(t.priceChangePercent),volume:Number(t.quoteVolume)}:null}).filter(Boolean);
  let gold=[];
  try{
   const r=await fetch('https://xaus.com/api/v1/spot?compact=1',{cache:'no-store'});
   if(r.ok){const p=await r.json(),price=Number(p.price??p.gold??p.data?.price);if(Number.isFinite(price)&&price>0)gold=[{base:'XAU',name:'Gold',category:'Gold',icon:'Au',tone:'gold',price,change:Number(p.changePercent??p.change_percent),volume:null}]}
  }catch{/* Gold provider is optional. */}
  state.markets=[...crypto,...gold];state.marketStatus=state.markets.length?'ready':'error';state.lastUpdated=new Date();
 }catch(error){state.marketStatus='error';console.warn('BIBYT market refresh failed:',error)}
 render();
}
window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();return}if(p==='wallet'&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Please log in to access private pages.');return}if(navItems.some(n=>n.id===p)){state.page=p;render()}});
window.addEventListener('popstate',()=>{const p=location.hash.slice(1)||'home';if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();return}if(p==='wallet'&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Private pages are locked after logout.');return}if(navItems.some(n=>n.id===p)){state.page=p;render()}else{state.page='home';render()}});
window.addEventListener('keydown',e=>{if(e.key==='Escape')closeChart();if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)&&state.page==='markets'){e.preventDefault();document.querySelector('#marketSearch')?.focus()}});
const savedTheme=localStorage.getItem('bibyt-theme');if(savedTheme==='light')document.documentElement.dataset.theme='light';
state.page=navItems.some(n=>n.id===location.hash.slice(1))?location.hash.slice(1):'home';
render();
readyAuth.then(()=>watchAuth(user=>{const wasSignedIn=!!state.user;state.user=user;state.authReady=true;if(!user&&(state.page==='wallet'||state.page==='profile')){state.page='home';history.replaceState({page:'home'},'',location.pathname)}render();if(user){ensureMyProfile(user.displayName||'').catch(error=>console.warn('BIBYT profile setup failed:',error));refreshAccountData()}else{refreshAccountData();if(wasSignedIn)showToast('You have logged out. Private pages are locked.')}})).catch(()=>{state.authReady=true;showToast('Account service is temporarily unavailable.')});
loadMarkets();window.setInterval(loadMarkets,60000);
