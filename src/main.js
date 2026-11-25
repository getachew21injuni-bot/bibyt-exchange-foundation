import './style.css'
import { renderWalletView, bindWalletEvents } from './wallet-ui.js'
import { renderAdminView, bindAdminEvents } from './admin-ui.js'
import { auth, readyAuth, watchAuth, loginWithEmail, registerWithEmail, logoutUser } from './auth.js'

const app = document.querySelector('#app')
const safeStorageGet = (storage, key) => { try { return window[storage].getItem(key) } catch { return null } }
const safeStorageSet = (storage, key, value) => { try { window[storage].setItem(key, value) } catch (error) { console.warn(`BIBYT ${storage} is unavailable:`, error) } }
const state = {
  page: 'home', homeAction: '', browserSearch: '', browserFilter: 'All assets', showWelcome: !safeStorageGet('sessionStorage', 'bibyt-visitor-choice'), supportOpen: false, marketFilter: 'All assets', search: '', markets: [],
  marketStatus: 'loading', lastUpdated: null, mobileMenu: false,
  user: null, isAdmin: false, adminTab: 'overview', authReady: false, authMode: 'login',
  selectedAsset: 'BTC', side: 'buy', orderType: 'market', amount: '100',
  quoteCurrency: 'USDT', watchlist: ['BTC', 'ETH', 'SOL'], investmentAmount: '100'
}
const featured = [
  { symbol: 'BTCUSDT', base: 'BTC', name: 'Bitcoin', category: 'Crypto', icon: '₿', tone: 'orange' },
  { symbol: 'ETHUSDT', base: 'ETH', name: 'Ethereum', category: 'Crypto', icon: '◆', tone: 'purple' },
  { symbol: 'BNBUSDT', base: 'BNB', name: 'BNB', category: 'Crypto', icon: '⬡', tone: 'gold' },
  { symbol: 'SOLUSDT', base: 'SOL', name: 'Solana', category: 'Crypto', icon: '◎', tone: 'teal' },
  { symbol: 'XRPUSDT', base: 'XRP', name: 'XRP', category: 'Crypto', icon: '✕', tone: 'blue' },
  { symbol: 'DOGEUSDT', base: 'DOGE', name: 'Dogecoin', category: 'Crypto', icon: 'Ð', tone: 'yellow' }
]
const assetNames = {
 BTC:'Bitcoin',ETH:'Ethereum',BNB:'BNB',SOL:'Solana',XRP:'XRP',DOGE:'Dogecoin',ADA:'Cardano',AVAX:'Avalanche',DOT:'Polkadot',TRX:'TRON',TON:'Toncoin',LINK:'Chainlink',LTC:'Litecoin',BCH:'Bitcoin Cash',ETC:'Ethereum Classic',XLM:'Stellar',ATOM:'Cosmos',NEAR:'NEAR Protocol',APT:'Aptos',SUI:'Sui',ARB:'Arbitrum',OP:'Optimism',INJ:'Injective',SEI:'Sei',TIA:'Celestia',FIL:'Filecoin',ICP:'Internet Computer',HBAR:'Hedera',VET:'VeChain',ALGO:'Algorand',FTM:'Fantom',UNI:'Uniswap',AAVE:'Aave',MKR:'Maker',CRV:'Curve DAO',COMP:'Compound',SNX:'Synthetix',SUSHI:'Sushi',YFI:'yearn.finance',PEPE:'Pepe',SHIB:'Shiba Inu',FLOKI:'FLOKI',BONK:'Bonk',WIF:'dogwifhat',BOME:'BOOK OF MEME',PAXG:'PAX Gold',XAUT:'Tether Gold',USDT:'Tether',USDC:'USD Coin',DAI:'Dai',FDUSD:'First Digital USD',TUSD:'TrueUSD',USDE:'Ethena USDe',PYUSD:'PayPal USD',EUR:'Euro',JUP:'Jupiter',RAY:'Raydium',PENDLE:'Pendle',ONDO:'Ondo',ENA:'Ethena',WLD:'Worldcoin',STRK:'Starknet',ZK:'zkSync',EGLD:'MultiversX',GRT:'The Graph',THETA:'Theta Network',RUNE:'THORChain',KAVA:'Kava',FLOW:'Flow',MANA:'Decentraland',SAND:'The Sandbox',AXS:'Axie Infinity',GALA:'Gala',CHZ:'Chiliz',ENS:'Ethereum Name Service',LDO:'Lido DAO',STX:'Stacks',KAS:'Kaspa',TAO:'Bittensor',RENDER:'Render',FET:'Artificial Superintelligence Alliance',AR:'Arweave',JASMY:'JasmyCoin',IOTA:'IOTA',NEO:'NEO',QTUM:'Qtum',ZEC:'Zcash',DASH:'Dash',XMR:'Monero',BAT:'Basic Attention Token',ZRX:'0x','1INCH':'1inch',CAKE:'PancakeSwap',OSMO:'Osmosis',MINA:'Mina',ROSE:'Oasis',CELO:'Celo',ANKR:'Ankr',HOT:'Holo',ENJ:'Enjin Coin',MASK:'Mask Network',API3:'API3',BLUR:'Blur',IMX:'Immutable',MANTA:'Manta Network',NOT:'Notcoin',HMSTR:'Hamster Kombat',CATI:'Catizen'
}
const coinTones = ['orange','purple','gold','teal','blue','yellow']
const coinGlyphs = {BTC:'₿',ETH:'◆',BNB:'⬡',SOL:'◎',XRP:'✕',DOGE:'Ð',PAXG:'Au',XAUT:'Au'}
const makeMarketAsset = (base,ticker) => {
 const toneIndex=[...base].reduce((n,c)=>n+c.charCodeAt(0),0)%coinTones.length
 const isGold=base==='PAXG'||base==='XAUT'
 return {symbol:base+'USDT',base,name:assetNames[base]||base,category:isGold?'Gold':'Crypto',icon:coinGlyphs[base]||base.slice(0,1),tone:isGold?'gold':(featured.find(a=>a.base===base)?.tone||coinTones[toneIndex]),quote:'USDT',price:Number(ticker.lastPrice),change:Number(ticker.priceChangePercent),volume:Number(ticker.quoteVolume)}
}
const priceDigits = value => value<0.0001?8:value<1?5:2

const navItems = [{id:'home',label:'Home'},{id:'markets',label:'Markets'},{id:'trade',label:'Trade'},{id:'explore',label:'Browser'},{id:'wallet',label:'Wallet'},{id:'profile',label:'Profile'}]
const ADMIN_API_URL = 'https://bibyt-admin-api.getachew21-inj-uni.workers.dev';
const money = (v,d=2) => Number.isFinite(v) ? new Intl.NumberFormat('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}).format(v) : '—'
const signed = v => Number.isFinite(v) ? `${v>=0?'+':''}${v.toFixed(2)}%` : '—'
const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const iconMarkup = item => `<span class="coin-icon ${item.tone}">${item.icon}</span>`
const getAsset = base => state.markets.find(m=>m.base===base) || featured.find(m=>m.base===base)
const statusText = () => state.marketStatus==='loading'?'Connecting to market data':state.marketStatus==='error'?'Market data temporarily unavailable':state.lastUpdated?`Updated ${state.lastUpdated.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`:'Market data connected'
const investmentTiers = [
 { min: 100, max: 4999.99, label: '100–4,999.99 USDT', rate: 12, seconds: 30 },
 { min: 5000, max: 9999.99, label: '5,000–9,999.99 USDT', rate: 15, seconds: 60 },
 { min: 10000, max: 24999.99, label: '10,000–24,999.99 USDT', rate: 18, seconds: 90 },
 { min: 25000, max: 49999.99, label: '25,000–49,999.99 USDT', rate: 21, seconds: 120 },
 { min: 50000, max: 99999.99, label: '50,000–99,999.99 USDT', rate: 24, seconds: 180 },
 { min: 100000, max: Infinity, label: '100,000+ USDT', rate: 27, seconds: 360 }
]
const getInvestmentTier = amount => investmentTiers.find(t => amount >= t.min && amount <= t.max) || null
function updateInvestmentPlan(){
 const amount = Number(document.querySelector('#investmentAmount')?.value)
 const tier = getInvestmentTier(amount)
 const level = document.querySelector('#investmentLevel')
 const rate = document.querySelector('#investmentRate')
 const expiry = document.querySelector('#investmentExpiry')
 const estimate = document.querySelector('#investmentEstimate')
 const total = document.querySelector('#investmentTotal')
 if(!tier){
  if(level)level.textContent=amount>0?'Insufficient balance':'Enter an amount'
  if(rate)rate.textContent='—'
  if(expiry)expiry.textContent='—'
  if(estimate)estimate.textContent='—'
  if(total)total.textContent='—'
  return
 }
 const projected=amount*tier.rate/100
 if(level)level.textContent=tier.label
 if(rate)rate.textContent=tier.rate+'% estimated'
 if(expiry)expiry.textContent=tier.seconds+' seconds'
 if(estimate)estimate.textContent=money(projected)+' USDT'
 if(total)total.textContent=money(amount+projected)+' USDT'
}
function marketRows(){
 const q=state.search.trim().toLowerCase()
 return state.markets.filter(m=>(state.marketFilter==='All assets'||m.category===state.marketFilter)&&(!q||`${m.name} ${m.base} ${m.category}`.toLowerCase().includes(q)))
}
function marketTable(limit=Infinity){
 const rows=marketRows().slice(0,limit)
 if(!rows.length)return '<div class="empty-state"><span class="empty-icon">⌕</span><strong>No matching markets</strong><p>Try another asset name or symbol.</p></div>'
 return rows.map((m,i)=>`<button class="market-row" data-chart="${m.base}"><span class="market-rank">${i+1}</span><span class="asset-cell">${iconMarkup(m)}<span><strong>${m.name}</strong><small>${m.base} · ${m.category}</small></span></span><strong class="price-cell">${m.price==null?'—':(m.quote||'USD')+' '+money(m.price,priceDigits(m.price))}</strong><span class="change-pill ${(m.change||0)>=0?'positive':'negative'}">${signed(m.change)}</span><span class="volume-cell">${m.volume==null?'—':'$'+money(m.volume,0)}</span><span class="row-arrow">↗</span></button>`).join('')
}
function assetCard(m){
 return `<button class="asset-card" data-chart="${m.base}"><span class="asset-card-top">${iconMarkup(m)}<span class="asset-card-name"><strong>${m.base}</strong><small>${m.name}</small></span><span class="card-arrow">↗</span></span><strong class="asset-card-price">${m.price==null?'—':'$'+money(m.price,m.price<1?5:2)}</strong><span class="asset-card-bottom"><span class="change-pill ${(m.change||0)>=0?'positive':'negative'}">${signed(m.change)}</span><span class="mini-label">24h change</span></span></button>`
}


const browserCategory = base => {
 const groups = {
  Stablecoins:['USDT','USDC','DAI','FDUSD','TUSD','USDE','PYUSD','EUR'],
  'Gold-backed':['PAXG','XAUT'],
  DeFi:['UNI','AAVE','MKR','CRV','COMP','SNX','SUSHI','YFI','LDO','PENDLE','JUP','RAY','ONDO','ENA','CAKE','1INCH','ZRX','BLUR'],
  'Layer 1':['BTC','ETH','BNB','SOL','ADA','AVAX','DOT','TRX','TON','LTC','BCH','ETC','XLM','ATOM','NEAR','APT','SUI','INJ','SEI','TIA','FIL','ICP','HBAR','VET','ALGO','KAS','TAO','AR','IOTA','NEO','QTUM','ZEC','DASH','XMR','OSMO','MINA','ROSE','CELO','EGLD','KAVA','FLOW'],
  'Layer 2':['ARB','OP','STRK','ZK','MANTA','IMX','STX'],
  Meme:['DOGE','SHIB','PEPE','FLOKI','BONK','WIF','BOME','NOT','HMSTR','CATI'],
  'Gaming & Metaverse':['MANA','SAND','AXS','GALA','CHZ','ENJ']
 };
 for (const [label, symbols] of Object.entries(groups)) if (symbols.includes(base)) return label;
 return 'Other crypto';
};
function browserRows(){
 const q=state.browserSearch.trim().toLowerCase();
 return state.markets.filter(m=>{
  const category=browserCategory(m.base);
  const categoryMatch=state.browserFilter==='All assets'||(state.browserFilter==='Crypto'&&m.category==='Crypto')||(state.browserFilter==='Gold'&&m.category==='Gold')||category===state.browserFilter;
  return categoryMatch&&(!q||`${m.name} ${m.base} ${category}`.toLowerCase().includes(q));
 }).sort((a,b)=>a.base.localeCompare(b.base));
}
function browserCoinList(){
 const rows=browserRows();
 if(!rows.length)return '<div class="empty-state"><span class="empty-icon">⌕</span><strong>No matching coins</strong><p>Try another name, symbol or category.</p></div>';
 return rows.map(m=>`<div class="browser-coin-row"><button type="button" class="browser-coin-identity browser-coin-open" data-chart="${m.base}">${iconMarkup(m)}<span><strong>${m.name}</strong><small>${m.base} · ${browserCategory(m.base)}</small></span></button><strong class="browser-coin-price">${m.price==null?'—':(m.quote||'USDT')+' '+money(m.price,priceDigits(m.price))}</strong><span class="change-pill ${(m.change||0)>=0?'positive':'negative'}">${signed(m.change)}</span><button type="button" class="browser-watchlist-toggle ${state.watchlist.includes(m.base)?'selected':''}" data-watchlist="${m.base}" aria-label="${state.watchlist.includes(m.base)?'Remove':'Add'} ${m.base} ${state.watchlist.includes(m.base)?'from':'to'} watchlist">${state.watchlist.includes(m.base)?'★':'☆'}</button></div>`).join('');
}
function renderHomeAction(action){
 const field=(label,id,control)=>'<label class="wallet-field-label" for="'+id+'">'+label+'</label>'+control;
 const select=(id,items)=>'<select class="wallet-field" id="'+id+'">'+items.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join('')+'</select>';
 const amount=id=>'<input class="wallet-field" id="'+id+'" type="number" min="0" step="any" placeholder="0.00">';
 const input=(id,placeholder)=>'<input class="wallet-field" id="'+id+'" placeholder="'+placeholder+'">';
 const network=[['TRON','TRON (TRC20)'],['ETHEREUM','Ethereum (ERC20)'],['BSC','BNB Smart Chain (BEP20)'],['POLYGON','Polygon'],['ARBITRUM','Arbitrum']];
 const coins=[['USDT','USDT · Tether'],['BTC','BTC · Bitcoin'],['ETH','ETH · Ethereum'],['BNB','BNB'],['SOL','SOL · Solana'],['XRP','XRP'],['USDC','USDC']];
 const configs={
 deposit:['Deposit','Choose the asset and receiving network. Enter an expected amount if you want to record how much you plan to deposit.',field('Asset','homeDepositAsset',select('homeDepositAsset',coins))+field('Network','homeDepositNetwork',select('homeDepositNetwork',network))+field('Expected amount','homeDepositAmount',amount('homeDepositAmount'))+'<div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong>Not connected</strong><small>A verified deposit address will appear here when the wallet backend is connected. Do not send funds to an unverified address.</small></div>'],
 withdraw:['Withdraw','Choose the asset and network, enter your destination address and withdrawal amount.',field('Asset','homeWithdrawAsset',select('homeWithdrawAsset',coins))+field('Network','homeWithdrawNetwork',select('homeWithdrawNetwork',network))+field('Destination address','homeWithdrawAddress',input('homeWithdrawAddress','Paste your wallet address'))+field('Amount','homeWithdrawAmount',amount('homeWithdrawAmount'))],
 'buy-crypto':['Buy Crypto','Choose the cryptocurrency you want to buy and enter the amount. Live payment and order execution are not connected yet.',field('Buy asset','homeBuyCryptoAsset',select('homeBuyCryptoAsset',coins.filter(x=>!['USDT','USDC'].includes(x[0]))))+field('Pay with','homeBuyCryptoPay',select('homeBuyCryptoPay',[['USDT','USDT'],['USDC','USDC']]))+field('Purchase amount','homeBuyCryptoAmount',amount('homeBuyCryptoAmount'))],
 'buy-gold':['Buy Gold','Choose a gold-backed asset or a spot gold reference and enter your purchase amount.',field('Gold asset','homeBuyGoldAsset',select('homeBuyGoldAsset',[['PAXG','PAXG · PAX Gold'],['XAUT','XAUT · Tether Gold'],['XAUUSD','XAU/USD · Spot gold reference']]))+field('Pay with','homeBuyGoldPay',select('homeBuyGoldPay',[['USDT','USDT'],['USDC','USDC']]))+field('Purchase amount','homeBuyGoldAmount',amount('homeBuyGoldAmount'))],
 convert:['Convert','Select the asset you want to convert from and to, then enter the amount.',field('From asset','homeConvertFrom',select('homeConvertFrom',coins))+field('To asset','homeConvertTo',select('homeConvertTo',coins.filter(x=>x[0]!=='USDT')))+field('Amount','homeConvertAmount',amount('homeConvertAmount'))],
 history:['Transaction history','Your account activity will appear here when transaction records are connected to the secure wallet service.','<div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div><div class="wallet-history-empty">No transaction records to display.</div>']
 };
 const cfg=configs[action];if(!cfg)return '';
 const isHistory=action==='history';
 return '<section class="home-action-workspace wallet-panel" id="homeActionWorkspace"><div class="wallet-panel-heading"><div><span class="eyebrow">HOME · QUICK ACTION</span><h2>'+cfg[0]+'</h2></div><button class="button button-quiet" data-home-action-close>Back to quick actions</button></div><p class="wallet-helper">'+cfg[1]+'</p><div class="home-action-fields">'+cfg[2]+'</div>'+(isHistory?'':'<button class="button button-primary wallet-submit" type="button" data-service-preview="'+action+'">Continue</button><p class="wallet-security-note">This form is ready for details, but live deposits, withdrawals, purchases and conversions are not enabled until secure backend processing is connected. No funds will be moved.</p>')+'</section>';
}
function render(){
 const cards=featured.map(f=>state.markets.find(m=>m.base===f.base)).filter(Boolean)
 const current=getAsset(state.selectedAsset)
 const price=current?.price
 const amount=Number(state.amount)
 const estimate=Number.isFinite(price)&&price>0&&Number.isFinite(amount)&&amount>0?amount/price:null
 const investmentAmount=Number(state.investmentAmount)
 const investmentTier=getInvestmentTier(investmentAmount)
 const investmentEstimate=investmentTier?investmentAmount*investmentTier.rate/100:null
 app.innerHTML=`
 <div class="app-shell">
  <header class="topbar">
   <a class="brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a>
   <button class="mobile-menu-toggle" id="mobileMenuToggle" aria-label="Toggle navigation">☰</button>
   <nav class="main-nav ${state.mobileMenu?'open':''}" aria-label="Main navigation">${navItems.filter(n=>(!['wallet','profile'].includes(n.id)||state.user)&&(n.id!=='admin'||state.isAdmin)).map(n=>`<button class="nav-link ${state.page===n.id?'active':''}" data-page="${n.id}">${n.label}</button>`).join('')}</nav>
   <div class="top-actions"><button class="icon-button" id="themeToggle" aria-label="Toggle theme">◐</button>${state.user?`<span class="signed-in-label">${escapeHtml(state.user?.email||'Account')}</span><button class="button button-quiet" data-action="logout">Log out</button>`:`<button class="button button-quiet" data-action="login">Log in</button><button class="button button-primary" data-action="signup">Create account <span>↗</span></button>`}</div>
  </header>
  <div class="hot-coins-strip"><span class="hot-coins-label">● HOT MARKETS</span><div class="hot-coins-track" id="hotCoinsTrack">Loading market movers…</div></div>
  <main>
   <section class="page-section ${state.page==='home'?'visible':''}" id="page-home">
    <div class="hero-section"><div class="hero-copy"><div class="eyebrow"><span class="live-dot"></span> DIGITAL ASSET MARKETS</div><h1>Trade with a<br><span>clearer perspective.</span></h1><p class="hero-description">Discover cryptocurrency and gold markets, follow price movements and explore a modern trading workspace built around clarity.</p><div class="hero-actions"><button class="button button-primary button-large" data-page="markets">Explore markets <span>→</span></button><button class="button button-outline button-large" data-page="trade">Open trading view</button></div><div class="hero-note"><span class="shield-icon">◇</span> Market information for informed decisions. Digital assets involve risk.</div></div><div class="hero-visual"><div class="visual-orbit orbit-one"></div><div class="visual-orbit orbit-two"></div><div class="visual-glow"></div><div class="visual-core"><span>B</span></div><div class="float-tag tag-top"><span class="live-dot"></span> Market overview</div><div class="float-tag tag-bottom"><span class="tag-spark">↗</span> Explore assets</div><div class="float-tag tag-invest tag-left">Build your portfolio</div><div class="float-tag tag-invest tag-right">Discover gold opportunities</div><div class="visual-grid"></div></div></div>
    <section class="home-quick-section"><div class="home-quick-heading"><div><div class="eyebrow">YOUR BIBYT TOOLKIT</div><h2>Everything you need, in one place</h2><p>Explore markets and access your account tools with a clear, simple workflow.</p></div><button class="text-link" data-page="markets">Explore all markets →</button></div><div class="home-quick-grid">
<button class="home-quick-card" data-home-action="deposit"><span class="home-quick-icon">↓</span><strong>Deposit</strong><small>Choose coin, network and amount</small><b>Open deposit ↗</b></button>
<button class="home-quick-card" data-home-action="withdraw"><span class="home-quick-icon">↑</span><strong>Withdraw</strong><small>Choose coin, network and destination</small><b>Open withdrawal ↗</b></button>
<button class="home-quick-card" data-home-action="buy-crypto"><span class="home-quick-icon">₿</span><strong>Buy Crypto</strong><small>Choose crypto and purchase amount</small><b>Buy crypto ↗</b></button>
<button class="home-quick-card" data-home-action="buy-gold"><span class="home-quick-icon">Au</span><strong>Buy Gold</strong><small>Choose gold asset and amount</small><b>Buy gold ↗</b></button>
<button class="home-quick-card" data-home-action="convert"><span class="home-quick-icon">⇄</span><strong>Convert</strong><small>Convert between supported assets</small><b>Open convert ↗</b></button>
<button class="home-quick-card" data-home-action="history"><span class="home-quick-icon">▤</span><strong>History</strong><small>Review account activity</small><b>View history ↗</b></button>
<button class="home-quick-card" data-page="markets"><span class="home-quick-icon">⌁</span><strong>Markets</strong><small>Crypto and gold prices</small><b>Open markets ↗</b></button>
<button class="home-quick-card" data-page="wallet"><span class="home-quick-icon">◈</span><strong>Wallet</strong><small>Balances and wallet services</small><b>Open wallet ↗</b></button>
</div>${state.homeAction?renderHomeAction(state.homeAction):''}</section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">MARKET SNAPSHOT</div><h2>Markets at a glance</h2><p>Public market prices, refreshed automatically.</p></div><button class="text-link" data-page="markets">View all markets →</button></div><div class="asset-card-grid">${cards.length?cards.slice(0,4).map(assetCard).join(''):'<div class="loading-card">Connecting to public market data…</div>'}</div><div class="data-footnote"><span class="live-dot"></span><span>${statusText()}</span><span class="footnote-spacer"></span><span>Public market data · Not investment advice</span></div></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">THE BIBYT EXPERIENCE</div><h2>Markets, tools and insight</h2><p>Explore the platform before creating an account.</p></div></div><div class="feature-grid"><article class="feature-card"><span class="feature-icon blue">⌁</span><h3>Market discovery</h3><p>Compare crypto assets and gold with clear pricing and market movement.</p><button class="text-link" data-page="markets">Explore markets →</button></article><article class="feature-card"><span class="feature-icon violet">◷</span><h3>Trading workspace</h3><p>Review charts, order previews, market depth concepts and risk information.</p><button class="text-link" data-page="trade">Explore trading →</button></article></div></section>
   </section>
   <section class="page-section ${state.page==='markets'?'visible':''}" id="page-markets"><div class="page-heading"><div><div class="eyebrow">DISCOVER DIGITAL ASSETS</div><h1>Markets</h1><p>Follow cryptocurrency markets and gold in one place.</p></div><div class="market-live-status"><span class="live-dot"></span><span>${statusText()}</span></div></div><div class="market-toolbar"><div class="filter-tabs">${['All assets','Crypto','Gold'].map(f=>`<button class="filter-tab ${state.marketFilter===f?'selected':''}" data-filter="${f}">${f}</button>`).join('')}</div><label class="search-box"><span>⌕</span><input id="marketSearch" value="${escapeHtml(state.search)}" placeholder="Search assets" aria-label="Search assets"><kbd>/</kbd></label></div><div class="market-table-wrap"><div class="market-table-head"><span>#</span><span>Asset</span><span>Last price</span><span>24h change</span><span>24h volume</span><span></span></div><div id="marketRows">${marketTable()}</div></div><section class="gold-quote-panel"><div class="gold-quote-heading"><div><div class="eyebrow">PRECIOUS METALS</div><h2>Gold market · XAU</h2><p>Indicative spot price per troy ounce and gram.</p></div><span class="gold-live-tag">SPOT REFERENCE</span></div><div class="gold-pair-grid">${['USD','EUR','GBP'].map(q=>{const a=state.markets.find(m=>m.base==='XAU'+q);const v=a?.price;return '<button class="gold-pair-card" data-chart="XAU'+q+'"><span class="gold-pair-label">XAU / '+q+'</span><strong>'+(v?' '+q+' '+money(v,2):'—')+'</strong><small>Per troy ounce</small><b>'+(v?q+' '+money(v/31.1034768,2):'—')+' / gram</b><em>Open gold chart ↗</em></button>'}).join('')}</div><p class="table-disclaimer">Gold values are indicative. Currency conversions use a separate reference FX feed; rates and market availability may be delayed.</p></section><p class="table-disclaimer">Indicative public market data may be delayed or unavailable. Verify prices independently before making financial decisions.</p></section>
   <section class="page-section ${state.page==='trade'?'visible':''}" id="page-trade">
    <div class="page-heading"><div><div class="eyebrow">ADVANCED TRADING WORKSPACE</div><h1>Trade</h1><p>Review market prices, configure a trade idea and understand the risk before any future live execution.</p></div><span class="preview-tag">PREVIEW ONLY</span></div>
    <div class="trade-layout">
     <div class="trade-main">
      <div class="trade-marketbar"><label for="tradeAsset">Market</label><select id="tradeAsset">${state.markets.map(m=>'<option value="'+m.base+'" '+(state.selectedAsset===m.base?'selected':'')+'>'+m.base+(m.quote?'/'+m.quote:'/USDT')+'</option>').join('')}</select><strong>${price?(current?.quote||'USD')+' '+money(price,price<1?5:2):'Price loading'}</strong></div>
      <div class="trade-chart-frame" id="tradeChartFrame"><div class="chart-loading">Loading market chart…</div></div>
      <div class="trade-market-info"><div><strong>Market information</strong><span>Public reference data</span></div><p>Market prices, spreads and liquidity vary by venue. Gold currency pairs use indicative spot and FX reference rates.</p></div>
     </div>
     <aside class="order-panel">
      <div class="order-panel-head"><strong>Buy / Sell</strong><span class="preview-tag">PREVIEW ONLY</span></div>
      <div class="side-switch"><button type="button" data-side="buy" class="${state.side==='buy'?'active-buy':''}">Buy</button><button type="button" data-side="sell" class="${state.side==='sell'?'active-sell':''}">Sell</button></div>
      <div class="order-type-switch"><button type="button" data-order-type="market" class="${state.orderType==='market'?'chosen':''}">Market</button><button type="button" data-order-type="limit" class="${state.orderType==='limit'?'chosen':''}">Limit</button></div>
      <label class="field-label" for="orderAmount">Order amount</label><div class="amount-input-wrap"><input class="trade-input" id="orderAmount" type="number" min="0" step="0.01" value="${escapeHtml(state.amount)}" placeholder="0.00"><span>${current?.quote||'USDT'}</span></div>
      <div class="quick-amounts"><button type="button" data-amount="25">25</button><button type="button" data-amount="50">50</button><button type="button" data-amount="100">100</button><button type="button" data-amount="250">250</button></div>
      <div class="order-summary"><div><span>Asset</span><strong>${current?.base||'BTC'}</strong></div><div><span>Indicative price</span><strong>${price?(current?.quote||'USD')+' '+money(price,price<1?5:2):'—'}</strong></div><div><span>Estimated quantity</span><strong id="orderEstimate">${estimate?money(estimate,8)+' '+(current?.base||'BTC'):'—'}</strong></div><div><span>Order type</span><strong>${state.orderType.toUpperCase()}</strong></div></div>
      <button type="button" class="button button-primary order-preview-button" data-order-preview>${state.side==='buy'?'Preview buy':'Preview sell'}</button>
      <p class="order-footnote">Preview only. This does not submit an order or move funds.</p>
     </aside>
    </div>
    <section class="trade-plan-section">
     <div class="section-heading"><div><div class="eyebrow">PLAN BEFORE YOU TRADE</div><h2>Trading plan builder</h2><p>Set a timeframe and risk limits for a trade idea. These are planning inputs, not investment advice or guaranteed outcomes.</p></div></div>
     <div class="trade-plan-grid">
      <article class="trade-plan-card"><label class="field-label" for="planHorizon">Trading timeframe</label><select id="planHorizon" class="trade-input"><option value="Scalp · 5–15 minutes">Scalp · 5–15 minutes</option><option value="Intraday · 1–4 hours" selected>Intraday · 1–4 hours</option><option value="Swing · 1–5 days">Swing · 1–5 days</option><option value="Position · 1–4 weeks">Position · 1–4 weeks</option></select><label class="field-label" for="planRisk">Maximum planned risk</label><select id="planRisk" class="trade-input"><option value="0.5">0.5% of planned capital</option><option value="1" selected>1% of planned capital</option><option value="2">2% of planned capital</option></select></article>
      <article class="trade-plan-card"><label class="field-label" for="planStop">Stop-loss distance (%)</label><input class="trade-input" id="planStop" type="number" min="0.1" max="50" step="0.1" value="2"><label class="field-label" for="planTarget">Take-profit target distance (%)</label><input class="trade-input" id="planTarget" type="number" min="0.1" max="100" step="0.1" value="4"></article>
      <article class="trade-plan-card"><span class="eyebrow">RISK / REWARD ESTIMATE</span><strong id="planRiskReward" class="plan-ratio">2.00 : 1</strong><p id="planRiskNote">A 2% stop and 4% target imply a 2:1 planned reward-to-risk ratio before fees, slippage and gaps.</p><button type="button" class="button button-outline" data-plan-preview>Review trading plan</button></article>
     </div>
     <p class="table-disclaimer">Stop-loss orders cannot guarantee a specific exit price during gaps or volatile markets. A plan does not remove the risk of losing some or all of the amount committed.</p>
    </section>
    <section class="investment-plan-section">
     <div class="section-heading"><div><div class="eyebrow">BIBYT INVESTMENT TIERS</div><h2>Investment plan</h2><p>Enter an amount in USDT to see the matching tier, stated percentage and expiry duration.</p></div><span class="preview-tag">PLAN PREVIEW</span></div>
     <div class="investment-plan-layout">
      <article class="investment-calculator">
       <label class="field-label" for="investmentAmount">Investment amount (USDT)</label>
       <input class="trade-input" id="investmentAmount" type="number" min="0" step="0.01" value="${escapeHtml(state.investmentAmount)}" placeholder="Enter at least 100 USDT">
       <div class="investment-result-grid">
        <div><span>Matched tier</span><strong id="investmentLevel">${investmentTier?investmentTier.label:'Insufficient balance'}</strong></div>
        <div><span>Stated rate</span><strong id="investmentRate">${investmentTier?investmentTier.rate+'% estimated':'—'}</strong></div>
        <div><span>Expiry duration</span><strong id="investmentExpiry">${investmentTier?investmentTier.seconds+' seconds':'—'}</strong></div>
        <div><span>Illustrative amount at rate</span><strong id="investmentEstimate">${investmentEstimate===null?'—':money(investmentEstimate)+' USDT'}</strong></div>
        <div class="investment-result-total"><span>Illustrative total</span><strong id="investmentTotal">${investmentEstimate===null?'—':money(investmentAmount+investmentEstimate)+' USDT'}</strong></div>
       </div>
       <p class="investment-disclaimer">This displays the plan terms you supplied; it is not an active investment or a promised return. No funds are committed, no order is created and no payout is processed by this preview.</p>
      </article>
      <div class="investment-tier-list">${investmentTiers.map((tier,i)=>'<div class="investment-tier-row"><span class="investment-tier-number">'+(i+1)+'</span><span class="investment-tier-amount">'+tier.label+'</span><strong>'+tier.rate+'%</strong><small>'+tier.seconds+' sec</small></div>').join('')}</div>
     </div>
    </section>
    <section class="trade-controls-section"><div class="eyebrow">EXECUTION READINESS</div><h2>Before live trading</h2><div class="trade-controls-grid"><article><strong>Risk controls</strong><p>Live orders require server-side balance checks, position limits, market validation and auditable execution.</p></article><article><strong>Supported markets</strong><p>Crypto spot pairs and XAU/USD, XAU/EUR and XAU/GBP market references are available for exploration.</p></article><article><strong>Trade history</strong><p>Verified order status and settlement records must be stored securely before live trading is enabled.</p></article></div></section>
   </section>
   <section class="page-section ${state.page==='profile'&&state.user?'visible':''}" id="page-profile"><div class="page-heading"><div><div class="eyebrow">YOUR PRIVATE ACCOUNT</div><h1>Account overview</h1><p>Review your sign-in identity and account access.</p></div></div><div class="profile-dashboard"><div class="profile-identity"><div class="profile-avatar">${escapeHtml((state.user?.email||'B').slice(0,1).toUpperCase())}</div><div><span class="eyebrow">SIGNED IN ACCOUNT</span><h2>${escapeHtml(state.user?.displayName||'BIBYT Member')}</h2><p>${escapeHtml(state.user?.email||'')}</p></div><span class="profile-status">AUTHENTICATED</span></div><div class="profile-card-grid"><article class="profile-info-card"><span class="eyebrow">ACCOUNT ACCESS</span><strong>Email authentication</strong><p>Your account is signed in through Firebase Authentication.</p></article><article class="profile-info-card"><span class="eyebrow">WALLET STATUS</span><strong>Wallet preview</strong><p>Real deposits, withdrawals and blockchain transfers are not enabled yet.</p><button class="text-link" data-page="wallet">Open wallet →</button></article><article class="profile-info-card"><span class="eyebrow">IDENTITY VERIFICATION</span><strong>Verification not connected</strong><p>KYC review and identity-document workflows require a secure verification provider and admin review.</p></article><article class="profile-info-card"><span class="eyebrow">ACCOUNT SECURITY</span><strong>Password managed by Firebase</strong><p>Use the authentication provider's secure account recovery process if you need to reset your password.</p></article></div><div class="profile-actions"><button class="button button-outline" data-page="wallet">Open wallet</button><button class="button button-quiet" data-action="logout">Log out</button></div></div></section>
   <section class="page-section ${state.page==='wallet'&&state.user?'visible':''}" id="page-wallet"><div class="page-heading"><div><div class="eyebrow">PRIVATE ACCOUNT AREA</div><h1>Wallet</h1><p>Manage your assets and review wallet services from one secure workspace.</p></div></div>${renderWalletView()}</section>
   <section class="page-section ${state.page==='explore'?'visible':''}" id="page-explore">
    <div class="page-heading"><div><div class="eyebrow">BIBYT CRYPTO EXPLORER</div><h1>Browse assets</h1><p>Search the coin directory, compare market movement and save assets to your watchlist.</p></div><span class="market-live-status"><span class="live-dot"></span>${statusText()}</span></div>
    <div class="browser-discovery-panel"><div class="browser-search-row"><label class="search-box browser-search-box"><span>⌕</span><input id="browserSearch" value="${escapeHtml(state.browserSearch)}" placeholder="Search by coin name or symbol (e.g. Bitcoin, BTC)" aria-label="Search coins"><button type="button" id="clearBrowserSearch" class="browser-clear-search" ${state.browserSearch?'':'hidden'}>Clear</button></label><span class="browser-result-count">${browserRows().length} assets</span></div>
    <div class="browser-category-tabs">${['All assets','Crypto','Stablecoins','Gold','DeFi','Layer 1','Layer 2','Meme','Gaming & Metaverse','Other crypto'].map(f=>`<button class="filter-tab ${state.browserFilter===f?'selected':''}" data-browser-filter="${f}">${f}</button>`).join('')}</div>
    <div class="browser-coin-list-head"><span>COIN</span><span>PRICE</span><span>24H CHANGE</span><span>YOUR LIST</span></div><div id="browserCoinRows">${browserCoinList()}</div></div>
    <div class="browser-secondary-grid"><article class="workspace-panel"><div class="eyebrow">YOUR WATCHLIST</div><h2>Saved coins</h2><p>Keep an eye on the assets you follow. Use the Watchlist button beside any coin to add or remove it.</p><div class="workspace-points"><span>Quick access</span><span>Personal selection</span><span>Market tracking</span></div></article><article class="workspace-panel"><div class="eyebrow">BLOCKCHAIN TOOLS</div><h2>Network explorer</h2><p>Search a transaction ID, wallet address or block number on the relevant network explorer. Never enter a recovery phrase or private key.</p><div class="workspace-points"><span>Transaction lookup</span><span>Wallet address lookup</span><span>Block lookup</span></div><p class="browser-tool-note">Network-specific explorer links and verified on-chain results can be connected in a later step.</p></article></div>
   </section>
  </main>
  <section class="page-section ${state.page==='admin'&&state.isAdmin?'visible':''}" id="page-admin">${state.isAdmin?renderAdminView(state.user,state.adminTab):''}</section>
  <footer class="site-footer"><a class="brand footer-brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a><p>Explore cryptocurrency and gold markets, charts and portfolio tools.</p><span>© ${new Date().getFullYear()} BIBYT. Digital assets involve risk.</span></footer>
 </div>
 <div class="chart-modal" id="chartModal" aria-hidden="true"><div class="chart-backdrop" data-close-chart></div><div class="chart-dialog"><div class="chart-dialog-head"><div><span class="eyebrow">MARKET CHART</span><h2 id="chartTitle">Asset chart</h2></div><button class="icon-button" data-close-chart>✕</button></div><div id="chartMount" class="chart-mount"></div><p class="chart-note">Chart provided by TradingView. Market data may differ across providers.</p></div></div><div class="visitor-welcome" id="visitorWelcome"><div class="welcome-backdrop"></div><div class="welcome-card"><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow">WELCOME TO BIBYT</div><h2>Your market journey<br><span>starts here.</span></h2><p>Sign in or create an account for your personal BIBYT experience. Or continue as a visitor to explore public cryptocurrency and gold markets.</p><div class="welcome-actions"><button class="button button-primary" id="welcomeLogin">Log in</button><button class="button button-outline" id="welcomeSignup">Create account</button></div><button class="visitor-continue" id="welcomeGuest">Continue exploring markets ↗</button><div class="welcome-safe">Private account information stays protected.</div></div></div><button class="support-launcher" id="supportLauncher">✦ AI Support <span class="support-status-dot"></span></button><section class="support-panel" id="supportPanel"><div class="support-head"><strong>BIBYT Assistant</strong><button id="supportClose">×</button></div><div class="support-chat" id="supportChat"><p class="bot-message">Hello! Ask me about public markets, gold, getting started or account safety.</p><button data-faq="markets">Explore markets</button><button data-faq="gold">Gold prices</button><button data-faq="security">Account security</button></div><form class="support-compose" id="supportForm"><input id="supportInput" placeholder="Ask a question…"><button>↑</button></form><small class="support-disclaimer">AI provider connection is not active yet. Never share passwords or private keys.</small></section><div class="auth-modal" id="authModal" aria-hidden="true"><div class="auth-backdrop" data-close-auth></div><form class="auth-card" id="authForm"><button type="button" class="auth-close" data-close-auth aria-label="Close">×</button><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow" id="authEyebrow">SECURE ACCOUNT ACCESS</div><h2 id="authTitle">Welcome back</h2><p id="authDescription">Log in to access your private account area.</p><label class="auth-label" for="authEmail">Email address</label><input id="authEmail" class="auth-input" type="email" autocomplete="email" required placeholder="you@example.com"><label class="auth-label" for="authPassword">Password</label><input id="authPassword" class="auth-input" type="password" autocomplete="current-password" minlength="6" required placeholder="At least 6 characters"><p class="auth-error" id="authError" role="alert"></p><button class="button button-primary auth-submit" id="authSubmit" type="submit">Log in</button><button class="auth-switch" id="authSwitch" type="button">New to BIBYT? Create an account</button><p class="auth-privacy">Your account is protected by Firebase Authentication. Never share your password.</p></form></div><div class="toast" id="toast" role="status" aria-live="polite"></div>`
 bindEvents()
 if(state.page==='trade')loadTradeChart();renderHotCoins()
}
function openAuth(mode){state.authMode=mode;const modal=document.querySelector('#authModal');const title=document.querySelector('#authTitle');const desc=document.querySelector('#authDescription');const submit=document.querySelector('#authSubmit');const sw=document.querySelector('#authSwitch');if(!modal)return;title.textContent=mode==='login'?'Welcome back':'Create your BIBYT account';desc.textContent=mode==='login'?'Log in to access your private account area.':'Create an account to access your private BIBYT area.';submit.textContent=mode==='login'?'Log in':'Create account';sw.textContent=mode==='login'?'New to BIBYT? Create an account':'Already have an account? Log in';document.querySelector('#authError').textContent='';modal.classList.add('open');modal.setAttribute('aria-hidden','false')}
function bindEvents(){
 const welcome=document.querySelector('#visitorWelcome'); if(state.showWelcome&&!state.user)welcome?.classList.add('open');
 const dismiss=()=>{state.showWelcome=false;welcome?.classList.remove('open');safeStorageSet('sessionStorage','bibyt-visitor-choice','guest')};
 const showAuth=openAuth;
 document.querySelectorAll('[data-close-auth]').forEach(b=>b.addEventListener('click',()=>{const m=document.querySelector('#authModal');m?.classList.remove('open');m?.setAttribute('aria-hidden','true')}));
 document.querySelector('#authSwitch')?.addEventListener('click',()=>showAuth(state.authMode==='login'?'signup':'login'));
 document.querySelector('#authForm')?.addEventListener('submit',async e=>{e.preventDefault();const email=document.querySelector('#authEmail').value.trim();const password=document.querySelector('#authPassword').value;const error=document.querySelector('#authError');const submit=document.querySelector('#authSubmit');error.textContent='';submit.disabled=true;submit.textContent='Please wait…';try{await readyAuth;if(state.authMode==='login')await loginWithEmail(email,password);else await registerWithEmail(email,password);const m=document.querySelector('#authModal');m?.classList.remove('open');m?.setAttribute('aria-hidden','true');dismiss();showToast('You are signed in securely.')}catch(err){error.textContent=authErrorMessage(err)}finally{submit.disabled=false;submit.textContent=state.authMode==='login'?'Log in':'Create account'}});
 document.querySelector('#welcomeGuest')?.addEventListener('click',dismiss);
 document.querySelector('#welcomeLogin')?.addEventListener('click',()=>{dismiss();showAuth('login')});
 document.querySelector('#welcomeSignup')?.addEventListener('click',()=>{dismiss();showAuth('signup')});
 document.querySelector('#supportLauncher')?.addEventListener('click',()=>document.querySelector('#supportPanel')?.classList.toggle('open'));
 document.querySelector('#supportClose')?.addEventListener('click',()=>document.querySelector('#supportPanel')?.classList.remove('open'));
 document.querySelectorAll('[data-faq]').forEach(b=>b.addEventListener('click',()=>supportAnswer(b.dataset.faq)));
 document.querySelector('#supportForm')?.addEventListener('submit',e=>{e.preventDefault();const i=document.querySelector('#supportInput');if(i?.value.trim()){supportAnswer(i.value.trim());i.value=''}});

 app.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)))
 app.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{state.marketFilter=b.dataset.filter;refreshMarketView()}))
 app.querySelector('#browserSearch')?.addEventListener('input',e=>{state.browserSearch=e.target.value;const pos=e.target.selectionStart;const rows=document.querySelector('#browserCoinRows');if(rows)rows.innerHTML=browserCoinList();const count=document.querySelector('.browser-result-count');if(count)count.textContent=browserRows().length+' assets';const clear=document.querySelector('#clearBrowserSearch');if(clear)clear.hidden=!state.browserSearch;bindChartRows(rows);bindBrowserWatchlist(rows);const input=document.querySelector('#browserSearch');input?.focus();input?.setSelectionRange(pos,pos)})
 app.querySelector('#clearBrowserSearch')?.addEventListener('click',()=>{state.browserSearch='';render()})
 app.querySelectorAll('[data-browser-filter]').forEach(b=>b.addEventListener('click',()=>{state.browserFilter=b.dataset.browserFilter;render()}))
 bindBrowserWatchlist(app.querySelector('#browserCoinRows'));

 app.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.chart)))
 app.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.action==='logout')performLogout();else if(b.dataset.action==='login'||b.dataset.action==='signup')showAuth(b.dataset.action)}))
 app.querySelectorAll('[data-home-action]').forEach(b=>b.addEventListener('click',()=>{state.homeAction=b.dataset.homeAction;render();document.querySelector('#homeActionWorkspace')?.scrollIntoView({behavior:'smooth',block:'start'})}))
 app.querySelector('[data-home-action-close]')?.addEventListener('click',()=>{state.homeAction='';render()})
 app.querySelector('[data-service-preview]')?.addEventListener('click',()=>showToast('This service is not connected yet. Your details were not submitted and no funds were moved.'))
 app.querySelector('[data-order-preview]')?.addEventListener('click',()=>showToast('Order preview only. No trade was placed and no funds were moved.'))
 document.querySelector('#investmentAmount')?.addEventListener('input',e=>{state.investmentAmount=e.target.value;updateInvestmentPlan()})
 app.querySelector('[data-plan-preview]')?.addEventListener('click',()=>{const stop=Number(document.querySelector('#planStop')?.value),target=Number(document.querySelector('#planTarget')?.value),risk=Number(document.querySelector('#planRisk')?.value),horizon=document.querySelector('#planHorizon')?.value;if(!(stop>0&&target>0&&risk>0)){showToast('Enter positive stop-loss, target and risk values.');return}const ratio=target/stop;showToast(horizon+' plan · '+risk+'% planned risk · '+ratio.toFixed(2)+':1 reward/risk. Preview only; no order was placed.')})
 app.querySelectorAll('#planStop,#planTarget').forEach(el=>el.addEventListener('input',()=>{const stop=Number(document.querySelector('#planStop')?.value),target=Number(document.querySelector('#planTarget')?.value),out=document.querySelector('#planRiskReward'),note=document.querySelector('#planRiskNote');const ratio=stop>0&&target>0?target/stop:null;if(out)out.textContent=ratio?ratio.toFixed(2)+' : 1':'—';if(note)note.textContent=ratio?'A '+stop+'% stop and '+target+'% target imply a '+ratio.toFixed(2)+':1 planned reward-to-risk ratio before fees, slippage and gaps.':'Enter positive stop-loss and target percentages.'}))
 app.querySelectorAll('[data-close-chart]').forEach(b=>b.addEventListener('click',closeChart))
 app.querySelectorAll('[data-side]').forEach(b=>b.addEventListener('click',()=>{state.side=b.dataset.side;render()}))
 app.querySelectorAll('[data-order-type]').forEach(b=>b.addEventListener('click',()=>{state.orderType=b.dataset.orderType;render()}))
 app.querySelectorAll('[data-amount]').forEach(b=>b.addEventListener('click',()=>{state.amount=b.dataset.amount;render()}))
 document.querySelector('#mobileMenuToggle')?.addEventListener('click',()=>{state.mobileMenu=!state.mobileMenu;render()})
 document.querySelector('#themeToggle')?.addEventListener('click',toggleTheme)
 document.querySelector('#tradeAsset')?.addEventListener('change',e=>{state.selectedAsset=e.target.value;render()})
 document.querySelector('#orderAmount')?.addEventListener('input',e=>{state.amount=e.target.value;const p=getAsset(state.selectedAsset)?.price;const q=Number(e.target.value);const output=document.querySelector('#orderEstimate');if(output)output.textContent=p>0&&q>0?money(q/p,6)+' '+state.selectedAsset:'—'})
 document.querySelector('#marketSearch')?.addEventListener('input',e=>{state.search=e.target.value;const pos=e.target.selectionStart;const rows=document.querySelector('#marketRows');if(rows)rows.innerHTML=marketTable();bindChartRows(rows);const input=document.querySelector('#marketSearch');input?.focus();input?.setSelectionRange(pos,pos)})
 bindWalletEvents(document.querySelector('#page-wallet'),showToast)
 bindAdminEvents(document.querySelector('#page-admin'),tab=>{state.adminTab=tab;render()},()=>state.user?.getIdToken(true),showToast)
}
function supportAnswer(q){const k=String(q).toLowerCase();let a='I can guide you on public markets, gold, getting started and account safety. The connected AI service is still being configured.';if(k.includes('market')||k.includes('crypto'))a='Open Markets to browse public cryptocurrency prices, 24-hour changes and charts. Prices may differ between providers.';else if(k.includes('gold')||k.includes('xau'))a='Gold is shown as XAU/USD when a verified market-data feed is available. Gold has different market hours and pricing sources from crypto.';else if(k.includes('security')||k.includes('password'))a='Never share your password, recovery phrase or private keys. Private account information belongs only in secure authenticated pages.';else if(k.includes('account')||k.includes('create'))a='Secure registration and login are being connected in the next development stage.';const c=document.querySelector('#supportChat');if(c){const p=document.createElement('p');p.className='bot-message';p.textContent=a;c.append(p);c.scrollTop=c.scrollHeight}}
function bindChartRows(root){root?.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.chart)))}
function bindBrowserWatchlist(root){
 root?.querySelectorAll('[data-watchlist]').forEach(b=>b.addEventListener('click',()=>{
  const base=b.dataset.watchlist;
  state.watchlist=state.watchlist.includes(base)?state.watchlist.filter(x=>x!==base):[...state.watchlist,base];
  const rows=document.querySelector('#browserCoinRows');if(rows)rows.innerHTML=browserCoinList();bindChartRows(rows);bindBrowserWatchlist(rows);
 }));
}
function refreshMarketView(){const rows=document.querySelector('#marketRows');if(rows)rows.innerHTML=marketTable();bindChartRows(rows);document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('selected',b.dataset.filter===state.marketFilter))}
async function navigate(page){if(!navItems.some(n=>n.id===page))return;if(['wallet','profile'].includes(page)&&!state.user){openAuth('login');showToast('Please log in to access your private account.');return}if(page==='admin'){if(!state.user){showToast('Please log in with your administrator account.');return}try{await verifyAdminWithWorker(state.user);state.isAdmin=true}catch(error){state.isAdmin=false;showToast(error.message||'Administrator access could not be verified.');render();return}}state.page=page;state.mobileMenu=false;history.pushState({page},'',`#${page}`);render();window.scrollTo({top:0,behavior:'smooth'})}
async function verifyAdminWithWorker(user){const token=await user.getIdToken(true);const response=await fetch(ADMIN_API_URL+'/admin/me',{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store'});let result={};try{result=await response.json()}catch{}if(!response.ok||result.success!==true||result.admin!==true||result.uid!==user.uid){if(response.status===401||response.status===403)throw new Error(result.error||'Administrator access denied. Check the enabled admins document.');throw new Error(result.error||'BIBYT Admin security service is temporarily unavailable.')}if(result.claimUpdated)await user.getIdToken(true);return result}
async function performLogout(){try{await logoutUser();state.user=null;state.isAdmin=false;state.page='home';state.mobileMenu=false;history.replaceState({page:'home'},'',location.pathname);render();showToast('You have logged out. Private pages are locked.')}catch(e){showToast('Logout could not be completed. Please try again.')}}
function authErrorMessage(err){const code=err?.code||'';if(code.includes('user-not-found')||code.includes('invalid-credential')||code.includes('wrong-password'))return 'Email or password is incorrect.';if(code.includes('email-already-in-use'))return 'This email already has an account. Please log in.';if(code.includes('weak-password'))return 'Please use a stronger password (at least 6 characters).';if(code.includes('invalid-email'))return 'Please enter a valid email address.';if(code.includes('too-many-requests'))return 'Too many attempts. Please wait before trying again.';if(code.includes('network-request-failed'))return 'BIBYT could not reach Firebase Authentication. Check your internet connection, VPN, firewall or DNS, then try again.';if(code.includes('operation-not-allowed'))return 'Email and password sign-in is disabled in Firebase. Enable Authentication → Sign-in method → Email/Password.';if(code.includes('unauthorized-domain'))return 'This website domain is not authorized in Firebase Authentication. Add bibyt-exchange.web.app under Authentication → Settings → Authorized domains.';if(code.includes('api-key-not-valid')||code.includes('invalid-api-key'))return 'Firebase rejected the web API key. Check the BIBYT Web App configuration in Firebase Project settings.';if(code.includes('app-not-authorized'))return 'This BIBYT web app is not authorized for Firebase Authentication. Check its Firebase app configuration and authorized domains.';if(code.includes('timeout'))return 'Firebase Authentication timed out. Check your connection and retry.';return `Authentication failed (${code||'unknown error'}). ${err?.message||'Check Firebase Authentication settings and try again.'}`}
function toggleTheme(){const light=document.documentElement.dataset.theme!=='light';document.documentElement.dataset.theme=light?'light':'dark';safeStorageSet('localStorage','bibyt-theme',light?'light':'dark')}
function showToast(message){const t=document.querySelector('#toast');if(!t)return;t.textContent=message;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),3600)}
function chartUrl(base){const goldSymbols={XAUUSD:'OANDA:XAUUSD',XAUEUR:'OANDA:XAUEUR',XAUGBP:'OANDA:XAUGBP',XAU:'OANDA:XAUUSD'};const symbol=goldSymbols[base]||`BINANCE:${base}USDT`;return `https://www.tradingview.com/widgetembed/?symbol=${encodeURIComponent(symbol)}&interval=60&hidesidetoolbar=0&symboledit=1&saveimage=0&theme=dark&style=1&timezone=Etc%2FUTC&withdateranges=1&hideideas=1`}
function openChart(base){const modal=document.querySelector('#chartModal'),mount=document.querySelector('#chartMount');if(!modal||!mount)return;const a=getAsset(base);document.querySelector('#chartTitle').textContent=`${a?.name||base} · ${a?.base?.startsWith('XAU')?'XAU/'+a.quote:base+'/USDT'}`;mount.innerHTML=`<iframe title="${escapeHtml(base)} market chart" src="${chartUrl(base)}" loading="lazy" allowtransparency="true"></iframe>`;modal.classList.add('open');modal.setAttribute('aria-hidden','false');document.body.classList.add('modal-open')}
function closeChart(){const modal=document.querySelector('#chartModal');if(!modal)return;modal.classList.remove('open');modal.setAttribute('aria-hidden','true');document.querySelector('#chartMount').innerHTML='';document.body.classList.remove('modal-open')}
function renderHotCoins(){
 const e=document.querySelector('#hotCoinsTrack');if(!e)return;
 const list=['BTC','ETH','SOL','BNB','XRP','DOGE','PAXG','XAUT','XAUUSD','XAUEUR','XAUGBP'].map(getAsset).filter(Boolean);
 e.innerHTML=list.map(a=>'<button class="hot-coin" data-hot="'+a.base+'"><b>'+a.base+'</b> '+(a.price?'$'+money(a.price,a.price<1?5:2):'—')+' <em class="'+((a.change||0)>=0?'up':'down')+'">'+signed(a.change)+'</em></button>').join('')||'Market feed is loading';
 e.querySelectorAll('[data-hot]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.hot)));
}
function loadTradeChart(){
 const mount=document.querySelector('#tradeChartFrame');
 if(mount)mount.innerHTML='<iframe title="Trading chart" src="'+chartUrl(state.selectedAsset)+'" loading="lazy" allowtransparency="true"></iframe>';
}
async function loadMarkets(){
 try{
  const [infoResponse,tickerResponse]=await Promise.all([
   fetch('https://data-api.binance.vision/api/v3/exchangeInfo',{cache:'no-store'}),
   fetch('https://data-api.binance.vision/api/v3/ticker/24hr',{cache:'no-store'})
  ]);
  if(!infoResponse.ok||!tickerResponse.ok)throw new Error('Binance spot market catalog unavailable');
  const [exchangeInfo,tickers]=await Promise.all([infoResponse.json(),tickerResponse.json()]);
  const bySymbol=new Map(tickers.map(t=>[t.symbol,t]));
  const spotPairs=exchangeInfo.symbols.filter(s=>s.status==='TRADING'&&s.quoteAsset==='USDT'&&s.isSpotTradingAllowed!==false);
  const featuredOrder=new Map(featured.map((a,i)=>[a.base,i]));
  const crypto=spotPairs.map(s=>{const ticker=bySymbol.get(s.symbol);return ticker?makeMarketAsset(s.baseAsset,ticker):null}).filter(Boolean)
   .sort((a,b)=>(featuredOrder.get(a.base)??999)-(featuredOrder.get(b.base)??999)||a.base.localeCompare(b.base));
  let gold=[];
  try{
   const [goldResponse,fxResponse]=await Promise.all([
    fetch('https://xaus.com/api/v1/spot?compact=1',{cache:'no-store'}),
    fetch('https://open.er-api.com/v6/latest/USD',{cache:'no-store'})
   ]);
   if(goldResponse.ok){
    const p=await goldResponse.json(),usd=Number(p.price??p.gold??p.data?.price);
    if(Number.isFinite(usd)&&usd>0){
     let rates={EUR:null,GBP:null};if(fxResponse.ok){const fx=await fxResponse.json();rates={EUR:Number(fx.rates?.EUR)||null,GBP:Number(fx.rates?.GBP)||null}}
     const change=Number(p.changePercent??p.change_percent);
     gold=[{base:'XAUUSD',name:'Gold',category:'Gold',icon:'Au',tone:'gold',quote:'USD',price:usd,change,volume:null},{base:'XAUEUR',name:'Gold',category:'Gold',icon:'Au',tone:'gold',quote:'EUR',price:rates.EUR?usd*rates.EUR:null,change,volume:null},{base:'XAUGBP',name:'Gold',category:'Gold',icon:'Au',tone:'gold',quote:'GBP',price:rates.GBP?usd*rates.GBP:null,change,volume:null}];
     state.goldPerOunce=usd;state.goldRates=rates;
    }
   }
  }catch(error){console.warn('BIBYT gold reference feed unavailable:',error)}
  state.markets=[...crypto,...gold];state.marketStatus=state.markets.length?'ready':'error';state.lastUpdated=new Date();
 }catch(error){state.marketStatus='error';console.warn('BIBYT market refresh failed:',error)}
 render();
}
window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Administrator access is restricted.');return}if(['wallet','profile'].includes(p)&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Please log in to access private pages.');return}if(navItems.some(n=>n.id===p)){state.page=p;render()}});
window.addEventListener('popstate',()=>{const p=location.hash.slice(1)||'home';if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Administrator access is restricted.');return}if(['wallet','profile'].includes(p)&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Private pages are locked after logout.');return}if(navItems.some(n=>n.id===p)){state.page=p;render()}else{state.page='home';render()}});
window.addEventListener('keydown',e=>{if(e.key==='Escape')closeChart();if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)&&state.page==='markets'){e.preventDefault();document.querySelector('#marketSearch')?.focus()}});
const savedTheme=safeStorageGet('localStorage','bibyt-theme');if(savedTheme==='light')document.documentElement.dataset.theme='light';
state.page=navItems.some(n=>n.id===location.hash.slice(1))&&location.hash.slice(1)!=='admin'?location.hash.slice(1):'home';
render();
readyAuth.then(()=>watchAuth(async user=>{const wasSignedIn=!!state.user;state.user=user;state.isAdmin=false;if(user){try{await verifyAdminWithWorker(user);state.isAdmin=true}catch(error){state.isAdmin=false;console.warn('BIBYT server-side admin verification failed:',error)}}state.authReady=true;if(!user&&['wallet','profile','admin'].includes(state.page)){state.page='home';history.replaceState({page:'home'},'',location.pathname)}if(state.page==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname)}render();if(wasSignedIn&&!user)showToast('You have logged out. Private pages are locked.')})).catch(()=>{state.authReady=true;showToast('Account service is temporarily unavailable.')});
loadMarkets();window.setInterval(loadMarkets,60000);
+money(m.price,priceDigits(m.price))}</strong><span class="change-pill ${(m.change||0)>=0?'positive':'negative'}">${signed(m.change)}</span><div class="browser-coin-actions"><button class="button button-quiet browser-chart-button" data-chart="${m.base}">Chart</button><button class="watchlist-toggle ${state.watchlist.includes(m.base)?'added':''}" data-watchlist="${m.base}" aria-label="${state.watchlist.includes(m.base)?'Remove':'Add'} ${m.base} ${state.watchlist.includes(m.base)?'from':'to'} watchlist">${state.watchlist.includes(m.base)?'✓ Saved':'+ Watchlist'}</button></div></div>`).join('');
}

function renderHomeAction(action){
 const field=(label,id,control)=>'<label class="wallet-field-label" for="'+id+'">'+label+'</label>'+control;
 const select=(id,items)=>'<select class="wallet-field" id="'+id+'">'+items.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join('')+'</select>';
 const amount=id=>'<input class="wallet-field" id="'+id+'" type="number" min="0" step="any" placeholder="0.00">';
 const input=(id,placeholder)=>'<input class="wallet-field" id="'+id+'" placeholder="'+placeholder+'">';
 const network=[['TRON','TRON (TRC20)'],['ETHEREUM','Ethereum (ERC20)'],['BSC','BNB Smart Chain (BEP20)'],['POLYGON','Polygon'],['ARBITRUM','Arbitrum']];
 const coins=[['USDT','USDT · Tether'],['BTC','BTC · Bitcoin'],['ETH','ETH · Ethereum'],['BNB','BNB'],['SOL','SOL · Solana'],['XRP','XRP'],['USDC','USDC']];
 const configs={
 deposit:['Deposit','Choose the asset and receiving network. Enter an expected amount if you want to record how much you plan to deposit.',field('Asset','homeDepositAsset',select('homeDepositAsset',coins))+field('Network','homeDepositNetwork',select('homeDepositNetwork',network))+field('Expected amount','homeDepositAmount',amount('homeDepositAmount'))+'<div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong>Not connected</strong><small>A verified deposit address will appear here when the wallet backend is connected. Do not send funds to an unverified address.</small></div>'],
 withdraw:['Withdraw','Choose the asset and network, enter your destination address and withdrawal amount.',field('Asset','homeWithdrawAsset',select('homeWithdrawAsset',coins))+field('Network','homeWithdrawNetwork',select('homeWithdrawNetwork',network))+field('Destination address','homeWithdrawAddress',input('homeWithdrawAddress','Paste your wallet address'))+field('Amount','homeWithdrawAmount',amount('homeWithdrawAmount'))],
 'buy-crypto':['Buy Crypto','Choose the cryptocurrency you want to buy and enter the amount. Live payment and order execution are not connected yet.',field('Buy asset','homeBuyCryptoAsset',select('homeBuyCryptoAsset',coins.filter(x=>!['USDT','USDC'].includes(x[0]))))+field('Pay with','homeBuyCryptoPay',select('homeBuyCryptoPay',[['USDT','USDT'],['USDC','USDC']]))+field('Purchase amount','homeBuyCryptoAmount',amount('homeBuyCryptoAmount'))],
 'buy-gold':['Buy Gold','Choose a gold-backed asset or a spot gold reference and enter your purchase amount.',field('Gold asset','homeBuyGoldAsset',select('homeBuyGoldAsset',[['PAXG','PAXG · PAX Gold'],['XAUT','XAUT · Tether Gold'],['XAUUSD','XAU/USD · Spot gold reference']]))+field('Pay with','homeBuyGoldPay',select('homeBuyGoldPay',[['USDT','USDT'],['USDC','USDC']]))+field('Purchase amount','homeBuyGoldAmount',amount('homeBuyGoldAmount'))],
 convert:['Convert','Select the asset you want to convert from and to, then enter the amount.',field('From asset','homeConvertFrom',select('homeConvertFrom',coins))+field('To asset','homeConvertTo',select('homeConvertTo',coins.filter(x=>x[0]!=='USDT')))+field('Amount','homeConvertAmount',amount('homeConvertAmount'))],
 history:['Transaction history','Your account activity will appear here when transaction records are connected to the secure wallet service.','<div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div><div class="wallet-history-empty">No transaction records to display.</div>']
 };
 const cfg=configs[action];if(!cfg)return '';
 const isHistory=action==='history';
 return '<section class="home-action-workspace wallet-panel" id="homeActionWorkspace"><div class="wallet-panel-heading"><div><span class="eyebrow">HOME · QUICK ACTION</span><h2>'+cfg[0]+'</h2></div><button class="button button-quiet" data-home-action-close>Back to quick actions</button></div><p class="wallet-helper">'+cfg[1]+'</p><div class="home-action-fields">'+cfg[2]+'</div>'+(isHistory?'':'<button class="button button-primary wallet-submit" type="button" data-service-preview="'+action+'">Continue</button><p class="wallet-security-note">This form is ready for details, but live deposits, withdrawals, purchases and conversions are not enabled until secure backend processing is connected. No funds will be moved.</p>')+'</section>';
}
function render(){
 const cards=featured.map(f=>state.markets.find(m=>m.base===f.base)).filter(Boolean)
 const current=getAsset(state.selectedAsset)
 const price=current?.price
 const amount=Number(state.amount)
 const estimate=Number.isFinite(price)&&price>0&&Number.isFinite(amount)&&amount>0?amount/price:null
 const investmentAmount=Number(state.investmentAmount)
 const investmentTier=getInvestmentTier(investmentAmount)
 const investmentEstimate=investmentTier?investmentAmount*investmentTier.rate/100:null
 app.innerHTML=`
 <div class="app-shell">
  <header class="topbar">
   <a class="brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a>
   <button class="mobile-menu-toggle" id="mobileMenuToggle" aria-label="Toggle navigation">☰</button>
   <nav class="main-nav ${state.mobileMenu?'open':''}" aria-label="Main navigation">${navItems.filter(n=>(!['wallet','profile'].includes(n.id)||state.user)&&(n.id!=='admin'||state.isAdmin)).map(n=>`<button class="nav-link ${state.page===n.id?'active':''}" data-page="${n.id}">${n.label}</button>`).join('')}</nav>
   <div class="top-actions"><button class="icon-button" id="themeToggle" aria-label="Toggle theme">◐</button>${state.user?`<span class="signed-in-label">${escapeHtml(state.user?.email||'Account')}</span><button class="button button-quiet" data-action="logout">Log out</button>`:`<button class="button button-quiet" data-action="login">Log in</button><button class="button button-primary" data-action="signup">Create account <span>↗</span></button>`}</div>
  </header>
  <div class="hot-coins-strip"><span class="hot-coins-label">● HOT MARKETS</span><div class="hot-coins-track" id="hotCoinsTrack">Loading market movers…</div></div>
  <main>
   <section class="page-section ${state.page==='home'?'visible':''}" id="page-home">
    <div class="hero-section"><div class="hero-copy"><div class="eyebrow"><span class="live-dot"></span> DIGITAL ASSET MARKETS</div><h1>Trade with a<br><span>clearer perspective.</span></h1><p class="hero-description">Discover cryptocurrency and gold markets, follow price movements and explore a modern trading workspace built around clarity.</p><div class="hero-actions"><button class="button button-primary button-large" data-page="markets">Explore markets <span>→</span></button><button class="button button-outline button-large" data-page="trade">Open trading view</button></div><div class="hero-note"><span class="shield-icon">◇</span> Market information for informed decisions. Digital assets involve risk.</div></div><div class="hero-visual"><div class="visual-orbit orbit-one"></div><div class="visual-orbit orbit-two"></div><div class="visual-glow"></div><div class="visual-core"><span>B</span></div><div class="float-tag tag-top"><span class="live-dot"></span> Market overview</div><div class="float-tag tag-bottom"><span class="tag-spark">↗</span> Explore assets</div><div class="float-tag tag-invest tag-left">Build your portfolio</div><div class="float-tag tag-invest tag-right">Discover gold opportunities</div><div class="visual-grid"></div></div></div>
    <section class="home-quick-section"><div class="home-quick-heading"><div><div class="eyebrow">YOUR BIBYT TOOLKIT</div><h2>Everything you need, in one place</h2><p>Explore markets and access your account tools with a clear, simple workflow.</p></div><button class="text-link" data-page="markets">Explore all markets →</button></div><div class="home-quick-grid">
<button class="home-quick-card" data-home-action="deposit"><span class="home-quick-icon">↓</span><strong>Deposit</strong><small>Choose coin, network and amount</small><b>Open deposit ↗</b></button>
<button class="home-quick-card" data-home-action="withdraw"><span class="home-quick-icon">↑</span><strong>Withdraw</strong><small>Choose coin, network and destination</small><b>Open withdrawal ↗</b></button>
<button class="home-quick-card" data-home-action="buy-crypto"><span class="home-quick-icon">₿</span><strong>Buy Crypto</strong><small>Choose crypto and purchase amount</small><b>Buy crypto ↗</b></button>
<button class="home-quick-card" data-home-action="buy-gold"><span class="home-quick-icon">Au</span><strong>Buy Gold</strong><small>Choose gold asset and amount</small><b>Buy gold ↗</b></button>
<button class="home-quick-card" data-home-action="convert"><span class="home-quick-icon">⇄</span><strong>Convert</strong><small>Convert between supported assets</small><b>Open convert ↗</b></button>
<button class="home-quick-card" data-home-action="history"><span class="home-quick-icon">▤</span><strong>History</strong><small>Review account activity</small><b>View history ↗</b></button>
<button class="home-quick-card" data-page="markets"><span class="home-quick-icon">⌁</span><strong>Markets</strong><small>Crypto and gold prices</small><b>Open markets ↗</b></button>
<button class="home-quick-card" data-page="wallet"><span class="home-quick-icon">◈</span><strong>Wallet</strong><small>Balances and wallet services</small><b>Open wallet ↗</b></button>
</div>${state.homeAction?renderHomeAction(state.homeAction):''}</section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">MARKET SNAPSHOT</div><h2>Markets at a glance</h2><p>Public market prices, refreshed automatically.</p></div><button class="text-link" data-page="markets">View all markets →</button></div><div class="asset-card-grid">${cards.length?cards.slice(0,4).map(assetCard).join(''):'<div class="loading-card">Connecting to public market data…</div>'}</div><div class="data-footnote"><span class="live-dot"></span><span>${statusText()}</span><span class="footnote-spacer"></span><span>Public market data · Not investment advice</span></div></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">THE BIBYT EXPERIENCE</div><h2>Markets, tools and insight</h2><p>Explore the platform before creating an account.</p></div></div><div class="feature-grid"><article class="feature-card"><span class="feature-icon blue">⌁</span><h3>Market discovery</h3><p>Compare crypto assets and gold with clear pricing and market movement.</p><button class="text-link" data-page="markets">Explore markets →</button></article><article class="feature-card"><span class="feature-icon violet">◷</span><h3>Trading workspace</h3><p>Review charts, order previews, market depth concepts and risk information.</p><button class="text-link" data-page="trade">Explore trading →</button></article></div></section>
   </section>
   <section class="page-section ${state.page==='markets'?'visible':''}" id="page-markets"><div class="page-heading"><div><div class="eyebrow">DISCOVER DIGITAL ASSETS</div><h1>Markets</h1><p>Follow cryptocurrency markets and gold in one place.</p></div><div class="market-live-status"><span class="live-dot"></span><span>${statusText()}</span></div></div><div class="market-toolbar"><div class="filter-tabs">${['All assets','Crypto','Gold'].map(f=>`<button class="filter-tab ${state.marketFilter===f?'selected':''}" data-filter="${f}">${f}</button>`).join('')}</div><label class="search-box"><span>⌕</span><input id="marketSearch" value="${escapeHtml(state.search)}" placeholder="Search assets" aria-label="Search assets"><kbd>/</kbd></label></div><div class="market-table-wrap"><div class="market-table-head"><span>#</span><span>Asset</span><span>Last price</span><span>24h change</span><span>24h volume</span><span></span></div><div id="marketRows">${marketTable()}</div></div><section class="gold-quote-panel"><div class="gold-quote-heading"><div><div class="eyebrow">PRECIOUS METALS</div><h2>Gold market · XAU</h2><p>Indicative spot price per troy ounce and gram.</p></div><span class="gold-live-tag">SPOT REFERENCE</span></div><div class="gold-pair-grid">${['USD','EUR','GBP'].map(q=>{const a=state.markets.find(m=>m.base==='XAU'+q);const v=a?.price;return '<button class="gold-pair-card" data-chart="XAU'+q+'"><span class="gold-pair-label">XAU / '+q+'</span><strong>'+(v?' '+q+' '+money(v,2):'—')+'</strong><small>Per troy ounce</small><b>'+(v?q+' '+money(v/31.1034768,2):'—')+' / gram</b><em>Open gold chart ↗</em></button>'}).join('')}</div><p class="table-disclaimer">Gold values are indicative. Currency conversions use a separate reference FX feed; rates and market availability may be delayed.</p></section><p class="table-disclaimer">Indicative public market data may be delayed or unavailable. Verify prices independently before making financial decisions.</p></section>
   <section class="page-section ${state.page==='trade'?'visible':''}" id="page-trade">
    <div class="page-heading"><div><div class="eyebrow">ADVANCED TRADING WORKSPACE</div><h1>Trade</h1><p>Review market prices, configure a trade idea and understand the risk before any future live execution.</p></div><span class="preview-tag">PREVIEW ONLY</span></div>
    <div class="trade-layout">
     <div class="trade-main">
      <div class="trade-marketbar"><label for="tradeAsset">Market</label><select id="tradeAsset">${state.markets.map(m=>'<option value="'+m.base+'" '+(state.selectedAsset===m.base?'selected':'')+'>'+m.base+(m.quote?'/'+m.quote:'/USDT')+'</option>').join('')}</select><strong>${price?(current?.quote||'USD')+' '+money(price,price<1?5:2):'Price loading'}</strong></div>
      <div class="trade-chart-frame" id="tradeChartFrame"><div class="chart-loading">Loading market chart…</div></div>
      <div class="trade-market-info"><div><strong>Market information</strong><span>Public reference data</span></div><p>Market prices, spreads and liquidity vary by venue. Gold currency pairs use indicative spot and FX reference rates.</p></div>
     </div>
     <aside class="order-panel">
      <div class="order-panel-head"><strong>Buy / Sell</strong><span class="preview-tag">PREVIEW ONLY</span></div>
      <div class="side-switch"><button type="button" data-side="buy" class="${state.side==='buy'?'active-buy':''}">Buy</button><button type="button" data-side="sell" class="${state.side==='sell'?'active-sell':''}">Sell</button></div>
      <div class="order-type-switch"><button type="button" data-order-type="market" class="${state.orderType==='market'?'chosen':''}">Market</button><button type="button" data-order-type="limit" class="${state.orderType==='limit'?'chosen':''}">Limit</button></div>
      <label class="field-label" for="orderAmount">Order amount</label><div class="amount-input-wrap"><input class="trade-input" id="orderAmount" type="number" min="0" step="0.01" value="${escapeHtml(state.amount)}" placeholder="0.00"><span>${current?.quote||'USDT'}</span></div>
      <div class="quick-amounts"><button type="button" data-amount="25">25</button><button type="button" data-amount="50">50</button><button type="button" data-amount="100">100</button><button type="button" data-amount="250">250</button></div>
      <div class="order-summary"><div><span>Asset</span><strong>${current?.base||'BTC'}</strong></div><div><span>Indicative price</span><strong>${price?(current?.quote||'USD')+' '+money(price,price<1?5:2):'—'}</strong></div><div><span>Estimated quantity</span><strong id="orderEstimate">${estimate?money(estimate,8)+' '+(current?.base||'BTC'):'—'}</strong></div><div><span>Order type</span><strong>${state.orderType.toUpperCase()}</strong></div></div>
      <button type="button" class="button button-primary order-preview-button" data-order-preview>${state.side==='buy'?'Preview buy':'Preview sell'}</button>
      <p class="order-footnote">Preview only. This does not submit an order or move funds.</p>
     </aside>
    </div>
    <section class="trade-plan-section">
     <div class="section-heading"><div><div class="eyebrow">PLAN BEFORE YOU TRADE</div><h2>Trading plan builder</h2><p>Set a timeframe and risk limits for a trade idea. These are planning inputs, not investment advice or guaranteed outcomes.</p></div></div>
     <div class="trade-plan-grid">
      <article class="trade-plan-card"><label class="field-label" for="planHorizon">Trading timeframe</label><select id="planHorizon" class="trade-input"><option value="Scalp · 5–15 minutes">Scalp · 5–15 minutes</option><option value="Intraday · 1–4 hours" selected>Intraday · 1–4 hours</option><option value="Swing · 1–5 days">Swing · 1–5 days</option><option value="Position · 1–4 weeks">Position · 1–4 weeks</option></select><label class="field-label" for="planRisk">Maximum planned risk</label><select id="planRisk" class="trade-input"><option value="0.5">0.5% of planned capital</option><option value="1" selected>1% of planned capital</option><option value="2">2% of planned capital</option></select></article>
      <article class="trade-plan-card"><label class="field-label" for="planStop">Stop-loss distance (%)</label><input class="trade-input" id="planStop" type="number" min="0.1" max="50" step="0.1" value="2"><label class="field-label" for="planTarget">Take-profit target distance (%)</label><input class="trade-input" id="planTarget" type="number" min="0.1" max="100" step="0.1" value="4"></article>
      <article class="trade-plan-card"><span class="eyebrow">RISK / REWARD ESTIMATE</span><strong id="planRiskReward" class="plan-ratio">2.00 : 1</strong><p id="planRiskNote">A 2% stop and 4% target imply a 2:1 planned reward-to-risk ratio before fees, slippage and gaps.</p><button type="button" class="button button-outline" data-plan-preview>Review trading plan</button></article>
     </div>
     <p class="table-disclaimer">Stop-loss orders cannot guarantee a specific exit price during gaps or volatile markets. A plan does not remove the risk of losing some or all of the amount committed.</p>
    </section>
    <section class="investment-plan-section">
     <div class="section-heading"><div><div class="eyebrow">BIBYT INVESTMENT TIERS</div><h2>Investment plan</h2><p>Enter an amount in USDT to see the matching tier, stated percentage and expiry duration.</p></div><span class="preview-tag">PLAN PREVIEW</span></div>
     <div class="investment-plan-layout">
      <article class="investment-calculator">
       <label class="field-label" for="investmentAmount">Investment amount (USDT)</label>
       <input class="trade-input" id="investmentAmount" type="number" min="0" step="0.01" value="${escapeHtml(state.investmentAmount)}" placeholder="Enter at least 100 USDT">
       <div class="investment-result-grid">
        <div><span>Matched tier</span><strong id="investmentLevel">${investmentTier?investmentTier.label:'Insufficient balance'}</strong></div>
        <div><span>Stated rate</span><strong id="investmentRate">${investmentTier?investmentTier.rate+'% estimated':'—'}</strong></div>
        <div><span>Expiry duration</span><strong id="investmentExpiry">${investmentTier?investmentTier.seconds+' seconds':'—'}</strong></div>
        <div><span>Illustrative amount at rate</span><strong id="investmentEstimate">${investmentEstimate===null?'—':money(investmentEstimate)+' USDT'}</strong></div>
        <div class="investment-result-total"><span>Illustrative total</span><strong id="investmentTotal">${investmentEstimate===null?'—':money(investmentAmount+investmentEstimate)+' USDT'}</strong></div>
       </div>
       <p class="investment-disclaimer">This displays the plan terms you supplied; it is not an active investment or a promised return. No funds are committed, no order is created and no payout is processed by this preview.</p>
      </article>
      <div class="investment-tier-list">${investmentTiers.map((tier,i)=>'<div class="investment-tier-row"><span class="investment-tier-number">'+(i+1)+'</span><span class="investment-tier-amount">'+tier.label+'</span><strong>'+tier.rate+'%</strong><small>'+tier.seconds+' sec</small></div>').join('')}</div>
     </div>
    </section>
    <section class="trade-controls-section"><div class="eyebrow">EXECUTION READINESS</div><h2>Before live trading</h2><div class="trade-controls-grid"><article><strong>Risk controls</strong><p>Live orders require server-side balance checks, position limits, market validation and auditable execution.</p></article><article><strong>Supported markets</strong><p>Crypto spot pairs and XAU/USD, XAU/EUR and XAU/GBP market references are available for exploration.</p></article><article><strong>Trade history</strong><p>Verified order status and settlement records must be stored securely before live trading is enabled.</p></article></div></section>
   </section>
   <section class="page-section ${state.page==='profile'&&state.user?'visible':''}" id="page-profile"><div class="page-heading"><div><div class="eyebrow">YOUR PRIVATE ACCOUNT</div><h1>Account overview</h1><p>Review your sign-in identity and account access.</p></div></div><div class="profile-dashboard"><div class="profile-identity"><div class="profile-avatar">${escapeHtml((state.user?.email||'B').slice(0,1).toUpperCase())}</div><div><span class="eyebrow">SIGNED IN ACCOUNT</span><h2>${escapeHtml(state.user?.displayName||'BIBYT Member')}</h2><p>${escapeHtml(state.user?.email||'')}</p></div><span class="profile-status">AUTHENTICATED</span></div><div class="profile-card-grid"><article class="profile-info-card"><span class="eyebrow">ACCOUNT ACCESS</span><strong>Email authentication</strong><p>Your account is signed in through Firebase Authentication.</p></article><article class="profile-info-card"><span class="eyebrow">WALLET STATUS</span><strong>Wallet preview</strong><p>Real deposits, withdrawals and blockchain transfers are not enabled yet.</p><button class="text-link" data-page="wallet">Open wallet →</button></article><article class="profile-info-card"><span class="eyebrow">IDENTITY VERIFICATION</span><strong>Verification not connected</strong><p>KYC review and identity-document workflows require a secure verification provider and admin review.</p></article><article class="profile-info-card"><span class="eyebrow">ACCOUNT SECURITY</span><strong>Password managed by Firebase</strong><p>Use the authentication provider's secure account recovery process if you need to reset your password.</p></article></div><div class="profile-actions"><button class="button button-outline" data-page="wallet">Open wallet</button><button class="button button-quiet" data-action="logout">Log out</button></div></div></section>
   <section class="page-section ${state.page==='wallet'&&state.user?'visible':''}" id="page-wallet"><div class="page-heading"><div><div class="eyebrow">PRIVATE ACCOUNT AREA</div><h1>Wallet</h1><p>Manage your assets and review wallet services from one secure workspace.</p></div></div>${renderWalletView()}</section>
   <section class="page-section ${state.page==='explore'?'visible':''}" id="page-explore"><div class="page-heading"><div><div class="eyebrow">ON-CHAIN EXPLORER</div><h1>Explore</h1><p>Look up blockchain activity across supported networks.</p></div></div><div class="workspace-panel"><div class="workspace-symbol">⌕</div><h2>Blockchain explorer connection is next</h2><p>Search transaction hashes, wallet addresses and blocks using verified network data. No private keys are requested.</p><div class="workspace-points"><span>Transaction lookup</span><span>Wallet address lookup</span><span>Network explorer links</span></div></div></section>
  </main>
  <section class="page-section ${state.page==='admin'&&state.isAdmin?'visible':''}" id="page-admin">${state.isAdmin?renderAdminView(state.user,state.adminTab):''}</section>
  <footer class="site-footer"><a class="brand footer-brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a><p>Explore cryptocurrency and gold markets, charts and portfolio tools.</p><span>© ${new Date().getFullYear()} BIBYT. Digital assets involve risk.</span></footer>
 </div>
 <div class="chart-modal" id="chartModal" aria-hidden="true"><div class="chart-backdrop" data-close-chart></div><div class="chart-dialog"><div class="chart-dialog-head"><div><span class="eyebrow">MARKET CHART</span><h2 id="chartTitle">Asset chart</h2></div><button class="icon-button" data-close-chart>✕</button></div><div id="chartMount" class="chart-mount"></div><p class="chart-note">Chart provided by TradingView. Market data may differ across providers.</p></div></div><div class="visitor-welcome" id="visitorWelcome"><div class="welcome-backdrop"></div><div class="welcome-card"><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow">WELCOME TO BIBYT</div><h2>Your market journey<br><span>starts here.</span></h2><p>Sign in or create an account for your personal BIBYT experience. Or continue as a visitor to explore public cryptocurrency and gold markets.</p><div class="welcome-actions"><button class="button button-primary" id="welcomeLogin">Log in</button><button class="button button-outline" id="welcomeSignup">Create account</button></div><button class="visitor-continue" id="welcomeGuest">Continue exploring markets ↗</button><div class="welcome-safe">Private account information stays protected.</div></div></div><button class="support-launcher" id="supportLauncher">✦ AI Support <span class="support-status-dot"></span></button><section class="support-panel" id="supportPanel"><div class="support-head"><strong>BIBYT Assistant</strong><button id="supportClose">×</button></div><div class="support-chat" id="supportChat"><p class="bot-message">Hello! Ask me about public markets, gold, getting started or account safety.</p><button data-faq="markets">Explore markets</button><button data-faq="gold">Gold prices</button><button data-faq="security">Account security</button></div><form class="support-compose" id="supportForm"><input id="supportInput" placeholder="Ask a question…"><button>↑</button></form><small class="support-disclaimer">AI provider connection is not active yet. Never share passwords or private keys.</small></section><div class="auth-modal" id="authModal" aria-hidden="true"><div class="auth-backdrop" data-close-auth></div><form class="auth-card" id="authForm"><button type="button" class="auth-close" data-close-auth aria-label="Close">×</button><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow" id="authEyebrow">SECURE ACCOUNT ACCESS</div><h2 id="authTitle">Welcome back</h2><p id="authDescription">Log in to access your private account area.</p><label class="auth-label" for="authEmail">Email address</label><input id="authEmail" class="auth-input" type="email" autocomplete="email" required placeholder="you@example.com"><label class="auth-label" for="authPassword">Password</label><input id="authPassword" class="auth-input" type="password" autocomplete="current-password" minlength="6" required placeholder="At least 6 characters"><p class="auth-error" id="authError" role="alert"></p><button class="button button-primary auth-submit" id="authSubmit" type="submit">Log in</button><button class="auth-switch" id="authSwitch" type="button">New to BIBYT? Create an account</button><p class="auth-privacy">Your account is protected by Firebase Authentication. Never share your password.</p></form></div><div class="toast" id="toast" role="status" aria-live="polite"></div>`
 bindEvents()
 if(state.page==='trade')loadTradeChart();renderHotCoins()
}
function openAuth(mode){state.authMode=mode;const modal=document.querySelector('#authModal');const title=document.querySelector('#authTitle');const desc=document.querySelector('#authDescription');const submit=document.querySelector('#authSubmit');const sw=document.querySelector('#authSwitch');if(!modal)return;title.textContent=mode==='login'?'Welcome back':'Create your BIBYT account';desc.textContent=mode==='login'?'Log in to access your private account area.':'Create an account to access your private BIBYT area.';submit.textContent=mode==='login'?'Log in':'Create account';sw.textContent=mode==='login'?'New to BIBYT? Create an account':'Already have an account? Log in';document.querySelector('#authError').textContent='';modal.classList.add('open');modal.setAttribute('aria-hidden','false')}
function bindEvents(){
 const welcome=document.querySelector('#visitorWelcome'); if(state.showWelcome&&!state.user)welcome?.classList.add('open');
 const dismiss=()=>{state.showWelcome=false;welcome?.classList.remove('open');safeStorageSet('sessionStorage','bibyt-visitor-choice','guest')};
 const showAuth=openAuth;
 document.querySelectorAll('[data-close-auth]').forEach(b=>b.addEventListener('click',()=>{const m=document.querySelector('#authModal');m?.classList.remove('open');m?.setAttribute('aria-hidden','true')}));
 document.querySelector('#authSwitch')?.addEventListener('click',()=>showAuth(state.authMode==='login'?'signup':'login'));
 document.querySelector('#authForm')?.addEventListener('submit',async e=>{e.preventDefault();const email=document.querySelector('#authEmail').value.trim();const password=document.querySelector('#authPassword').value;const error=document.querySelector('#authError');const submit=document.querySelector('#authSubmit');error.textContent='';submit.disabled=true;submit.textContent='Please wait…';try{await readyAuth;if(state.authMode==='login')await loginWithEmail(email,password);else await registerWithEmail(email,password);const m=document.querySelector('#authModal');m?.classList.remove('open');m?.setAttribute('aria-hidden','true');dismiss();showToast('You are signed in securely.')}catch(err){error.textContent=authErrorMessage(err)}finally{submit.disabled=false;submit.textContent=state.authMode==='login'?'Log in':'Create account'}});
 document.querySelector('#welcomeGuest')?.addEventListener('click',dismiss);
 document.querySelector('#welcomeLogin')?.addEventListener('click',()=>{dismiss();showAuth('login')});
 document.querySelector('#welcomeSignup')?.addEventListener('click',()=>{dismiss();showAuth('signup')});
 document.querySelector('#supportLauncher')?.addEventListener('click',()=>document.querySelector('#supportPanel')?.classList.toggle('open'));
 document.querySelector('#supportClose')?.addEventListener('click',()=>document.querySelector('#supportPanel')?.classList.remove('open'));
 document.querySelectorAll('[data-faq]').forEach(b=>b.addEventListener('click',()=>supportAnswer(b.dataset.faq)));
 document.querySelector('#supportForm')?.addEventListener('submit',e=>{e.preventDefault();const i=document.querySelector('#supportInput');if(i?.value.trim()){supportAnswer(i.value.trim());i.value=''}});

 app.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)))
 app.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{state.marketFilter=b.dataset.filter;refreshMarketView()}))
 app.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.chart)))
 app.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.action==='logout')performLogout();else if(b.dataset.action==='login'||b.dataset.action==='signup')showAuth(b.dataset.action)}))
 app.querySelectorAll('[data-home-action]').forEach(b=>b.addEventListener('click',()=>{state.homeAction=b.dataset.homeAction;render();document.querySelector('#homeActionWorkspace')?.scrollIntoView({behavior:'smooth',block:'start'})}))
 app.querySelector('[data-home-action-close]')?.addEventListener('click',()=>{state.homeAction='';render()})
 app.querySelector('[data-service-preview]')?.addEventListener('click',()=>showToast('This service is not connected yet. Your details were not submitted and no funds were moved.'))
 app.querySelector('[data-order-preview]')?.addEventListener('click',()=>showToast('Order preview only. No trade was placed and no funds were moved.'))
 document.querySelector('#investmentAmount')?.addEventListener('input',e=>{state.investmentAmount=e.target.value;updateInvestmentPlan()})
 app.querySelector('[data-plan-preview]')?.addEventListener('click',()=>{const stop=Number(document.querySelector('#planStop')?.value),target=Number(document.querySelector('#planTarget')?.value),risk=Number(document.querySelector('#planRisk')?.value),horizon=document.querySelector('#planHorizon')?.value;if(!(stop>0&&target>0&&risk>0)){showToast('Enter positive stop-loss, target and risk values.');return}const ratio=target/stop;showToast(horizon+' plan · '+risk+'% planned risk · '+ratio.toFixed(2)+':1 reward/risk. Preview only; no order was placed.')})
 app.querySelectorAll('#planStop,#planTarget').forEach(el=>el.addEventListener('input',()=>{const stop=Number(document.querySelector('#planStop')?.value),target=Number(document.querySelector('#planTarget')?.value),out=document.querySelector('#planRiskReward'),note=document.querySelector('#planRiskNote');const ratio=stop>0&&target>0?target/stop:null;if(out)out.textContent=ratio?ratio.toFixed(2)+' : 1':'—';if(note)note.textContent=ratio?'A '+stop+'% stop and '+target+'% target imply a '+ratio.toFixed(2)+':1 planned reward-to-risk ratio before fees, slippage and gaps.':'Enter positive stop-loss and target percentages.'}))
 app.querySelectorAll('[data-close-chart]').forEach(b=>b.addEventListener('click',closeChart))
 app.querySelectorAll('[data-side]').forEach(b=>b.addEventListener('click',()=>{state.side=b.dataset.side;render()}))
 app.querySelectorAll('[data-order-type]').forEach(b=>b.addEventListener('click',()=>{state.orderType=b.dataset.orderType;render()}))
 app.querySelectorAll('[data-amount]').forEach(b=>b.addEventListener('click',()=>{state.amount=b.dataset.amount;render()}))
 document.querySelector('#mobileMenuToggle')?.addEventListener('click',()=>{state.mobileMenu=!state.mobileMenu;render()})
 document.querySelector('#themeToggle')?.addEventListener('click',toggleTheme)
 document.querySelector('#tradeAsset')?.addEventListener('change',e=>{state.selectedAsset=e.target.value;render()})
 document.querySelector('#orderAmount')?.addEventListener('input',e=>{state.amount=e.target.value;const p=getAsset(state.selectedAsset)?.price;const q=Number(e.target.value);const output=document.querySelector('#orderEstimate');if(output)output.textContent=p>0&&q>0?money(q/p,6)+' '+state.selectedAsset:'—'})
 document.querySelector('#marketSearch')?.addEventListener('input',e=>{state.search=e.target.value;const pos=e.target.selectionStart;const rows=document.querySelector('#marketRows');if(rows)rows.innerHTML=marketTable();bindChartRows(rows);const input=document.querySelector('#marketSearch');input?.focus();input?.setSelectionRange(pos,pos)})
 bindWalletEvents(document.querySelector('#page-wallet'),showToast)
 bindAdminEvents(document.querySelector('#page-admin'),tab=>{state.adminTab=tab;render()},()=>state.user?.getIdToken(true),showToast)
}
function supportAnswer(q){const k=String(q).toLowerCase();let a='I can guide you on public markets, gold, getting started and account safety. The connected AI service is still being configured.';if(k.includes('market')||k.includes('crypto'))a='Open Markets to browse public cryptocurrency prices, 24-hour changes and charts. Prices may differ between providers.';else if(k.includes('gold')||k.includes('xau'))a='Gold is shown as XAU/USD when a verified market-data feed is available. Gold has different market hours and pricing sources from crypto.';else if(k.includes('security')||k.includes('password'))a='Never share your password, recovery phrase or private keys. Private account information belongs only in secure authenticated pages.';else if(k.includes('account')||k.includes('create'))a='Secure registration and login are being connected in the next development stage.';const c=document.querySelector('#supportChat');if(c){const p=document.createElement('p');p.className='bot-message';p.textContent=a;c.append(p);c.scrollTop=c.scrollHeight}}
function bindChartRows(root){root?.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.chart)))}
function refreshMarketView(){const rows=document.querySelector('#marketRows');if(rows)rows.innerHTML=marketTable();bindChartRows(rows);document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('selected',b.dataset.filter===state.marketFilter))}
async function navigate(page){if(!navItems.some(n=>n.id===page))return;if(['wallet','profile'].includes(page)&&!state.user){openAuth('login');showToast('Please log in to access your private account.');return}if(page==='admin'){if(!state.user){showToast('Please log in with your administrator account.');return}try{await verifyAdminWithWorker(state.user);state.isAdmin=true}catch(error){state.isAdmin=false;showToast(error.message||'Administrator access could not be verified.');render();return}}state.page=page;state.mobileMenu=false;history.pushState({page},'',`#${page}`);render();window.scrollTo({top:0,behavior:'smooth'})}
async function verifyAdminWithWorker(user){const token=await user.getIdToken(true);const response=await fetch(ADMIN_API_URL+'/admin/me',{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store'});let result={};try{result=await response.json()}catch{}if(!response.ok||result.success!==true||result.admin!==true||result.uid!==user.uid){if(response.status===401||response.status===403)throw new Error(result.error||'Administrator access denied. Check the enabled admins document.');throw new Error(result.error||'BIBYT Admin security service is temporarily unavailable.')}if(result.claimUpdated)await user.getIdToken(true);return result}
async function performLogout(){try{await logoutUser();state.user=null;state.isAdmin=false;state.page='home';state.mobileMenu=false;history.replaceState({page:'home'},'',location.pathname);render();showToast('You have logged out. Private pages are locked.')}catch(e){showToast('Logout could not be completed. Please try again.')}}
function authErrorMessage(err){const code=err?.code||'';if(code.includes('user-not-found')||code.includes('invalid-credential')||code.includes('wrong-password'))return 'Email or password is incorrect.';if(code.includes('email-already-in-use'))return 'This email already has an account. Please log in.';if(code.includes('weak-password'))return 'Please use a stronger password (at least 6 characters).';if(code.includes('invalid-email'))return 'Please enter a valid email address.';if(code.includes('too-many-requests'))return 'Too many attempts. Please wait before trying again.';if(code.includes('network-request-failed'))return 'BIBYT could not reach Firebase Authentication. Check your internet connection, VPN, firewall or DNS, then try again.';if(code.includes('operation-not-allowed'))return 'Email and password sign-in is disabled in Firebase. Enable Authentication → Sign-in method → Email/Password.';if(code.includes('unauthorized-domain'))return 'This website domain is not authorized in Firebase Authentication. Add bibyt-exchange.web.app under Authentication → Settings → Authorized domains.';if(code.includes('api-key-not-valid')||code.includes('invalid-api-key'))return 'Firebase rejected the web API key. Check the BIBYT Web App configuration in Firebase Project settings.';if(code.includes('app-not-authorized'))return 'This BIBYT web app is not authorized for Firebase Authentication. Check its Firebase app configuration and authorized domains.';if(code.includes('timeout'))return 'Firebase Authentication timed out. Check your connection and retry.';return `Authentication failed (${code||'unknown error'}). ${err?.message||'Check Firebase Authentication settings and try again.'}`}
function toggleTheme(){const light=document.documentElement.dataset.theme!=='light';document.documentElement.dataset.theme=light?'light':'dark';safeStorageSet('localStorage','bibyt-theme',light?'light':'dark')}
function showToast(message){const t=document.querySelector('#toast');if(!t)return;t.textContent=message;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),3600)}
function chartUrl(base){const goldSymbols={XAUUSD:'OANDA:XAUUSD',XAUEUR:'OANDA:XAUEUR',XAUGBP:'OANDA:XAUGBP',XAU:'OANDA:XAUUSD'};const symbol=goldSymbols[base]||`BINANCE:${base}USDT`;return `https://www.tradingview.com/widgetembed/?symbol=${encodeURIComponent(symbol)}&interval=60&hidesidetoolbar=0&symboledit=1&saveimage=0&theme=dark&style=1&timezone=Etc%2FUTC&withdateranges=1&hideideas=1`}
function openChart(base){const modal=document.querySelector('#chartModal'),mount=document.querySelector('#chartMount');if(!modal||!mount)return;const a=getAsset(base);document.querySelector('#chartTitle').textContent=`${a?.name||base} · ${a?.base?.startsWith('XAU')?'XAU/'+a.quote:base+'/USDT'}`;mount.innerHTML=`<iframe title="${escapeHtml(base)} market chart" src="${chartUrl(base)}" loading="lazy" allowtransparency="true"></iframe>`;modal.classList.add('open');modal.setAttribute('aria-hidden','false');document.body.classList.add('modal-open')}
function closeChart(){const modal=document.querySelector('#chartModal');if(!modal)return;modal.classList.remove('open');modal.setAttribute('aria-hidden','true');document.querySelector('#chartMount').innerHTML='';document.body.classList.remove('modal-open')}
function renderHotCoins(){
 const e=document.querySelector('#hotCoinsTrack');if(!e)return;
 const list=['BTC','ETH','SOL','BNB','XRP','DOGE','PAXG','XAUT','XAUUSD','XAUEUR','XAUGBP'].map(getAsset).filter(Boolean);
 e.innerHTML=list.map(a=>'<button class="hot-coin" data-hot="'+a.base+'"><b>'+a.base+'</b> '+(a.price?'$'+money(a.price,a.price<1?5:2):'—')+' <em class="'+((a.change||0)>=0?'up':'down')+'">'+signed(a.change)+'</em></button>').join('')||'Market feed is loading';
 e.querySelectorAll('[data-hot]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.hot)));
}
function loadTradeChart(){
 const mount=document.querySelector('#tradeChartFrame');
 if(mount)mount.innerHTML='<iframe title="Trading chart" src="'+chartUrl(state.selectedAsset)+'" loading="lazy" allowtransparency="true"></iframe>';
}
async function loadMarkets(){
 try{
  const [infoResponse,tickerResponse]=await Promise.all([
   fetch('https://data-api.binance.vision/api/v3/exchangeInfo',{cache:'no-store'}),
   fetch('https://data-api.binance.vision/api/v3/ticker/24hr',{cache:'no-store'})
  ]);
  if(!infoResponse.ok||!tickerResponse.ok)throw new Error('Binance spot market catalog unavailable');
  const [exchangeInfo,tickers]=await Promise.all([infoResponse.json(),tickerResponse.json()]);
  const bySymbol=new Map(tickers.map(t=>[t.symbol,t]));
  const spotPairs=exchangeInfo.symbols.filter(s=>s.status==='TRADING'&&s.quoteAsset==='USDT'&&s.isSpotTradingAllowed!==false);
  const featuredOrder=new Map(featured.map((a,i)=>[a.base,i]));
  const crypto=spotPairs.map(s=>{const ticker=bySymbol.get(s.symbol);return ticker?makeMarketAsset(s.baseAsset,ticker):null}).filter(Boolean)
   .sort((a,b)=>(featuredOrder.get(a.base)??999)-(featuredOrder.get(b.base)??999)||a.base.localeCompare(b.base));
  let gold=[];
  try{
   const [goldResponse,fxResponse]=await Promise.all([
    fetch('https://xaus.com/api/v1/spot?compact=1',{cache:'no-store'}),
    fetch('https://open.er-api.com/v6/latest/USD',{cache:'no-store'})
   ]);
   if(goldResponse.ok){
    const p=await goldResponse.json(),usd=Number(p.price??p.gold??p.data?.price);
    if(Number.isFinite(usd)&&usd>0){
     let rates={EUR:null,GBP:null};if(fxResponse.ok){const fx=await fxResponse.json();rates={EUR:Number(fx.rates?.EUR)||null,GBP:Number(fx.rates?.GBP)||null}}
     const change=Number(p.changePercent??p.change_percent);
     gold=[{base:'XAUUSD',name:'Gold',category:'Gold',icon:'Au',tone:'gold',quote:'USD',price:usd,change,volume:null},{base:'XAUEUR',name:'Gold',category:'Gold',icon:'Au',tone:'gold',quote:'EUR',price:rates.EUR?usd*rates.EUR:null,change,volume:null},{base:'XAUGBP',name:'Gold',category:'Gold',icon:'Au',tone:'gold',quote:'GBP',price:rates.GBP?usd*rates.GBP:null,change,volume:null}];
     state.goldPerOunce=usd;state.goldRates=rates;
    }
   }
  }catch(error){console.warn('BIBYT gold reference feed unavailable:',error)}
  state.markets=[...crypto,...gold];state.marketStatus=state.markets.length?'ready':'error';state.lastUpdated=new Date();
 }catch(error){state.marketStatus='error';console.warn('BIBYT market refresh failed:',error)}
 render();
}
window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Administrator access is restricted.');return}if(['wallet','profile'].includes(p)&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Please log in to access private pages.');return}if(navItems.some(n=>n.id===p)){state.page=p;render()}});
window.addEventListener('popstate',()=>{const p=location.hash.slice(1)||'home';if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Administrator access is restricted.');return}if(['wallet','profile'].includes(p)&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Private pages are locked after logout.');return}if(navItems.some(n=>n.id===p)){state.page=p;render()}else{state.page='home';render()}});
window.addEventListener('keydown',e=>{if(e.key==='Escape')closeChart();if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)&&state.page==='markets'){e.preventDefault();document.querySelector('#marketSearch')?.focus()}});
const savedTheme=safeStorageGet('localStorage','bibyt-theme');if(savedTheme==='light')document.documentElement.dataset.theme='light';
state.page=navItems.some(n=>n.id===location.hash.slice(1))&&location.hash.slice(1)!=='admin'?location.hash.slice(1):'home';
render();
readyAuth.then(()=>watchAuth(async user=>{const wasSignedIn=!!state.user;state.user=user;state.isAdmin=false;if(user){try{await verifyAdminWithWorker(user);state.isAdmin=true}catch(error){state.isAdmin=false;console.warn('BIBYT server-side admin verification failed:',error)}}state.authReady=true;if(!user&&['wallet','profile','admin'].includes(state.page)){state.page='home';history.replaceState({page:'home'},'',location.pathname)}if(state.page==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname)}render();if(wasSignedIn&&!user)showToast('You have logged out. Private pages are locked.')})).catch(()=>{state.authReady=true;showToast('Account service is temporarily unavailable.')});
loadMarkets();window.setInterval(loadMarkets,60000);
