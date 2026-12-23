import './style.css'
import './unified-design.css'
import './trade-terminal-theme.css'
import { renderWalletView, renderDepositView, renderWithdrawView, bindWalletEvents, refreshWalletValuations } from './wallet-ui.js'
import { renderAdminView, bindAdminEvents } from './admin-ui.js'
import { auth, readyAuth, watchAuth, loginWithEmail, registerWithEmail, signInWithGoogle, startPhoneRegistration, completePhoneRegistration, logoutUser } from './auth.js'
import { loadMyProfile, renderProfileWorkspace, bindProfileWorkspace, getMyKycSubmissionStatus, loadMyNotifications, subscribeMyNotifications, markMyNotificationRead } from './profile-ui.js'
import { renderInfoPages, bindHelpPage } from './info-pages.js'

const app = document.querySelector('#app')
const safeStorageGet = (storage, key) => { try { return window[storage].getItem(key) } catch { return null } }
const safeStorageSet = (storage, key, value) => { try { window[storage].setItem(key, value) } catch (error) { console.warn(`BIBYT ${storage} is unavailable:`, error) } }
const savedTrade = null
const savedTradeResult = null
let supportPending = false;
let supportMode = 'ai';
let supportPresenceTimer = null, supportPollTimer = null, supportTypingTimer = null, supportUnreadTimer = null;
let supportThreadId = null, supportPollInFlight = false;
let unsubscribeNotifications = null;
const state = {
  tradeStage: savedTrade ? 'active' : savedTradeResult ? 'result' : 'choose',
  activeTrade: savedTrade, tradeResult: savedTradeResult, settlingTrade: false,
  page: 'home', homeAction: '', browserSearch: '', browserFilter: 'All assets', chartAsset: null, showWelcome: false, supportOpen: false, marketFilter: 'All assets', search: '', helpCategory: 'All topics', helpSearch: '', markets: [],
  marketStatus: 'loading', lastUpdated: null, mobileMenu: false,
  user: null, profile: null, kycSubmitted: false, kycStatus: 'missing', notifications: [], notificationsOpen: false, isAdmin: false, adminTab: 'overview', authReady: false, authMode: 'login',
  selectedAsset: 'BTC', side: 'buy', orderType: 'market', amount: '100',
  quoteCurrency: 'USDT', watchlist: ['BTC', 'ETH', 'SOL'], investmentAmount: '100', tradeControls: null, tradeMode: 'investment', pendingTrade: null, tradeAvailableUSDT: null, tradeAccountMode: 'normal', demoOutcomeMode: 'market'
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
 return {symbol:base+'USDT',base,name:assetNames[base]||base,category:isGold?'Gold':'Crypto',icon:coinGlyphs[base]||base.slice(0,1),tone:isGold?'gold':(featured.find(a=>a.base===base)?.tone||coinTones[toneIndex]),quote:'USDT',price:Number(ticker.lastPrice),change:ticker.priceChangePercent==null||ticker.priceChangePercent===''?null:Number(ticker.priceChangePercent),volume:ticker.quoteVolume==null||ticker.quoteVolume===''?null:Number(ticker.quoteVolume)}
}
const priceDigits = value => value<0.0001?8:value<1?5:2

const navItems = [{id:'home',label:'Home',icon:'🏠'},{id:'markets',label:'Markets',icon:'📈'},{id:'trade',label:'Trade',icon:'⇄'},{id:'explore',label:'Market tools',icon:'🌐'},{id:'wallet',label:'Wallet',icon:'👛'}]
const ADMIN_API_URL = 'https://api.bibytpro.com';
const bibytSupportPresenceStyle=document.createElement('style');bibytSupportPresenceStyle.textContent='.history-nav{display:flex;align-items:center;gap:6px;margin-left:12px}.history-nav-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:34px;padding:0 11px;border:1px solid #9a7b35;border-radius:9px;background:linear-gradient(180deg,#24211a,#15130f);color:#e8c66d;font:600 12px/1 inherit;cursor:pointer;transition:background .18s,border-color .18s,color .18s,transform .18s}.history-nav-button:hover{background:#3a301c;border-color:#e4bd57;color:#fff;transform:translateY(-1px)}.history-nav-button:focus-visible{outline:2px solid #e8c66d;outline-offset:2px}.history-nav-button span{letter-spacing:.01em}@media(max-width:760px){.history-nav{margin-left:auto;margin-right:8px;gap:4px}.history-nav-button{min-width:36px;min-height:36px;padding:0 9px}.history-nav-button span{display:none}}'+'.bibyt-presence-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#718096;margin-right:4px}.bibyt-presence-dot.online{background:#35c979;box-shadow:0 0 8px #35c97999}.bibyt-typing-dots{display:inline-flex;gap:3px;margin-right:5px;vertical-align:middle}.bibyt-typing-dots i{width:5px;height:5px;border-radius:50%;background:#39c9df;animation:bibytTypingPulse 1s infinite ease-in-out}.bibyt-typing-dots i:nth-child(2){animation-delay:.15s}.bibyt-typing-dots i:nth-child(3){animation-delay:.3s}@keyframes bibytTypingPulse{0%,60%,100%{opacity:.35;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}';bibytSupportPresenceStyle.textContent += '.visitor-mode .mobile-menu-toggle,.visitor-mode .mobile-bottom-nav,.visitor-mode .bottom-nav,.visitor-mode .footer-nav{display:none!important}.visitor-mode .topbar{grid-template-columns:auto 1fr auto}.visitor-mode .history-nav{display:none!important}';document.head.append(bibytSupportPresenceStyle);
const AI_SUPPORT_API_URL = 'https://bibyt-ai-support.getachew21-inj-uni.workers.dev';
const money = (v,d=2) => Number.isFinite(v) ? new Intl.NumberFormat('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}).format(v) : '—'
const signed = v => Number.isFinite(v) ? `${v>=0?'+':''}${v.toFixed(2)}%` : '—'
const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const iconMarkup = item => `<span class="coin-icon ${item.tone}">${item.icon}</span>`
const getAsset = base => state.markets.find(m=>m.base===base) || featured.find(m=>m.base===base)
const statusText = () => state.marketStatus==='loading'?'Connecting':state.marketStatus==='error'?'Reconnecting':state.marketStatus==='partial'?'Partial feed':state.marketStatus==='ready'?'Connected':'Connecting'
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
  if(level)level.textContent=amount>0?'Available balance is below the amount entered':'Enter an amount'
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
function canUseTradeControls(amount, asset, quickTrade=true) {
 const controls=state.tradeControls;
 return Boolean(controls?.enabled===true && controls?.tradingAllowed===true &&
  (!quickTrade || controls?.quickTradesEnabled===true) &&
  Array.isArray(controls.allowedAssets) && controls.allowedAssets.includes(String(asset||'').toUpperCase()) &&
  Number.isFinite(Number(amount)) &&
  Number(amount)>=Number(controls.minOrderUsdt) && Number(amount)<=Number(controls.maxOrderUsdt));
}
function updateLimitOrderEstimate() {
 const side=document.querySelector('#limitOrderSide')?.value||'buy';
 const price=Number(document.querySelector('#limitOrderPrice')?.value);
 const usdtAmount=Number(document.querySelector('#limitOrderUsdtAmount')?.value);
 const quantityDecimals=state.selectedAsset==='SOL'?9:['XRP','USDT','USDC'].includes(state.selectedAsset)?6:8;
 const quantityScale=10**quantityDecimals;
 const quantity=price>0&&usdtAmount>0&&Number.isFinite(usdtAmount)
  ?Math.floor((usdtAmount/price+Number.EPSILON)*quantityScale)/quantityScale:0;
 const quantityInput=document.querySelector('#limitOrderQuantity');
 if(quantityInput)quantityInput.value=quantity>0?quantity.toFixed(quantityDecimals):'';
 const total=price*quantity;
 const totalLabel=document.querySelector('#limitOrderTotalLabel');
 const totalValue=document.querySelector('#limitOrderTotal');
 const reserveLabel=document.querySelector('#limitOrderReserveLabel');
 const reserveValue=document.querySelector('#limitOrderReserve');
 const note=document.querySelector('#limitOrderCalcNote');
 const valid=price>0&&quantity>0&&Number.isFinite(total)&&total>0;
 if(totalLabel)totalLabel.textContent=side==='buy'?'Estimated USDT cost':'Estimated USDT proceeds';
 if(reserveLabel)reserveLabel.textContent=side==='buy'?'USDT balance to reserve':state.selectedAsset+' balance to reserve';
 if(!valid){
  if(totalValue)totalValue.textContent='—';
  if(reserveValue)reserveValue.textContent='—';
  if(note)note.textContent='Enter the USDT order amount and limit price. Quantity ('+state.selectedAsset+') will be calculated automatically.';
  return;
 }
 if(totalValue)totalValue.textContent=money(total,2)+' USDT';
 if(reserveValue)reserveValue.textContent=side==='buy'?money(total,2)+' USDT':money(quantity,quantityDecimals)+' '+state.selectedAsset;
 if(note)note.textContent=side==='buy'
  ? 'You are requesting '+money(quantity,quantityDecimals)+' '+state.selectedAsset+' and the server will verify and reserve '+money(total,2)+' USDT.'
  : 'You are offering '+money(quantity,quantityDecimals)+' '+state.selectedAsset+' and the server will verify and reserve that asset; estimated proceeds are '+money(total,2)+' USDT.';
}
function applyTradeControls() {
 const amount=Number(document.querySelector('#orderAmount')?.value||state.amount);
 const allowed=canUseTradeControls(amount,state.selectedAsset,true);
 const review=document.querySelector('[data-trade-review]');
 if(review)review.disabled=!allowed;
 const start=document.querySelector('[data-trade-start]');
 if(start)start.disabled=!allowed;
 const note=document.querySelector('#tradeControlsNotice');
 if(note)note.textContent=!state.tradeControls
  ? 'Connecting to BIBYT trading controls…'
  : state.tradeControls.tradingAllowed!==true
   ? 'Trading is paused by BIBYT administration for this account.'
   : state.tradeControls.quickTradesEnabled!==true
    ? 'Quick Trade is currently paused by BIBYT administration.'
    : !allowed
     ? 'Choose an enabled market and an amount within your BIBYT trading limits.'
     : 'Trading is enabled. Review your amount and confirm when ready.';
 const limitButton=document.querySelector('[data-submit-limit-order]');
 const limitAmount=Number(document.querySelector('#limitOrderUsdtAmount')?.value||0);
 const limitAllowed=canUseTradeControls(limitAmount,state.selectedAsset,false);
 if(limitButton)limitButton.disabled=!state.user||!limitAllowed;
 const limitNotice=document.querySelector('#limitOrderNotice');
 if(limitNotice)limitNotice.textContent=!state.user
  ? 'Sign in to place a limit order.'
  : state.tradeControls?.tradingAllowed!==true
   ? 'Customer orders are paused by BIBYT administration for this account.'
   : !limitAllowed
    ? 'Choose an enabled market and an order amount within your BIBYT limits.'
    : 'Customer buy and sell orders are enabled.';
}
async function loadTradeControls() {
 if(!state.user||state.page!=='trade')return;
 const user=state.user;
 try{
  const token=await user.getIdToken();
  const response=await fetch(ADMIN_API_URL+'/wallet/trading-status',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.success!==true)throw new Error(result.error||'Trade controls unavailable');
  if(state.user!==user||state.page!=='trade')return;
  const controls=result.controls||{};
  state.tradeControls={...controls,enabled:controls.enabled===true,tradingAllowed:controls.tradingAllowed===true,quickTradesEnabled:controls.quickTradesEnabled===true,executionMode:'customer_orders'};
 }catch{
  if(state.user!==user||state.page!=='trade')return;
  state.tradeControls={enabled:false,tradingAllowed:false,quickTradesEnabled:false,allowedAssets:[],minOrderUsdt:0,maxOrderUsdt:0};
 }
 applyTradeControls();
}
function renderTradeOrderPanel(current,price){
 const base=current?.base||state.selectedAsset,side=state.side==="sell"?"sell":"buy",sideLabel=side==="buy"?"Buy":"Sell";
 const priceLabel=price>0?money(price,priceDigits(price))+" USDT":"Loading";
 const amount=Number(state.investmentAmount||100),tier=getInvestmentTier(amount);
 const tiers=investmentTiers.map((item,i)=>`<button type="button" class="bibyt-plan-option ${tier===item?"selected":""}" data-plan-tier="${i}" aria-pressed="${tier===item?"true":"false"}"><span class="bibyt-plan-rate">${item.rate}%</span><strong>${item.seconds}s</strong><small>${item.label}</small></button>`).join("");
 if(state.tradeStage==="active"&&state.activeTrade){
  const t=state.activeTrade;
  if(t.status==="pending_review"){
   return `<aside class="order-panel trade-ticket-panel bibyt-investment-panel bibyt-active-trade"><div class="bibyt-ticket-top"><span class="eyebrow">${t.demoOnly?"DEMO TIMED TRADE":"TIMED TRADE"}</span><span class="bibyt-plan-status">${t.demoOnly?"DEMO · SETTLING":"SETTLING"}</span></div><h2>${t.side==="buy"?"Buy":"Sell"} ${escapeHtml(t.asset)}</h2><div class="bibyt-countdown-wrap"><span>Settlement status</span><strong>Processing automatically</strong></div><div class="bibyt-review-grid"><div><span>Trade amount</span><strong>${money(t.amount)} USDT</strong></div><div><span>Plan rate</span><strong>${t.rate}%</strong></div><div><span>Entry price</span><strong>${money(t.entryPrice,priceDigits(t.entryPrice))} USDT</strong></div><div><span>Recorded exit quote</span><strong>${t.exitPrice==null?"Pending":money(t.exitPrice,priceDigits(t.exitPrice))+" USDT"}</strong></div></div><p class="bibyt-plan-disclaimer">The server is finalizing the market result and updating your wallet ledger. Reserved funds remain unavailable until settlement is confirmed.</p></aside>`;
  }
  const remaining=Math.max(0,Math.ceil((Date.parse(t.expiresAt)-Date.now())/1000));
  return `<aside class="order-panel trade-ticket-panel bibyt-investment-panel bibyt-active-trade"><div class="bibyt-ticket-top"><span class="eyebrow">${t.demoOnly?"DEMO TIMED TRADE":"TIMED TRADE"}</span><span class="bibyt-plan-status">${t.demoOnly?"DEMO · ACTIVE":"ACTIVE"}</span></div><h2>${t.side==="buy"?"Buy":"Sell"} ${escapeHtml(t.asset)}</h2><div class="bibyt-countdown-wrap"><span>Time remaining</span><strong id="tradeCountdown">${remaining}s</strong></div><div class="bibyt-review-grid"><div><span>Trade amount</span><strong>${money(t.amount)} USDT</strong></div><div><span>Plan rate</span><strong>${t.rate}%</strong></div><div><span>Entry price</span><strong>${money(t.entryPrice,priceDigits(t.entryPrice))} USDT</strong></div><div><span>Duration</span><strong>${t.durationSeconds}s</strong></div></div><p class="bibyt-plan-disclaimer">At expiry, the server automatically records the market result, releases the reservation and updates your wallet ledger.</p></aside>`;
 }
 if(state.tradeStage==="result"&&state.tradeResult){
  const r=state.tradeResult,won=String(r.type||"").endsWith("_win")||r.result==="win",lost=String(r.type||"").endsWith("_loss")||r.result==="loss";
  const rawPnl=Number(r.signedAmount??r.pnlUSDT??0),pnl=lost?-Math.abs(rawPnl):won?Math.abs(rawPnl):rawPnl,amount=Number(r.investmentAmount??r.amount??0);
  const resultClass=won?"bibyt-result-win":lost?"bibyt-result-loss":"bibyt-result-even";
  const pnlLabel=won?"NET PROFIT":lost?"NET LOSS":"SETTLED P&L";
  const side=String(r.side||r.direction||"").toLowerCase();
  const totalAfterTrade=amount+pnl;
  return `<aside class="order-panel trade-ticket-panel bibyt-investment-panel bibyt-settlement-panel">
   <div class="bibyt-ticket-top"><span class="eyebrow">${r.demoOnly?"DEMO TRADE RESULT":"TRADE RESULT"}</span><span class="bibyt-plan-status">${r.demoOnly?"DEMO · ":""}${won||lost?"COMPLETED":"SETTLED"}</span></div>
   <div class="bibyt-result-banner ${resultClass}">
    <span class="bibyt-result-kicker">${pnlLabel}</span>
    <strong>${pnl>0?"+":pnl<0?"−":""}${money(Math.abs(pnl))} <small>USDT</small></strong>
    <em>${won?"Trade completed successfully":lost?"Trade completed":"Trade settlement confirmed"}</em>
   </div>
   <div class="bibyt-settlement-summary">
    <div><span>Market</span><strong>${escapeHtml(r.market||((r.asset||"")+"/USDT"))}</strong></div>
    <div><span>Trade amount</span><strong>${money(amount)} USDT</strong></div>
    ${side?`<div><span>Direction</span><strong class="bibyt-settlement-direction ${side==="sell"?"sell":"buy"}">${escapeHtml(side.toUpperCase())}</strong></div>`:""}
    ${r.rate!=null?`<div><span>Plan rate</span><strong>${money(Number(r.rate),2)}%</strong></div>`:""}
    ${r.durationSeconds!=null?`<div><span>Duration</span><strong>${money(Number(r.durationSeconds),0)} seconds</strong></div>`:""}
    <div><span>Entry price</span><strong>${r.entryPrice==null?"—":money(r.entryPrice,priceDigits(Number(r.entryPrice)))} USDT</strong></div>
    <div><span>Exit price</span><strong>${r.exitPrice==null?"—":money(r.exitPrice,priceDigits(Number(r.exitPrice)))} USDT</strong></div>
    <div><span>Settlement</span><strong>Server-settled</strong></div>
    <div class="bibyt-settlement-total"><span>Trade amount + result</span><strong>${money(Math.max(0,totalAfterTrade))} USDT</strong></div>
   </div>
   <div class="bibyt-wallet-settlement"><span><i>✓</i> Balance after settlement</span><strong>${r.balanceAfter==null?"Updating…":money(r.balanceAfter)+" USDT"}</strong></div>
   <div class="bibyt-result-actions"><button type="button" class="button button-primary bibyt-plan-primary" data-trade-reset>Start another trade <span aria-hidden="true">→</span></button><button type="button" class="button button-quiet trade-secondary-button" data-trade-close aria-label="Close completed trade result">Close</button></div>
  </aside>`;
 }
 if(state.tradeStage==="confirm"&&state.pendingTrade){
  const p=state.pendingTrade,estimatedProfit=Number(p.amount)*Number(p.rate)/100,estimatedLoss=estimatedProfit,potentialReturn=Number(p.amount)+estimatedProfit;
  return `<aside class="order-panel trade-ticket-panel bibyt-investment-panel"><div class="bibyt-ticket-top"><span class="eyebrow">${state.tradeAccountMode==="demo"?"DEMO TRADE CONFIRMATION":"TRADE CONFIRMATION"}</span><span class="bibyt-plan-status">READY</span></div><h2>${p.side==="buy"?"Buy":"Sell"} ${escapeHtml(p.base)}</h2><p class="trade-ticket-intro">${escapeHtml(p.base)}/USDT · Market reference ${money(p.price,priceDigits(p.price))} USDT</p><div class="bibyt-review-grid"><div><span>Trade amount</span><strong>${money(p.amount)} USDT</strong></div><div><span>Direction</span><strong>${p.side==="buy"?"Buy":"Sell"}</strong></div><div><span>Plan rate</span><strong>${p.rate}%</strong></div><div><span>Duration</span><strong>${p.seconds} seconds</strong></div>${state.tradeAccountMode==="demo"?`<div class="bibyt-review-total"><span>Admin-set Demo outcome</span><strong>${state.demoOutcomeMode==="win"?"Set Win":state.demoOutcomeMode==="lose"?"Set Lose":"Market-Based"}</strong></div>`:""}<div><span>Estimated profit if successful</span><strong>${money(estimatedProfit)} USDT</strong></div><div><span>Estimated loss if market moves against you</span><strong>−${money(estimatedLoss)} USDT</strong></div><div class="bibyt-review-total"><span>Potential total return</span><strong>${money(potentialReturn)} USDT</strong></div></div><p class="bibyt-plan-disclaimer">${state.tradeAccountMode==="demo"?"Demo-only funds are reserved. Demo results follow the separately disclosed Demo outcome setting and never affect your real USDT wallet. Demo funds cannot be withdrawn or transferred.":"Your USDT is reserved when you confirm. The server records the live entry price and exit quote at expiry, calculates the market-based result automatically, releases the reservation and updates your wallet ledger. The result can be a profit, loss or break-even."}</p><button type="button" class="button button-primary bibyt-plan-primary" data-trade-confirm>Confirm trade</button><button type="button" class="button button-quiet trade-secondary-button" data-trade-plan-back>Back to amount</button></aside>`;
 }
 if(state.tradeStage==="configure"&&state.tradeMode==="limit"){
  return `<aside class="order-panel trade-ticket-panel"><div class="order-panel-head"><strong>${sideLabel} ${escapeHtml(base)}/USDT</strong></div><div class="trade-ticket-market"><span>Reference price</span><strong>${priceLabel}</strong></div><p class="trade-ticket-intro">Set your customer limit price and amount in the BIBYT order form.</p><button type="button" class="button button-quiet trade-secondary-button" data-trade-cancel>Back to Buy / Sell</button></aside>`;
 }
 if(state.tradeStage==="configure"){
  return `<aside class="order-panel trade-ticket-panel bibyt-investment-panel"><div class="bibyt-ticket-top"><span class="eyebrow">${state.tradeAccountMode==="demo"?"BIBYT DEMO TRADING":"BIBYT TIMED TRADE"}</span><span class="bibyt-plan-status">${state.tradeAccountMode==="demo"?"DEMO ONLY":"MARKET OPEN"}</span></div><div class="side-switch" role="group" aria-label="Trading account"><button type="button" data-trade-account-mode="normal" class="${state.tradeAccountMode==="normal"?"active-buy":""}" aria-pressed="${state.tradeAccountMode==="normal"}">Normal</button><button type="button" data-trade-account-mode="demo" class="${state.tradeAccountMode==="demo"?"active-sell":""}" aria-pressed="${state.tradeAccountMode==="demo"}">Demo</button></div><h2>${sideLabel} ${escapeHtml(base)}</h2><p class="trade-ticket-intro">${state.tradeAccountMode==="demo"?"Demo trades use a separate virtual balance and ledger. The outcome mode shown above applies to this trade. Demo funds cannot be withdrawn or transferred.":"Timed trades use your available real USDT wallet balance. The server records the market result at expiry and updates your wallet ledger."}</p><div class="bibyt-ticket-market"><span>Market reference</span><strong>${priceLabel}</strong></div><div class="bibyt-ticket-market"><span>${state.tradeAccountMode==="demo"?"Available Demo funds":"Available real USDT"}</span><strong id="tradeAvailableUSDT">${state.tradeAvailableUSDT===null?"Loading":money(state.tradeAvailableUSDT)+" USDT"}</strong></div><label class="field-label" for="investmentAmount">Amount (USDT)</label><div class="bibyt-amount-wrap"><input id="investmentAmount" class="trade-input" type="number" min="100" step="0.01" value="${escapeHtml(String(state.investmentAmount||100))}" placeholder="Enter amount"><span>USDT</span></div><div class="bibyt-plan-grid">${tiers}</div><div class="bibyt-plan-summary"><div><span>Selected plan</span><strong id="investmentLevel">${tier?tier.label:"Enter at least 100 USDT"}</strong></div><div><span>Plan rate</span><strong id="investmentRate">${tier?tier.rate+"%":"—"}</strong></div><div><span>Duration</span><strong id="investmentExpiry">${tier?tier.seconds+" seconds":"—"}</strong></div><div><span>Estimated profit</span><strong id="investmentEstimate">${tier?money(amount*tier.rate/100)+" USDT":"—"}</strong></div></div><button type="button" class="button button-primary bibyt-plan-primary" data-plan-review ${tier?"":"disabled"}>Continue to confirm</button><button type="button" class="button button-quiet trade-secondary-button" data-trade-cancel>Back to markets</button></aside>`;
 }
 return `<aside class="order-panel trade-ticket-panel"><div class="order-panel-head"><strong>Trade ${escapeHtml(base)}/USDT</strong></div><p class="trade-ticket-intro">Choose Buy or Sell to open the amount selection.</p><div class="side-switch"><button type="button" data-side="buy" class="${side==="buy"?"active-buy":""}">Buy</button><button type="button" data-side="sell" class="${side==="sell"?"active-sell":""}">Sell</button></div><div class="trade-ticket-market"><span>Market price</span><strong>${priceLabel}</strong></div></aside>`;
}
function updateTradePlanPreview(){
 const amount=Number(document.querySelector('#orderAmount')?.value),tier=getInvestmentTier(amount),name=document.querySelector('#tradePlanName'),meta=document.querySelector('#tradePlanMeta'),estimate=document.querySelector('#orderEstimate'),price=getAsset(state.selectedAsset)?.price;
 if(name)name.textContent=tier?tier.label:(amount>0?'Minimum amount is 100 USDT':'Enter at least 100 USDT');
 if(meta)meta.textContent=tier?tier.rate+'% reference · '+tier.seconds+' sec':'Choose an amount to view the available plan.';
 if(estimate)estimate.textContent=price>0&&amount>0?money(amount/price,8)+' '+state.selectedAsset:'—';
 document.querySelectorAll('.trade-plan-tier-chip').forEach((el,i)=>el.classList.toggle('selected',!!tier&&investmentTiers[i]===tier));
 applyTradeControls();
}
let quickTradeLoadVersion = 0;
const quickTradeResultDismissalKey = () => 'bibyt-dismissed-quick-trade-result:' + String(state.user?.uid || 'guest') + ':' + state.tradeAccountMode;
async function quickTradeApi(path, options={}) {
 if(!state.user)throw new Error("Sign in to start a trade.");
 const token=await state.user.getIdToken();
 const response=await fetch(ADMIN_API_URL+path,{...options,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",...(options.headers||{})},cache:"no-store"});
 const result=await response.json().catch(()=>({}));
 if(!response.ok||result.success!==true)throw new Error(result.error||"The trade request could not be completed.");
 return result;
}
async function loadQuickTrades(renderAfter=true) {
 if(!state.user||state.page!=="trade")return;
 const loadVersion=++quickTradeLoadVersion;
 try {
  const previousKey=[state.activeTrade?.id||"",state.tradeResult?.tradeId||"",state.tradeStage].join("|");
  const endpoint=state.tradeAccountMode==="demo"?"/wallet/demo/quick-trades":"/wallet/quick-trades";
  const result=await quickTradeApi(endpoint);
  if(loadVersion!==quickTradeLoadVersion)return;
  if(state.tradeAccountMode==="demo")state.demoOutcomeMode=["market","win","lose"].includes(result.outcomeMode)?result.outcomeMode:"market";
  state.activeTrade=(result.activeTrades||[])[0]||null;
  const recent=(result.recentTrades||[]).find(x=>String(x.type||"").startsWith("quick_trade_")&&!String(x.type||"").includes("reservation"));
  const dismissedTradeId=safeStorageGet('sessionStorage',quickTradeResultDismissalKey());
  state.tradeResult=state.activeTrade?null:(recent&&recent.tradeId!==dismissedTradeId?recent:null);
  state.tradeAvailableUSDT=result.availableUSDT??state.tradeAvailableUSDT??null;
  const availableLabel=document.querySelector("#tradeAvailableUSDT");
  if(availableLabel&&state.tradeAvailableUSDT!==null)availableLabel.textContent=money(state.tradeAvailableUSDT)+" USDT";
  state.tradeStage=state.activeTrade?"active":state.tradeResult?"result":(state.pendingTrade?"confirm":(["active","result"].includes(state.tradeStage)?"choose":state.tradeStage));
  const nextKey=[state.activeTrade?.id||"",state.tradeResult?.tradeId||"",state.tradeStage].join("|");
  if(renderAfter||previousKey!==nextKey){safeRender();updateTradeCountdown();}
 } catch(error) { showToast(error.message||"Your trade status could not be refreshed."); }
 finally {}
}
async function startQuickTrade() {
 if(!state.pendingTrade||!state.user)return;
 const p=state.pendingTrade;
 const button=document.querySelector("[data-trade-confirm]");
 if(button){button.disabled=true;button.textContent="Starting trade…";}
 try {
  const endpoint=state.tradeAccountMode==="demo"?"/wallet/demo/quick-trades":"/wallet/quick-trades";
  const payload={asset:p.base,side:p.side,amount:p.amount,requestId:p.requestId};
  if(state.tradeAccountMode==="demo")payload.expectedOutcomeMode=state.demoOutcomeMode;
  const result=await quickTradeApi(endpoint,{method:"POST",body:JSON.stringify(payload)});
  state.pendingTrade=null;
  if(result.alreadyProcessed){await loadQuickTrades(true);showToast("This trade request was already received. Your latest trade status has been refreshed.");return;}
  state.activeTrade=result.trade;state.tradeAvailableUSDT=result.availableUSDT;state.tradeResult=null;state.tradeStage="active";render();updateTradeCountdown();
  showToast(state.tradeAccountMode==="demo"?"Demo trade started. Demo funds have been reserved.":"Timed trade started. Your USDT wallet balance has been reserved.");
 } catch(error) {
  if(state.tradeAccountMode==="demo"&&String(error.message||"").includes("Demo outcome setting changed")){
   await loadQuickTrades(true);
   showToast("The Demo outcome changed. Review the updated setting before confirming again.");
   return;
  }
  showToast(error.message||"The trade could not be started.");
  if(button){button.disabled=false;button.textContent="Confirm trade";}
 }
}
async function updateTradeCountdown(){
 const t=state.activeTrade;if(!t)return;
 const remaining=Math.max(0,Math.ceil((Date.parse(t.expiresAt)-Date.now())/1000));
 const output=document.querySelector("#tradeCountdown");if(output)output.textContent=remaining+"s";
 if(remaining===0&&t.status==="active")void loadQuickTrades(true);
}
function marketRows(){
 const q=state.search.trim().toLowerCase()
 return state.markets.filter(m=>(state.marketFilter==='All assets'||m.category===state.marketFilter)&&(!q||`${m.name} ${m.base} ${m.category}`.toLowerCase().includes(q)))
}
function marketTable(limit=Infinity){
 const rows=marketRows().slice(0,limit)
 if(!rows.length)return '<div class="empty-state"><span class="empty-icon">⌕</span><strong>Explore available markets</strong><p>Try another asset name or symbol.</p></div>'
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
 if(!rows.length)return '<div class="empty-state"><span class="empty-icon">⌕</span><strong>Explore available coins</strong><p>Try another name, symbol or category.</p></div>';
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
 deposit:['Deposit','Select a coin and network. Check details before sending.', field('Asset','homeDepositAsset',select('homeDepositAsset',coins))+field('Network','homeDepositNetwork',select('homeDepositNetwork',network))+'<div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong id="homeSharedDepositAddress">Loading verified address…</strong><button class="button button-quiet wallet-copy-address" type="button" id="homeCopyDepositAddress" disabled>Copy address</button><small id="homeDepositAddressNote">Only send the selected asset on the matching network.</small></div><div class="wallet-deposit-qr" id="homeDepositQrPanel" hidden><span>SCAN TO DEPOSIT</span><img id="homeDepositQrImage" alt="Deposit address QR code" width="200" height="200" loading="lazy"><small>Confirm the selected asset and network before sending.</small></div>'+field('Expected amount','homeDepositAmount',amount('homeDepositAmount'))],
 withdraw:['Withdraw','Withdraw to a verified wallet address.',field('Asset','homeWithdrawAsset',select('homeWithdrawAsset',coins))+field('Network','homeWithdrawNetwork',select('homeWithdrawNetwork',network))+field('Destination address','homeWithdrawAddress',input('homeWithdrawAddress','Paste your wallet address'))+field('Amount','homeWithdrawAmount',amount('homeWithdrawAmount'))],
 'buy-crypto':['Buy Crypto','Buy with USDT or USDC.',field('Buy asset','homeBuyCryptoAsset',select('homeBuyCryptoAsset',coins.filter(x=>!['USDT','USDC'].includes(x[0]))))+field('Pay with','homeBuyCryptoPay',select('homeBuyCryptoPay',[['USDT','USDT'],['USDC','USDC']]))+field('Purchase amount','homeBuyCryptoAmount',amount('homeBuyCryptoAmount'))],
 'sell-crypto':['Sell Crypto','Sell for USDT or USDC.',field('Sell asset','homeSellCryptoAsset',select('homeSellCryptoAsset',coins.filter(x=>!['USDT','USDC'].includes(x[0]))))+field('Receive in','homeSellCryptoReceive',select('homeSellCryptoReceive',[['USDT','USDT'],['USDC','USDC']]))+field('Sale amount','homeSellCryptoAmount',amount('homeSellCryptoAmount'))],
 'buy-gold':['Buy Gold','Buy a supported gold asset.',field('Gold asset','homeBuyGoldAsset',select('homeBuyGoldAsset',[['PAXG','PAXG · PAX Gold'],['XAUT','XAUT · Tether Gold']]))+field('Pay with','homeBuyGoldPay',select('homeBuyGoldPay',[['USDT','USDT'],['USDC','USDC']]))+field('Purchase amount','homeBuyGoldAmount',amount('homeBuyGoldAmount'))],
 'sell-gold':['Sell Gold','Sell a supported gold asset.',field('Gold asset','homeSellGoldAsset',select('homeSellGoldAsset',[['PAXG','PAXG · PAX Gold'],['XAUT','XAUT · Tether Gold']]))+field('Receive in','homeSellGoldReceive',select('homeSellGoldReceive',[['USDT','USDT'],['USDC','USDC']]))+field('Sale amount','homeSellGoldAmount',amount('homeSellGoldAmount'))],
 convert:['Convert','Choose assets and amount.',field('From asset','homeConvertFrom',select('homeConvertFrom',coins))+field('To asset','homeConvertTo',select('homeConvertTo',coins.filter(x=>x[0]!=='USDT')))+field('Amount','homeConvertAmount',amount('homeConvertAmount'))],
 history:['Transaction history','Transaction records will appear here when available.','<div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div><div class="wallet-history-empty">Your transaction history will appear here.</div>']
 };
 const cfg=configs[action];if(!cfg)return '';
 const isHistory=action==='history';
 const liveConversion=['buy-crypto','sell-crypto','buy-gold','sell-gold'].includes(action);
  const actionNote=liveConversion?'Prices are checked on the server. Confirmation updates your BIBYT wallet ledger.':'';
  return '<section class="home-action-workspace wallet-panel" id="homeActionWorkspace"><div class="wallet-panel-heading"><div><span class="eyebrow">HOME · ACTION</span><h2>'+cfg[0]+'</h2></div><button class="button button-quiet" data-home-action-close>Back to quick actions</button></div><p class="wallet-helper">'+cfg[1]+'</p><div class="home-action-fields">'+cfg[2]+'</div>'+(isHistory?'':'<button class="button button-primary wallet-submit wallet-submit-'+action+'" type="button" data-service-preview="'+action+'">Continue</button><p class="wallet-security-note" id="homeActionMessage" role="status">'+actionNote+'</p>')+'</section>';
}
async function loadActivityHistory(){
 const mount=document.querySelector('#activityColumns');
 const count=document.querySelector('#activityCount');
 if(!mount||state.page!=='activity')return;
 if(!state.user){mount.innerHTML='<p class="wallet-helper">Log in to view your account activity.</p>';return}
 mount.innerHTML='<p class="wallet-helper">Loading your account activity…</p>';
 try{
  const token=await state.user.getIdToken();
  const response=await fetch(ADMIN_API_URL+'/wallet/account',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.success!==true)throw new Error(result.error||'Please refresh to load your transaction history.');
  const ledger=Array.isArray(result.transactions)?result.transactions:[];
  const requests=Array.isArray(result.requests)?result.requests:[];
  const pending=requests.filter(item=>!['approved','completed'].includes(String(item.status||'').toLowerCase())||!ledger.some(entry=>entry.requestId===item.id));
  const activity=[...ledger.map(item=>({...item,displayStatus:item.status||'completed'})),...pending.map(item=>({...item,displayStatus:item.status||'pending'}))].sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))).slice(0,50);
  if(count)count.textContent=activity.length+' records';
  if(!activity.length){mount.innerHTML='<div class="wallet-history-empty">Your transaction history will appear here.</div>';return}
  const dateText=item=>item.createdAt?new Date(item.createdAt).toLocaleString():'—';
  const amountText=item=>Number.isFinite(Number(item.signedAmount))?(Number(item.signedAmount)>0?'+':'')+money(Number(item.signedAmount),6):money(Number(item.amount)||0,6);
  const displayType=item=>{const raw=String(item.type||item.requestType||'wallet').trim().toLowerCase().replace(/[ -]+/g,'_');return raw==='admin_credit'?'deposit':raw.replace(/_/g,' ')};
  const columns=[['TYPE',item=>escapeHtml(displayType(item))],['ASSET',item=>escapeHtml(item.asset||'—')],['AMOUNT',item=>escapeHtml(amountText(item))],['STATUS',item=>escapeHtml(item.displayStatus||'pending')],['DATE',item=>escapeHtml(dateText(item))]];
  mount.innerHTML='<div class="activity-columns">'+columns.map(([label,value])=>'<section class="activity-column"><h2>'+label+'</h2><div class="activity-column-list">'+activity.map(item=>'<div class="activity-cell">'+value(item)+'</div>').join('')+'</div></section>').join('')+'</div>';
 }catch(error){mount.innerHTML='<p class="wallet-helper">'+escapeHtml(error.message)+'</p>';}
}
function safeRender(){
 if(document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')){
  state.renderPending=true;
  return;
 }
 state.renderPending=false;
 render();
}
function syncNotificationUI(){
 const unreadCount=state.notifications.filter(n=>n.read!==true).length;
 const bell=document.querySelector('.notification-bell');
 if(bell){
  bell.classList.toggle('has-unread',unreadCount>0);
  bell.setAttribute('aria-label',unreadCount?unreadCount+' unread notifications':'Notifications');
  const count=bell.querySelector('.notification-count');
  if(count)count.textContent=unreadCount>99?'99+':unreadCount||'';
 }
 if(state.page==='notifications'&&!document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')){
  const drawer=document.querySelector('#page-notifications .notification-drawer');
  if(drawer)drawer.innerHTML=state.notifications.length?state.notifications.map(n=>'<article class="notification-row"><div><strong>'+escapeHtml(n.title||'Account update')+'</strong><small>'+escapeHtml(n.body||n.message||'')+(n.createdAt?.toDate?' · '+n.createdAt.toDate().toLocaleString():'')+'</small></div>'+(n.read?'<span class="account-status">Read</span>':'<button class="button button-outline" data-mark-notification="'+escapeHtml(n.id)+'">Mark read</button>')+'</article>').join(''):'<p class="account-note">No notifications yet.</p>';
  drawer?.querySelectorAll('[data-mark-notification]').forEach(button=>button.addEventListener('click',async()=>{try{await markMyNotificationRead(button.dataset.markNotification);state.notifications=await loadMyNotifications();syncNotificationUI()}catch(error){showToast(error.message||'Could not update notification.')}}));
 }
 const unread=document.querySelector('#page-notifications .account-status');
 if(unread)unread.textContent=unreadCount+' unread';
}
document.addEventListener('focusout',()=>setTimeout(()=>{if(state.renderPending&&!document.activeElement?.matches('input,textarea,select,[contenteditable="true"]'))safeRender()},0));
function render(){
 const cards=featured.map(f=>state.markets.find(m=>m.base===f.base)).filter(Boolean)
 const current=getAsset(state.selectedAsset)
 const price=current?.price
 const amount=Number(state.amount)
 const estimate=Number.isFinite(price)&&price>0&&Number.isFinite(amount)&&amount>0?amount/price:null
 const investmentAmount=Number(state.investmentAmount)
 const investmentTier=getInvestmentTier(investmentAmount)
 const investmentEstimate=investmentTier?investmentAmount*investmentTier.rate/100:null
 const unreadCount=state.notifications.filter(n=>n.read!==true).length
 const headerProfile=state.profile||{};
 const headerName=String(headerProfile.displayName||state.user?.displayName||state.user?.email?.split('@')[0]||'BIBYT User').trim();
 const headerPhoto=Object.prototype.hasOwnProperty.call(headerProfile,'photoURL')?String(headerProfile.photoURL||''):String(state.user?.photoURL||'');
 const headerInitials=headerName.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase()||'B';
 app.innerHTML=`
 <div class="app-shell ${state.user?'authenticated-mode':'visitor-mode'}">
  <header class="topbar">
   <a class="brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a>
   <div class="history-nav" role="group" aria-label="Page history">
    <button class="history-nav-button" id="historyBack" type="button" aria-label="Go back" title="Go back">‹ <span>Back</span></button>
    <button class="history-nav-button" id="historyForward" type="button" aria-label="Go forward" title="Go forward"><span>Forward</span> ›</button>
   </div>
   ${state.user?`<button class="mobile-menu-toggle" id="mobileMenuToggle" aria-label="Toggle navigation">☰</button>`:'' }
   <nav class="main-nav ${state.mobileMenu?'open':''}" aria-label="Main navigation">${navItems.map(n=>`<button class="nav-link ${state.page===n.id?'active':''}" data-page="${n.id}" aria-label="${n.label}"><span class="nav-folder"><span class="nav-folder-symbol"><span class="mobile-nav-icon" aria-hidden="true">${n.icon}</span></span><span class="mobile-nav-label">${n.label}</span></span></button>`).join('')}</nav>
   <div class="top-actions">${state.user?`<button type="button" class="bibyt-header-identity" data-page="profile" aria-label="Open your profile"><span class="bibyt-header-avatar"><img src="${escapeHtml(headerPhoto)}" alt="" ${headerPhoto?"":"hidden"} onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span ${headerPhoto?"hidden":""}>${escapeHtml(headerInitials)}</span></span><span class="bibyt-header-greeting"><small>WELCOME BACK</small><strong>${escapeHtml(headerName)}</strong></span></button>`:""}<button class="icon-button" id="themeToggle" aria-label="Toggle theme">◐</button>${state.user?`<button class="icon-button account-dashboard-button" type="button" data-page="profile" aria-label="Open Account" title="Account">👤 <span>Account</span></button><button class="icon-button notification-bell ${unreadCount?'has-unread':''}" data-action="notifications" aria-label="${unreadCount?unreadCount+' unread notifications':'Notifications'}">🔔<span class="notification-count">${unreadCount>99?'99+':unreadCount||''}</span></button>`:`<button class="button button-quiet" data-action="login">Log in</button><button class="button button-primary" data-action="signup">Sign up <span>↗</span></button>`}</div>
  </header>
  <main>
   ${state.user&&!state.isAdmin&&state.kycStatus!=='approved'?'<section class="bibyt-identity-alert" role="status" aria-live="polite"><span class="bibyt-identity-alert-icon" aria-hidden="true">!</span><div class="bibyt-identity-alert-copy"><strong>VERIFY YOUR IDENTITY</strong><p>Your identity verification is not complete. Verify your identity to keep your account information up to date.</p></div><button class="button button-primary bibyt-identity-alert-action" type="button" data-page="profile">Verify Identity <span aria-hidden="true">→</span></button></section>':''}
   <section class="page-section ${state.page==='home'||(!state.user&&['trade','wallet','activity','profile','admin'].includes(state.page))?'visible':''}" id="page-home">
    <div class="hero-section"><div class="hero-copy"><div class="eyebrow"><span class="live-dot"></span> DIGITAL ASSET MARKETS</div><h1>Discover markets.<br><span>Invest with clarity.</span></h1><p class="hero-description">${state.user?'Track crypto and gold prices, fund your account and explore trading opportunities in one clear workspace.':'Track crypto and gold prices, compare market movements and explore BIBYT before creating an account.'}</p>${state.user?'<div class="hero-actions"><button class="button button-primary button-large home-add-funds" data-home-action="deposit">＋ Add funds</button><button class="button button-outline button-large home-start-trading" data-page="trade">Start trading <span>→</span></button></div>':'<div class="hero-actions"><button class="button button-outline button-large" data-page="markets">Explore markets <span>→</span></button></div>'}<div class="hero-note"><span class="shield-icon">◇</span> Market insights for informed decisions. Trading involves risk.</div></div></div>
    <section class="home-quick-section ${state.user?'':'visitor-quick-hidden'}"><div class="home-quick-heading"><div><div class="eyebrow">QUICK ACTIONS</div><h2>Manage your assets</h2><p>Access funding, trading tools and account activity.</p></div><button class="text-link" data-page="markets">Explore all markets →</button></div><div class="home-quick-grid home-primary-actions"><button class="home-quick-card" data-home-action="deposit"><span class="home-quick-icon">↓</span><strong>Deposit</strong><small>Add funds to your wallet</small></button><button class="home-quick-card" data-home-action="withdraw"><span class="home-quick-icon">↑</span><strong>Withdraw</strong><small>Withdraw your assets</small></button><button class="home-quick-card" data-page="markets"><span class="home-quick-icon">▥</span><strong>Markets</strong><small>Explore crypto prices</small></button><button class="home-quick-card" data-open-support><span class="home-quick-icon">♧</span><strong>Support</strong><small>We are here to help</small></button></div><details class="home-more"><summary><span class="home-more-symbol">⠿</span><span><strong>More</strong><small>Wallet services and account tools</small></span><span class="home-more-chevron">⌄</span></summary><div class="home-more-grid">
<button class="home-quick-card" data-home-action="deposit"><span class="home-quick-icon">↓</span><strong>Deposit</strong><small>Choose coin, network and amount</small><b>Open deposit ↗</b></button>
<button class="home-quick-card" data-home-action="withdraw"><span class="home-quick-icon">↑</span><strong>Withdraw</strong><small>Choose coin, network and destination</small><b>Open withdrawal ↗</b></button>
<button class="home-quick-card" data-home-action="buy-crypto"><span class="home-quick-icon">₿</span><strong>Buy Crypto</strong><small>Choose asset and amount</small><b>Buy</b></button>
<button class="home-quick-card" data-home-action="buy-gold"><span class="home-quick-icon">Au</span><strong>Buy Gold</strong><small>Choose gold asset and amount</small><b>Buy gold ↗</b></button>
<button class="home-quick-card" data-home-action="sell-crypto"><span class="home-quick-icon">↗</span><strong>Sell Crypto</strong><small>Choose asset and amount</small><b>Sell</b></button>
<button class="home-quick-card" data-home-action="sell-gold"><span class="home-quick-icon">Au</span><strong>Sell Gold</strong><small>Choose gold asset and sale amount</small><b>Sell gold ↗</b></button>
<button class="home-quick-card" data-home-action="convert"><span class="home-quick-icon">⇄</span><strong>Convert</strong><small>Swap assets</small><b>Convert</b></button>
<button class="home-quick-card" data-page="activity"><span class="home-quick-icon">▤</span><strong>Activity</strong><small>Review account activity</small><b>View activity ↗</b></button>
<button class="home-quick-card" data-page="markets"><span class="home-quick-icon">⌁</span><strong>Markets</strong><small>Crypto and gold prices</small><b>Open markets ↗</b></button>
<button class="home-quick-card" data-page="wallet"><span class="home-quick-icon">◈</span><strong>Wallet</strong><small>Balances and wallet services</small><b>Open wallet ↗</b></button>
</div></details>${state.homeAction?renderHomeAction(state.homeAction):''}</section>
    <section class="home-market-panel"><div class="home-market-heading"><div><div class="eyebrow">MARKET MOVERS</div><h2>Hot markets</h2><p>Follow live prices and daily market changes.</p></div><span class="market-live-tag"><span class="live-dot"></span> LIVE DATA</span></div><div class="hot-coins-strip"><div class="hot-coins-track" id="hotCoinsTrack">Loading market movers…</div></div></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">MARKET SNAPSHOT</div><h2>Markets at a glance</h2><p>Public market prices, refreshed automatically.</p></div><button class="text-link" data-page="markets">View all markets →</button></div><div class="asset-card-grid">${cards.length?cards.slice(0,4).map(assetCard).join(''):'<div class="loading-card">Connecting to public market data…</div>'}</div><div class="data-footnote"><span class="live-dot"></span><span>${statusText()}</span><span class="footnote-spacer"></span><span>Live market insights · Trade responsibly</span></div></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">THE BIBYT EXPERIENCE</div><h2>Markets, tools and insight</h2><p>Explore the platform before creating an account.</p></div></div><div class="feature-grid"><article class="feature-card"><span class="feature-icon blue">⌁</span><h3>Market discovery</h3><p>Compare crypto assets and gold with clear pricing and market movement.</p><button class="text-link" data-page="markets">Explore markets →</button></article><article class="feature-card"><span class="feature-icon violet">◷</span><h3>Trading workspace</h3><p>Review charts, market depth and risk information.</p><button class="text-link" data-page="trade">Explore trading →</button></article></div></section>
   </section>
   <section class="page-section ${state.page==='markets'?'visible':''}" id="page-markets"><div class="page-heading"><div><div class="eyebrow">DISCOVER DIGITAL ASSETS</div><h1>Markets</h1><p>Follow cryptocurrency markets and gold in one place.</p></div><div class="market-live-status"><span class="live-dot"></span><span>${statusText()}</span></div></div><div class="market-toolbar"><div class="filter-tabs">${['All assets','Crypto','Gold'].map(f=>`<button class="filter-tab ${state.marketFilter===f?'selected':''}" data-filter="${f}">${f}</button>`).join('')}</div><label class="search-box"><span>⌕</span><input id="marketSearch" value="${escapeHtml(state.search)}" placeholder="Search assets" aria-label="Search assets"><kbd>/</kbd></label></div><div class="market-table-wrap"><div class="market-table-head"><span>#</span><span>Asset</span><span>Last price</span><span>24h change</span><span>24h volume</span><span></span></div><div id="marketRows">${marketTable()}</div></div><section class="gold-quote-panel"><div class="gold-quote-heading"><div><div class="eyebrow">PRECIOUS METALS</div><h2>Gold market · XAU</h2><p>Indicative spot price per troy ounce and gram.</p></div><span class="gold-live-tag">SPOT REFERENCE</span></div><div class="gold-pair-grid">${['USD','EUR','GBP'].map(q=>{const a=state.markets.find(m=>m.base==='XAU'+q);const v=a?.price;return '<button class="gold-pair-card" data-chart="XAU'+q+'"><span class="gold-pair-label">XAU / '+q+'</span><strong>'+(v?' '+q+' '+money(v,2):'—')+'</strong><small>Per troy ounce</small><b>'+(v?q+' '+money(v/31.1034768,2):'—')+' / gram</b><em>Open gold chart ↗</em></button>'}).join('')}</div><p class="table-disclaimer">Gold values are indicative. Currency conversions use a separate reference FX feed; rates and market availability may be delayed.</p></section><p class="table-disclaimer">Market prices are indicative and may update with delays. Confirm current quotes with your trading venue before placing an order.</p></section>
   <section class="page-section ${state.page==='trade'&&state.user?'visible':''}" id="page-trade">
    <div class="page-heading"><div><div class="eyebrow">BIBYT TRADE WORKSPACE</div><h1>Trade</h1><p>Choose an asset, select Buy or Sell, and confirm to start your timed trade.</p></div></div>

    <div class="trade-layout bibyt-trade-stack">
     <div class="trade-main">
      <div class="trade-marketbar"><label for="tradeAsset">Market</label><select id="tradeAsset">${state.markets.map(m=>'<option value="'+m.base+'" '+(state.selectedAsset===m.base?'selected':'')+'>'+m.base+(m.quote?'/'+m.quote:'/USDT')+'</option>').join('')}</select><strong>${price?(current?.quote||'USD')+' '+money(price,price<1?5:2):'Price loading'}</strong></div>
      <div class="bibyt-trade-market-data">
       <article class="customer-orders-card bibyt-trade-chart-card"><div class="customer-orders-head"><div><span class="eyebrow">LIVE MARKET CHART</span><h3>${escapeHtml(state.selectedAsset)} price chart</h3></div><span class="customer-orders-tag">${statusText()}</span></div><div id="tradeChartFrame" class="bibyt-trade-chart-frame"><p class="orderbook-message">Loading live chart…</p></div></article>
       <article class="customer-orders-card bibyt-trade-book-card"><div class="customer-orders-head"><div><span class="eyebrow">MARKET DEPTH</span><h3>Order book</h3></div><span class="customer-orders-tag">Live market</span></div><div class="orderbook-head-row"><span>PRICE</span><span>AMOUNT</span><span>TOTAL</span></div><div class="orderbook-side-label asks-label">Sell orders</div><div id="orderBookAsks" class="orderbook-rows"><p class="orderbook-message">Loading sell orders…</p></div><div class="orderbook-mid-row"><strong id="orderBookMid">—</strong><span id="orderBookSpread">Spread —</span></div><div class="orderbook-side-label bids-label">Buy orders</div><div id="orderBookBids" class="orderbook-rows"><p class="orderbook-message">Loading buy orders…</p></div><p class="customer-orders-status" id="orderBookStatus">Live public market depth.</p></article>
      </div>
     </div>
     <div class="bibyt-trade-ticket-wrap">${renderTradeOrderPanel(current,price,estimate)}</div>
    </div>
   </section>
   <section class="page-section ${state.page==='profile'&&state.user?'visible':''}" id="page-profile"><div class="page-heading"><div><div class="eyebrow">ACCOUNT</div><h1>Account</h1><p>Manage your profile, identity verification, preferences and security.</p></div></div><div id="profileWorkspace"></div></section>
   <section class="page-section ${state.page==='notifications'&&state.user?'visible':''}" id="page-notifications"><div class="page-heading"><div><div class="eyebrow">ACCOUNT INBOX</div><h1>Notifications</h1><p>Your account updates and received funds.</p></div><span class="account-status">${unreadCount} unread</span></div><div class="notification-drawer">${state.notifications.length?state.notifications.map(n=>`<article class="notification-row"><div><strong>${escapeHtml(n.title||'Account update')}</strong><small>${escapeHtml(n.body||n.message||'')}${n.createdAt?.toDate?' · '+n.createdAt.toDate().toLocaleString():''}</small></div>${n.read?'<span class="account-status">Read</span>':`<button class="button button-outline" data-mark-notification="${escapeHtml(n.id)}">Mark read</button>`}</article>`).join(''):'<p class="account-note">No notifications yet.</p>'}</div></section>
   <section class="page-section ${state.page==='wallet'&&state.user?'visible':''}" id="page-wallet"><div class="page-heading"><div><div class="eyebrow">PRIVATE ACCOUNT AREA</div><h1>Wallet</h1><p>Manage your assets and review wallet services from one secure workspace.</p></div></div>${renderWalletView()}</section>
   <section class="page-section ${state.page==='activity'&&state.user?'visible':''}" id="page-activity"><div class="page-heading"><div><div class="eyebrow">ACCOUNT RECORDS</div><h1>Activity</h1><p>Review your deposits, withdrawals and account transactions.</p></div><span class="wallet-asset-count" id="activityCount">—</span></div><section class="wallet-panel activity-panel"><div id="activityColumns"><p class="wallet-helper">Loading your account activity…</p></div></section></section>
   ${renderDepositView(state.page==='deposit'&&state.user)}
   ${renderWithdrawView(state.page==='withdraw'&&state.user)}
   <section class="page-section ${state.page==='explore'?'visible':''}" id="page-explore">
    <div class="page-heading"><div><div class="eyebrow">BIBYT MARKET EXPLORER</div><h1>Crypto &amp; Gold Explorer</h1><p>Explore crypto, stablecoins and gold-backed assets. Compare USDT prices and 24-hour market movement.</p></div><span class="market-live-status"><span class="live-dot"></span>${statusText()}</span></div>
    <div class="browser-discovery-panel"><div class="browser-search-row"><label class="search-box browser-search-box"><span>⌕</span><input id="browserSearch" value="${escapeHtml(state.browserSearch)}" placeholder="Search by coin name or symbol (e.g. Bitcoin, BTC)" aria-label="Search coins"><button type="button" id="clearBrowserSearch" class="browser-clear-search" ${state.browserSearch?'':'hidden'}>Clear</button></label><span class="browser-result-count">${browserRows().length} assets</span></div>
    <div class="browser-category-tabs">${['All assets','Crypto','Stablecoins','Gold','DeFi','Layer 1','Layer 2','Meme','Gaming & Metaverse','Other crypto'].map(f=>`<button class="filter-tab ${state.browserFilter===f?'selected':''}" data-browser-filter="${f}">${f}</button>`).join('')}</div>
    <div class="browser-coin-list-head"><span>ASSET</span><span>LAST PRICE</span><span>24H CHANGE</span><span>WATCHLIST</span></div><div id="browserCoinRows">${browserCoinList()}</div></div>
    <div class="browser-secondary-grid"><article class="workspace-panel"><div class="eyebrow">YOUR WATCHLIST</div><h2>Saved coins</h2><p>Keep an eye on the assets you follow. Use the Watchlist button beside any coin to add or remove it.</p><div class="workspace-points"><span>Quick access</span><span>Personal selection</span><span>Market tracking</span></div></article><article class="workspace-panel"><div class="eyebrow">BLOCKCHAIN TOOLS</div><h2>Network explorer</h2><p>Search a transaction ID, wallet address or block number on the relevant network explorer. Never enter a recovery phrase or private key.</p><div class="workspace-points"><span>Transaction lookup</span><span>Wallet address lookup</span><span>Block lookup</span></div><p class="browser-tool-note">Network-specific explorer links and verified on-chain results can be connected in a later step.</p></article></div>
   </section>
    ${renderInfoPages(state)}
  </main>
  <section class="page-section ${state.page==='admin'&&state.isAdmin?'visible':''}" id="page-admin">${state.isAdmin?renderAdminView(state.user,state.adminTab):''}</section>
  ${state.page==='admin'&&state.isAdmin?'':state.page==='home'?`<footer class="site-footer bibyt-official-footer"><div class="bibyt-footer-top"><div class="footer-main"><a class="brand footer-brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a><p>Discover digital-asset markets and manage your account with BIBYT Exchange.</p><span class="bibyt-footer-tagline">TRADE WITH CLARITY. STAY IN CONTROL.</span></div><div class="bibyt-footer-column"><strong>Explore</strong><a href="#markets" data-page="markets">Markets</a><a href="#trade" data-page="trade">Trade</a><a href="#wallet" data-page="wallet">Wallet</a><a href="#explore" data-page="explore">Market tools</a></div><div class="bibyt-footer-column"><strong>Company</strong><a href="#about" data-page="about">About BIBYT</a><a href="#about" data-page="about">Our approach</a><a href="#contact" data-page="contact">Contact us</a></div><div class="bibyt-footer-column"><strong>Help &amp; Support</strong><a href="#faqs" data-page="faqs">Help Center &amp; FAQs</a><a href="#contact" data-page="contact">Contact BIBYT</a><button type="button" data-open-support>Open support chat</button><a class="footer-email-link" href="mailto:bibytofficialsupport@gmail.com">Email BIBYT Support</a></div><div class="bibyt-footer-connect"><div><strong>Connect with BIBYT</strong><p>Official social channels will be linked here as they are created.</p><div class="bibyt-social-placeholders" aria-label="Social media channels coming soon"><span title="YouTube">▶</span><span title="Facebook">f</span><span title="X">𝕏</span><a href="https://t.me/BIBYTOfficial" title="BIBYT Official on Telegram" aria-label="BIBYT Official on Telegram" target="_blank" rel="noopener noreferrer">➤</a><span title="LinkedIn">in</span></div></div><div class="bibyt-footer-support"><strong>Need help?</strong><span>Use in-app support for account and platform questions.</span><button type="button" data-open-support>Open BIBYT Support ↗</button><a class="footer-email-link" href="mailto:bibytofficialsupport@gmail.com">Email support</a></div></div></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} BIBYT Exchange. All rights reserved.</span><span>Digital asset prices can fluctuate.</span></div></footer>`:`<footer class="site-footer bibyt-compact-footer"><span>© ${new Date().getFullYear()} BIBYT Exchange</span><nav aria-label="Footer links"><a href="#faqs" data-page="faqs">Help &amp; Support</a><a href="#contact" data-page="contact">Contact</a></nav></footer>`}
 </div>
 <div class="chart-modal" id="chartModal" aria-hidden="true"><div class="chart-backdrop" data-close-chart></div><div class="chart-dialog"><div class="chart-dialog-head"><div><span class="eyebrow">MARKET CHART</span><h2 id="chartTitle">Asset chart</h2></div><button class="icon-button" data-close-chart>✕</button></div><div id="chartMarketSnapshot" class="chart-market-snapshot"></div><div id="chartMount" class="chart-mount"></div><div class="chart-action-row"><p class="chart-note">Public market chart and 24-hour movement. This is market information, not a trading recommendation.</p><button type="button" class="button button-primary" id="chartBuyCoin">Buy Coin</button></div></div></div><div class="visitor-welcome" id="visitorWelcome"><div class="welcome-backdrop"></div><div class="welcome-card"><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow">WELCOME TO BIBYT</div><h2>Your market journey<br><span>starts here.</span></h2><p>Sign in or create an account for your personal BIBYT experience. Or continue as a visitor to explore public cryptocurrency and gold markets.</p><div class="welcome-actions"><button class="button button-primary" id="welcomeLogin">Log in</button><button class="button button-outline" id="welcomeSignup">Create account</button></div><button class="visitor-continue" id="welcomeGuest">Continue exploring markets ↗</button><div class="welcome-safe">Private account information stays protected.</div></div></div><button class="support-launcher ${state.page==='home'?'support-home-visible':''}" id="supportLauncher" type="button" aria-label="Open BIBYT support" title="BIBYT Support"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="12" width="4" height="7" rx="2"/><rect x="17" y="12" width="4" height="7" rx="2"/><path d="M17 19a5 5 0 0 1-5 3h-1"/></svg><span class="support-unread-count" id="supportUnreadCount" hidden></span></button><section class="support-panel" id="supportPanel" aria-label="BIBYT Support chat"><div class="support-head"><strong>BIBYT Support</strong><button id="supportClose" type="button" aria-label="Close support">×</button></div><div class="support-mode-switch" style="display:flex;gap:8px;padding:10px 14px;border-bottom:1px solid rgba(140,160,180,.18)"><button id="supportAiMode" type="button" class="support-mode-button active" style="flex:1;padding:9px 10px;border:1px solid rgba(140,160,180,.35);border-radius:9px;background:rgba(40,190,120,.14);color:inherit">AI Support</button><button id="supportAgentMode" type="button" class="support-mode-button" style="flex:1;padding:9px 10px;border:1px solid rgba(140,160,180,.35);border-radius:9px;background:transparent;color:inherit">Talk to an agent</button></div><details class="support-faq"><summary>Common topics</summary><div class="support-faq-list"><button type="button" data-faq="I need help with a withdrawal. Please explain the withdrawal steps, supported network, fees and current status.">Withdraw</button><button type="button" data-faq="I need help making a deposit. Please explain how to choose the correct network and check my deposit status.">Deposit</button><button type="button" data-faq="I need help with KYC identity verification, required documents and my verification status.">KYC</button><button type="button" data-faq="I need help with registration or creating my BIBYT account.">Registration</button></div></details><div class="support-chat" id="supportChat" aria-live="polite"><p class="bot-message">Welcome to BIBYT Support. Ask our AI assistant questions about BIBYT before creating an account. To start a private conversation with our support team, log in or create an account.</p></div><form class="support-compose" id="supportForm"><button type="button" class="support-emoji-trigger" data-emoji-trigger aria-label="Choose emoji">😊</button><button type="button" class="support-attachment-trigger" ${state.user?'':'hidden'} data-support-attach aria-label="Attach a file" title="Attach a file">📎</button><input type="file" id="supportFileInput" accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,text/plain" hidden><input id="supportInput" maxlength="4000" autocomplete="off" placeholder="Ask BIBYT Support…" aria-label="Your support question" required><button type="submit" aria-label="Send message">↑</button><div class="support-emoji-picker" data-emoji-picker hidden><button type="button" data-emoji="😀">😀</button><button type="button" data-emoji="😊">😊</button><button type="button" data-emoji="😍">😍</button><button type="button" data-emoji="🙏">🙏</button><button type="button" data-emoji="👍">👍</button><button type="button" data-emoji="❤️">❤️</button><button type="button" data-emoji="🎉">🎉</button><button type="button" data-emoji="🚀">🚀</button><button type="button" data-emoji="✅">✅</button></div></form><small class="support-disclaimer">Never share passwords, one-time codes, private keys or recovery phrases.</small></section><div class="auth-modal" id="authModal" aria-hidden="true"><div class="auth-backdrop" data-close-auth></div><form class="auth-card" id="authForm" novalidate><button type="button" class="auth-close" data-close-auth aria-label="Close">×</button><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow" id="authEyebrow">SECURE ACCOUNT ACCESS</div><h2 id="authTitle">Create your BIBYT account</h2><p id="authDescription">Create an account to access your private BIBYT area.</p><div id="authNameFields" class="auth-name-grid"><div><label class="auth-label" for="authFirstName">First name</label><input id="authFirstName" class="auth-input" type="text" autocomplete="given-name" maxlength="60" placeholder="First name"></div><div><label class="auth-label" for="authLastName">Last name</label><input id="authLastName" class="auth-input" type="text" autocomplete="family-name" maxlength="60" placeholder="Last name"></div></div><label class="auth-label" for="authEmail" id="authContactLabel">Email address or phone number</label><input id="authEmail" class="auth-input" type="text" autocomplete="username" required placeholder="name@example.com or +country code"><div id="authPasswordGroup"><label class="auth-label" for="authPassword">Password</label><div class="auth-password-wrap"><input id="authPassword" class="auth-input" type="password" autocomplete="new-password" minlength="8" placeholder="At least 8 characters"><button type="button" id="authPasswordToggle" class="auth-password-toggle" aria-label="Show password" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></div><p class="auth-field-hint" id="authPasswordHint">Use at least 8 characters.</p></div><div id="authReferralGroup"><label class="auth-label" for="authReferral">Referral code <span>(Optional)</span></label><input id="authReferral" class="auth-input" type="text" maxlength="40" autocomplete="off" placeholder="Enter referral code"></div><div id="authPhoneCodeGroup" hidden><label class="auth-label" for="authPhoneCode">Verification code</label><input id="authPhoneCode" class="auth-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="Enter SMS code"></div><div id="recaptcha-container"></div><p class="auth-error" id="authError" role="alert"></p><button class="button button-primary auth-submit" id="authSubmit" type="submit">Create account</button><div class="auth-divider"><span>or</span></div><button type="button" class="auth-google" id="authGoogle"><span class="google-g">G</span><span id="authGoogleLabel">Register with Google</span></button><button class="auth-switch" id="authSwitch" type="button">Already have an account? Log in</button><p class="auth-privacy">Your account is protected by Firebase Authentication. Never share your password.</p></form></div><div class="toast" id="toast" role="status" aria-live="polite"></div>`
 const profileMount=document.querySelector('#profileWorkspace')
 if(profileMount)profileMount.innerHTML=renderProfileWorkspace({user:state.user,profile:state.profile||{}})
 bindProfileWorkspace({
  requireKyc: false,
  onSaved:async()=>{state.profile=await loadMyProfile();render()},
  onKycSubmitted:async()=>{state.kycSubmitted=true;state.kycStatus='pending';state.page='home';state.homeAction='';history.replaceState({page:'home'},'',location.pathname+'#home');render();showToast('Identity documents submitted. You can now explore BIBYT while verification is reviewed.')}
})
 bindEvents()
 if(state.page==='trade'){void loadTradeControls();void loadQuickTrades(false);loadTradeChart();void loadTradeOrderBook()}renderHotCoins()
}
function openAuth(mode){
 state.authMode=mode;const modal=document.querySelector('#authModal');if(!modal)return;
 const signup=mode==='signup';
 document.querySelector('#authTitle').textContent=signup?'Create your BIBYT account':'Welcome back';
 document.querySelector('#authDescription').textContent=signup?'Create an account to access your private BIBYT area.':'Log in to access your private account area.';
 document.querySelector('#authNameFields').hidden=!signup;document.querySelector('#authReferralGroup').hidden=!signup;
 document.querySelector('#authFirstName').required=signup;document.querySelector('#authLastName').required=signup;
 document.querySelector('#authReferral').value='';document.querySelector('#authPassword').autocomplete=signup?'new-password':'current-password';
 document.querySelector('#authPassword').required=true;document.querySelector('#authPasswordGroup').hidden=false;
 document.querySelector('#authPhoneCodeGroup').hidden=true;document.querySelector('#authPhoneCode').required=false;
 document.querySelector('#authGoogleLabel').textContent=signup?'Register with Google':'Continue with Google';
 document.querySelector('#authSwitch').textContent=signup?'Already have an account? Log in':'New to BIBYT? Create an account';
 document.querySelector('#authSubmit').textContent=signup?'Create account':'Log in';document.querySelector('#authError').textContent='';
 document.querySelector('#authEmail').value='';document.querySelector('#authPassword').value='';
 document.querySelector('#authPasswordToggle').setAttribute('aria-pressed','false');document.querySelector('#authPasswordToggle').setAttribute('aria-label','Show password');document.querySelector('#authPassword').type='password';
 modal.classList.add('open');modal.setAttribute('aria-hidden','false');updateAuthContactMode();
}
function updateAuthContactMode(){
 const value=document.querySelector('#authEmail').value.trim();
 const phone=state.authMode==='signup'&&/^\+?[0-9\s().-]{7,}$/.test(value)&&!value.includes('@');
 document.querySelector('#authPasswordGroup').hidden=phone;document.querySelector('#authPassword').required=!phone;
 document.querySelector('#authPasswordHint').textContent=phone?'Phone registration uses an SMS verification code instead of a password.':'Use at least 8 characters.';
 document.querySelector('#authContactLabel').textContent=state.authMode==='login'?'Email address':'Email address or phone number';
 document.querySelector('#authEmail').placeholder=state.authMode==='login'?'you@example.com':'name@example.com or +country code';
}
function bindEvents(){
 if(state.page==='activity')loadActivityHistory();
 const welcome=document.querySelector('#visitorWelcome'); if(state.showWelcome&&!state.user)welcome?.classList.add('open');
 const dismiss=()=>{state.showWelcome=false;welcome?.classList.remove('open');safeStorageSet('sessionStorage','bibyt-visitor-choice','guest')};
 const showAuth=openAuth;
 document.querySelectorAll('[data-close-auth]').forEach(b=>b.addEventListener('click',()=>{const m=document.querySelector('#authModal');m?.classList.remove('open');m?.setAttribute('aria-hidden','true')}));
 document.querySelector('#authSwitch')?.addEventListener('click',()=>showAuth(state.authMode==='login'?'signup':'login'));
  let phoneConfirmation=null;
  const authForm=document.querySelector('#authForm');
  document.querySelector('#authEmail')?.addEventListener('input',updateAuthContactMode);
  document.querySelector('#authPasswordToggle')?.addEventListener('click',()=>{const input=document.querySelector('#authPassword');const show=input.type==='password';input.type=show?'text':'password';document.querySelector('#authPasswordToggle').setAttribute('aria-label',show?'Hide password':'Show password');document.querySelector('#authPasswordToggle').setAttribute('aria-pressed',String(show))});
  document.querySelector('#authGoogle')?.addEventListener('click',async()=>{const button=document.querySelector('#authGoogle');const error=document.querySelector('#authError');button.disabled=true;error.textContent='';try{await signInWithGoogle();document.querySelector('#authModal').classList.remove('open');document.querySelector('#authModal').setAttribute('aria-hidden','true');dismiss();showToast('You are signed in securely with Google.')}catch(err){error.textContent=authErrorMessage(err)}finally{button.disabled=false}});
  authForm?.addEventListener('submit',async e=>{
   e.preventDefault();const contact=document.querySelector('#authEmail').value.trim();const password=document.querySelector('#authPassword').value;const error=document.querySelector('#authError');const submit=document.querySelector('#authSubmit');const signup=state.authMode==='signup';const phone=signup&&/^\+?[0-9\s().-]{7,}$/.test(contact)&&!contact.includes('@');
   const details={firstName:document.querySelector('#authFirstName').value.trim(),lastName:document.querySelector('#authLastName').value.trim(),referralCode:document.querySelector('#authReferral').value.trim()};
   error.textContent='';if(signup&&(!details.firstName||!details.lastName)){error.textContent='Please enter your first and last name.';return}
   if(signup&&phone&&!/^\+[1-9]\d{7,14}$/.test(contact.replace(/[\s().-]/g,''))){error.textContent='Enter your phone number with its country code, for example +14155552671.';return}
   if(signup&&!phone&&password.length<8){error.textContent='Please use a password with at least 8 characters.';return}
   submit.disabled=true;submit.textContent='Please wait…';
   try{await readyAuth;if(!signup)await loginWithEmail(contact,password);else if(phone){const group=document.querySelector('#authPhoneCodeGroup');if(!phoneConfirmation){phoneConfirmation=await startPhoneRegistration(contact.replace(/[\s().-]/g,''),'recaptcha-container');group.hidden=false;document.querySelector('#authPhoneCode').required=true;submit.textContent='Verify and create account';error.textContent='We sent an SMS verification code to your phone.';submit.disabled=false;return}await completePhoneRegistration(phoneConfirmation,document.querySelector('#authPhoneCode').value.trim(),details)}else await registerWithEmail(contact,password,details);
    const modal=document.querySelector('#authModal');modal.classList.remove('open');modal.setAttribute('aria-hidden','true');dismiss();showToast('Your BIBYT account is ready.');
   }catch(err){error.textContent=authErrorMessage(err)}finally{submit.disabled=false;if(phoneConfirmation&&signup)submit.textContent='Verify and create account';else submit.textContent=signup?'Create account':'Log in'}
  });
 document.querySelector('#welcomeGuest')?.addEventListener('click',dismiss);
 document.querySelector('#welcomeLogin')?.addEventListener('click',()=>{dismiss();showAuth('login')});
 document.querySelector('#welcomeSignup')?.addEventListener('click',()=>{dismiss();showAuth('signup')});
 document.querySelector('#supportLauncher')?.addEventListener('click',()=>{const panel=document.querySelector('#supportPanel');panel?.classList.toggle('open');const faq=document.querySelector('.support-faq');if(panel?.classList.contains('open')&&faq)faq.open=false;if(panel?.classList.contains('open')&&supportMode==='agent'){if(supportThreadId)startSupportLiveUpdates();else void loadAgentConversation();void refreshCustomerSupportUnread()}else if(!panel?.classList.contains('open'))stopSupportLiveUpdates()});
 document.querySelectorAll('[data-open-support]').forEach(button=>button.addEventListener('click',()=>{const panel=document.querySelector('#supportPanel');if(panel&&!panel.classList.contains('open'))document.querySelector('#supportLauncher')?.click();panel?.scrollIntoView({behavior:'smooth',block:'nearest'});}));
 document.querySelector('#supportAiMode')?.addEventListener('click',()=>{document.querySelector('.support-faq')?.removeAttribute('open');stopSupportLiveUpdates();supportMode='ai';supportThreadId=null;document.querySelector('#supportAiMode')?.classList.add('active');document.querySelector('#supportAgentMode')?.classList.remove('active');const chat=document.querySelector('#supportChat');if(chat)chat.innerHTML='<p class="bot-message">Hello! I am BIBYT AI Support. How can I help?</p>';document.querySelector('#supportInput').placeholder='Ask BIBYT Support…'});
 document.querySelector('#supportAgentMode')?.addEventListener('click',()=>{document.querySelector('.support-faq')?.removeAttribute('open');if(!state.user){openAuth('login');showToast('Log in to start a private support-agent conversation.');return}supportMode='agent';document.querySelector('#supportAgentMode')?.classList.add('active');document.querySelector('#supportAiMode')?.classList.remove('active');void loadAgentConversation()});
 document.querySelector('#supportClose')?.addEventListener('click',()=>{stopSupportLiveUpdates();document.querySelector('#supportPanel')?.classList.remove('open')});
 document.querySelectorAll('[data-faq]').forEach(b=>b.addEventListener('click',()=>{document.querySelector('.support-faq')?.removeAttribute('open');void supportAnswer(b.dataset.faq)}));
 document.querySelector('#supportInput')?.addEventListener('input',()=>{document.querySelector('.support-faq')?.removeAttribute('open');if(supportMode!=='agent'||!supportThreadId)return;void updateSupportPresence(true,true);clearTimeout(supportTypingTimer);supportTypingTimer=setTimeout(()=>updateSupportPresence(false,true),2500);});
 document.querySelector('#supportInput')?.addEventListener('blur',()=>{clearTimeout(supportTypingTimer);void updateSupportPresence(false,true);});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&supportMode==='agent'&&supportThreadId)void updateSupportPresence(false,true);});
 window.addEventListener('beforeunload',()=>{if(supportThreadId&&auth.currentUser){const url=API+'/support/threads/'+encodeURIComponent(supportThreadId)+'/presence';navigator.sendBeacon?.(url,new Blob([JSON.stringify({online:false,typing:false})],{type:'application/json'}));}});
 document.querySelector("#supportForm")?.addEventListener("click",e=>{const trigger=e.target.closest("[data-emoji-trigger]");if(trigger){const p=document.querySelector("[data-emoji-picker]");if(p)p.hidden=!p.hidden;return;}const choice=e.target.closest("[data-emoji]");if(choice){const p=choice.closest("[data-emoji-picker]"),input=document.querySelector("#supportInput");if(input){const start=input.selectionStart??input.value.length,end=input.selectionEnd??input.value.length;input.setRangeText(choice.dataset.emoji,start,end,"end");input.focus();input.dispatchEvent(new Event("input",{bubbles:true}));}if(p)p.hidden=true;}});
 document.querySelector('[data-support-attach]')?.addEventListener('click',()=>document.querySelector('#supportFileInput')?.click());
 document.querySelector('#supportFileInput')?.addEventListener('change',async e=>{
  const file=e.target.files?.[0];if(!file)return;
  if(file.size>10*1024*1024){alert('Files must be 10 MB or smaller.');e.target.value='';return;}
  try{
   if(!supportThreadId){await sendAgentMessage('Hello, I would like to share a file with BIBYT Support.');}
   if(!supportThreadId)throw new Error('Start a support conversation before attaching a file.');
   const result=await supportUpload('/support/threads/'+encodeURIComponent(supportThreadId)+'/attachments',file);
   const detail=await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/messages');renderAgentMessages(detail.messages||[],detail.thread);
  }catch(error){alert(error.message||'File upload failed.');}
  finally{e.target.value='';}
 });
 document.querySelector("#supportForm")?.addEventListener("submit",e=>{e.preventDefault();const i=document.querySelector('#supportInput');if(i?.value.trim()){const message=i.value.trim();i.value='';if(supportMode==='agent')void sendAgentMessage(message);else void supportAnswer(message)}});

 app.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)))
  bindHelpPage(state,()=>render())
  app.querySelector('#historyBack')?.addEventListener('click',()=>history.back());
  app.querySelector('#historyForward')?.addEventListener('click',()=>history.forward());
 const walletPage=app.querySelector('#page-wallet');walletPage?.addEventListener('click',event=>{const trigger=event.target.closest('[data-wallet-action="deposit"]');if(!trigger)return;event.preventDefault();event.stopImmediatePropagation();navigate('deposit')},true)
 app.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{state.marketFilter=b.dataset.filter;refreshMarketView()}))
 app.querySelector('#browserSearch')?.addEventListener('input',e=>{state.browserSearch=e.target.value;const pos=e.target.selectionStart;const rows=document.querySelector('#browserCoinRows');if(rows)rows.innerHTML=browserCoinList();const count=document.querySelector('.browser-result-count');if(count)count.textContent=browserRows().length+' assets';const clear=document.querySelector('#clearBrowserSearch');if(clear)clear.hidden=!state.browserSearch;bindChartRows(rows);bindBrowserWatchlist(rows);const input=document.querySelector('#browserSearch');input?.focus();input?.setSelectionRange(pos,pos)})
 app.querySelector('#clearBrowserSearch')?.addEventListener('click',()=>{state.browserSearch='';render()})
 app.querySelectorAll('[data-browser-filter]').forEach(b=>b.addEventListener('click',()=>{state.browserFilter=b.dataset.browserFilter;render()}))
 bindBrowserWatchlist(app.querySelector('#browserCoinRows'));

 app.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>{if(!state.user){openAuth('signup');showToast('Create a BIBYT account to view coin details.');return}openChart(b.dataset.chart)}))
 document.querySelector('#chartBuyCoin')?.addEventListener('click',()=>{const base=state.chartAsset;if(!base)return;if(!state.user){closeChart();openAuth('signup');showToast('Create a BIBYT account to buy '+base+'.');return}state.selectedAsset=base.startsWith('XAU')?'PAXG':base;state.homeAction=base.startsWith('XAU')||['PAXG','XAUT'].includes(base)?'buy-gold':'buy-crypto';closeChart();void navigate('home')})
 app.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',async()=>{if(b.dataset.action==='logout')performLogout();else if(b.dataset.action==='login'||b.dataset.action==='signup')showAuth(b.dataset.action);else if(b.dataset.action==='notifications'){if(!state.user)return;state.page='notifications';state.notificationsOpen=false;try{state.notifications=await loadMyNotifications()}catch(error){showToast(error.message||'Notifications could not be refreshed.')}render();window.scrollTo({top:0,behavior:'smooth'})}}))
 app.querySelectorAll('[data-mark-notification]').forEach(b=>b.addEventListener('click',async()=>{try{await markMyNotificationRead(b.dataset.markNotification);state.notifications=await loadMyNotifications();render()}catch(error){showToast(error.message||'Could not update notification.')}}))
 app.querySelectorAll('[data-home-action]').forEach(b=>b.addEventListener('click',()=>{if(!state.user){openAuth('login');showToast('Log in or create an account to use account actions.');return}if(b.dataset.homeAction==='deposit'){state.homeAction='';navigate('deposit');return}if(b.dataset.homeAction==='withdraw'){state.homeAction='';navigate('withdraw');return}state.homeAction=b.dataset.homeAction;render();document.querySelector('#homeActionWorkspace')?.scrollIntoView({behavior:'smooth',block:'start'})}))
 app.querySelector('[data-home-action-close]')?.addEventListener('click',()=>{state.homeAction='';render()})
 app.querySelector('[data-service-preview]')?.addEventListener('click',async event=>{
   const button=event.currentTarget,action=button.dataset.servicePreview;
   const isBuy=action==='buy-crypto'||action==='buy-gold';
   const isGold=action==='buy-gold'||action==='sell-gold';
   if(!['buy-crypto','sell-crypto','buy-gold','sell-gold'].includes(action)){showToast('This wallet option is being prepared for your account.');return}
   const asset=app.querySelector(isGold?(isBuy?'#homeBuyGoldAsset':'#homeSellGoldAsset'):(isBuy?'#homeBuyCryptoAsset':'#homeSellCryptoAsset'))?.value||'';
   const stable=app.querySelector(isGold?(isBuy?'#homeBuyGoldPay':'#homeSellGoldReceive'):(isBuy?'#homeBuyCryptoPay':'#homeSellCryptoReceive'))?.value||'USDT';
   const amount=app.querySelector(isGold?(isBuy?'#homeBuyGoldAmount':'#homeSellGoldAmount'):(isBuy?'#homeBuyCryptoAmount':'#homeSellCryptoAmount'))?.value||'';
   const message=app.querySelector('#homeActionMessage');
   if(!state.user){if(message)message.textContent='Please sign in to use your wallet.';return}
   if(!asset||!['USDT','USDC'].includes(stable)||!(Number(amount)>0)||!Number.isFinite(Number(amount))){if(message)message.textContent='Choose an asset and payment currency, then enter a valid amount.';return}
   if(!window.confirm((isBuy?'Buy ':'Sell ')+asset+(isBuy?' using ':' for ')+stable+'? The transaction will use a fresh market quote and update your BIBYT wallet ledger.'))return;
   button.disabled=true;if(message)message.textContent='Checking the market quote and processing your wallet transaction…';
   try{
    const token=await state.user.getIdToken();
    const conversionId=button.dataset.conversionId||(button.dataset.conversionId=crypto.randomUUID().replace(/-/g,''));
    const response=await fetch(ADMIN_API_URL+'/wallet/conversions',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fromAsset:isBuy?stable:asset,toAsset:isBuy?asset:stable,amount,conversionId}),cache:'no-store'});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||result.success!==true)throw new Error(result.error||'The wallet transaction could not be completed.');
    const conversion=result.conversion||{};
    if(message)message.textContent='Completed in your BIBYT wallet: '+money(conversion.fromAmount||amount,6)+' '+(conversion.fromAsset||(isBuy?stable:asset))+' → '+money(conversion.toAmount,8)+' '+(conversion.toAsset||(isBuy?asset:stable))+'. Reference: '+(conversion.id||conversionId)+'. This is an internal BIBYT ledger conversion.';
    button.dataset.conversionId=crypto.randomUUID().replace(/-/g,'');showToast((isBuy?'Buy':'Sell')+' completed in your BIBYT wallet.');
   }catch(error){if(message)message.textContent=error.message;showToast(error.message)}
   finally{button.disabled=false}
  })
 app.querySelector('[data-order-preview]')?.addEventListener('click',()=>showToast('Trading workspace ready. Choose Buy or Sell.'))
 document.querySelector('#limitOrderSide')?.addEventListener('change',updateLimitOrderEstimate);
 document.querySelector('#limitOrderPrice')?.addEventListener('input',updateLimitOrderEstimate);
 document.querySelector('#limitOrderUsdtAmount')?.addEventListener('input',updateLimitOrderEstimate);
 updateLimitOrderEstimate();
 app.querySelector('[data-submit-limit-order]')?.addEventListener('click',async()=>{
  if(!state.user){showToast('Sign in to place a customer limit order.');return}
  const side=document.querySelector('#limitOrderSide')?.value;
  const limitPrice=String(document.querySelector('#limitOrderPrice')?.value||'').trim();
  const quantity=String(document.querySelector('#limitOrderQuantity')?.value||'').trim();
  const notional=Number(limitPrice)*Number(quantity);
  if(!['buy','sell'].includes(side)||!(Number(limitPrice)>0)||!(Number(quantity)>0)||!Number.isFinite(notional)){showToast('Enter a valid limit price and quantity.');return}
  if(!canUseTradeControls(notional,state.selectedAsset)){showToast('The order value or asset is outside current BIBYT trading limits.');return}
  const button=document.querySelector('[data-submit-limit-order]'),notice=document.querySelector('#limitOrderNotice');
  if(button)button.disabled=true;
  if(notice)notice.textContent='Submitting your order and reserving the required wallet balance…';
  try{
   const token=await state.user.getIdToken();
   const response=await fetch(ADMIN_API_URL+'/wallet/orders',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({clientOrderId:crypto.randomUUID().replace(/-/g,''),market:state.selectedAsset+'/USDT',side,limitPrice,quantity})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok||result.success!==true)throw new Error(result.error||'Your order could not be submitted.');
   const count=Array.isArray(result.fills)?result.fills.length:0;
   showToast(count?'Spot order submitted and '+count+' customer fill(s) settled.':'Spot order submitted to the BIBYT customer order book.');
   await loadCustomerOrderData();
   await loadBuyHoldings();
  }catch(error){
   if(notice)notice.textContent=error.message||'Order submission could not be completed.';
   showToast(error.message||'Order submission could not be completed.');
  }finally{
   const enabled=!!state.user;
   if(button)button.disabled=!enabled;
  }
 });
 app.querySelectorAll('[data-close-chart]').forEach(b=>b.addEventListener('click',closeChart))
 app.querySelectorAll('[data-side]').forEach(b=>b.addEventListener('click',()=>{state.side=b.dataset.side;state.tradeMode='investment';state.tradeStage='configure';state.pendingTrade=null;state.investmentAmount=state.amount||'100';render();document.querySelector('.trade-ticket-panel')?.scrollIntoView({behavior:'smooth',block:'center'})}))
 app.querySelector('[data-trade-cancel]')?.addEventListener('click',()=>{state.tradeStage='choose';state.tradeMode='investment';state.pendingTrade=null;render()})
 app.querySelectorAll('[data-plan-tier]').forEach(button=>button.addEventListener('click',()=>{const tier=investmentTiers[Number(button.dataset.planTier)];if(!tier)return;state.investmentAmount=String(tier.min);state.amount=state.investmentAmount;render()}))
 document.querySelector('#investmentAmount')?.addEventListener('input',event=>{state.investmentAmount=event.target.value;const amount=Number(event.target.value),tier=getInvestmentTier(amount);const profit=tier?amount*tier.rate/100:0;const set=(id,value)=>{const el=document.querySelector(id);if(el)el.textContent=value};set('#investmentLevel',tier?tier.label:(amount>0?'Minimum amount is 100 USDT':'Enter at least 100 USDT'));set('#investmentRate',tier?tier.rate+'% estimated':'—');set('#investmentExpiry',tier?tier.seconds+' seconds':'—');set('#investmentEstimate',tier?money(profit)+' USDT':'—');const review=document.querySelector('[data-plan-review]');if(review)review.disabled=!tier;document.querySelectorAll('.bibyt-plan-option').forEach((el,i)=>el.classList.toggle('selected',!!tier&&investmentTiers[i]===tier))})
 app.querySelectorAll('[data-trade-account-mode]').forEach(button=>button.addEventListener('click',()=>{const next=button.dataset.tradeAccountMode;if(!['normal','demo'].includes(next)||next===state.tradeAccountMode)return;state.tradeAccountMode=next;state.activeTrade=null;state.tradeResult=null;state.tradeStage='configure';state.tradeAvailableUSDT=null;void loadQuickTrades(true);render()}));
 app.querySelector('[data-plan-review]')?.addEventListener('click',()=>{const amount=Number(document.querySelector('#investmentAmount')?.value),tier=getInvestmentTier(amount),asset=getAsset(state.selectedAsset);if(!tier){showToast('Enter an amount that matches an available plan.');return}if(!asset?.price||!Number.isFinite(asset.price)){showToast('Market reference is still loading.');return}state.investmentAmount=String(amount);state.pendingTrade={amount,base:state.selectedAsset,side:state.side,price:asset.price,rate:tier.rate,seconds:tier.seconds,requestId:crypto.randomUUID().replace(/-/g,"")};state.tradeStage='confirm';render()})
 app.querySelector('[data-trade-plan-back]')?.addEventListener('click',()=>{state.tradeStage='configure';state.tradeMode='investment';render()})
 app.querySelector('[data-trade-confirm]')?.addEventListener('click',()=>void startQuickTrade())
 
 app.querySelector('[data-trade-review]')?.addEventListener('click',()=>{const amount=Number(document.querySelector('#orderAmount')?.value),tier=getInvestmentTier(amount),asset=getAsset(state.selectedAsset);if(!canUseTradeControls(amount,state.selectedAsset)){showToast('Review the selected amount and asset against the current BIBYT trade settings.');return}if(!tier){showToast('Enter an amount that matches an investment plan.');return}if(!asset?.price||!Number.isFinite(asset.price)){showToast('A valid market price is required.');return}state.amount=String(amount);state.pendingTrade={amount,base:state.selectedAsset,side:state.side,price:asset.price};state.tradeStage='confirm';render()})
 const dismissQuickTradeResult=()=>{const tradeId=state.tradeResult?.tradeId;if(tradeId)safeStorageSet('sessionStorage',quickTradeResultDismissalKey(),tradeId);state.tradeStage='choose';state.tradeResult=null;state.activeTrade=null;state.pendingTrade=null;render()};
 app.querySelector('[data-trade-reset]')?.addEventListener('click',dismissQuickTradeResult)
 app.querySelector('[data-trade-close]')?.addEventListener('click',dismissQuickTradeResult)
 app.querySelectorAll('[data-order-type]').forEach(b=>b.addEventListener('click',()=>{state.orderType=b.dataset.orderType;render()}))
 app.querySelectorAll('[data-amount]').forEach(b=>b.addEventListener('click',()=>{state.amount=b.dataset.amount;render()}))
 document.querySelector('#mobileMenuToggle')?.addEventListener('click',()=>{state.mobileMenu=!state.mobileMenu;render()})
 document.querySelector('#themeToggle')?.addEventListener('click',toggleTheme)
 document.querySelector('#tradeAsset')?.addEventListener('change',e=>{state.selectedAsset=e.target.value;render()})
 
 document.querySelector('#orderAmount')?.addEventListener('input',e=>{state.amount=e.target.value;updateTradePlanPreview()})
 document.querySelector('#marketSearch')?.addEventListener('input',e=>{state.search=e.target.value;const pos=e.target.selectionStart;const rows=document.querySelector('#marketRows');if(rows)rows.innerHTML=marketTable();bindChartRows(rows);const input=document.querySelector('#marketSearch');input?.focus();input?.setSelectionRange(pos,pos)})
 bindWalletEvents(document.querySelector('#page-wallet'),showToast,()=>state.user,()=>state.markets)
 bindWalletEvents(document.querySelector('#page-deposit'),showToast,()=>state.user)
 bindWalletEvents(document.querySelector('#page-withdraw'),showToast,()=>state.user)
 bindAdminEvents(document.querySelector('#page-admin'),tab=>{state.adminTab=tab;render()},()=>state.user?.getIdToken(true),showToast)
 startPlatformActivityUpdates();
}

let platformActivityTimer=null;
async function refreshPlatformActivityBadge(){if(!auth.currentUser)return;try{const result=await supportApi("/support/activity");const panel=document.querySelector("#supportPanel"),head=panel?.querySelector(".support-head");if(!head)return;let badge=document.querySelector("#bibyt-platform-activity");if(!badge){badge=document.createElement("div");badge.id="bibyt-platform-activity";badge.className="bibyt-platform-activity";head.append(badge);}else if(badge.parentElement!==head)head.append(badge);const count=Math.max(0,Number(result.onlineCount)||0),visible=Math.min(count,8);const orbs=Array.from({length:visible},(_,i)=>'<span class="bibyt-activity-orb" style="--orb-index:'+i+'" aria-hidden="true"></span>').join("");badge.innerHTML='<span class="bibyt-activity-orbs">'+(orbs||'<span class="bibyt-activity-orb bibyt-activity-orb-idle" aria-hidden="true"></span>')+'</span><strong>'+count+'</strong> online'+(Number(result.typingCount||0)?' <span class="bibyt-activity-typing">· '+Number(result.typingCount)+' typing</span>':'');}catch(error){console.warn("BIBYT activity refresh failed",error)}}
function startPlatformActivityUpdates(){clearInterval(platformActivityTimer);if(!auth.currentUser){document.querySelector("#bibyt-platform-activity")?.remove();return;}void refreshPlatformActivityBadge();platformActivityTimer=setInterval(()=>{if(document.visibilityState==="visible")void refreshPlatformActivityBadge()},20000);}

async function supportUpload(path,file){
 const user=auth.currentUser;if(!user)throw new Error('Please sign in to attach a file.');
 const token=await user.getIdToken();const data=new FormData();data.append('file',file);
 const response=await fetch(ADMIN_API_URL.replace('/admin','')+path,{method:'POST',headers:{Authorization:'Bearer '+token},body:data,cache:'no-store'});
 const result=await response.json().catch(()=>({}));if(!response.ok||result.success!==true)throw new Error(result.error||'File upload failed');return result;
}
async function supportApi(path,options={}){
 const user=auth.currentUser;
 if(!user)throw new Error('Please sign in to talk to a BIBYT support agent.');
 const token=await user.getIdToken();
 const response=await fetch(ADMIN_API_URL.replace('/admin','')+path,{...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(options.headers||{})},cache:'no-store'});
 const result=await response.json().catch(()=>({}));
 if(!response.ok||result.success!==true)throw new Error(result.error||'BIBYT Support is reconnecting. Please try again shortly.');
 return result;
}
async function refreshCustomerSupportUnread(){
  const badge=document.querySelector('#supportUnreadCount');
  if(!badge||!auth.currentUser)return;
  try{
   const result=await supportApi('/support/threads');
   const count=(result.items||[]).filter(item=>item.unreadByUser===true).length;
   badge.textContent=count>99?'99+':String(count);badge.hidden=count===0;
  }catch(error){console.warn('BIBYT customer unread support refresh failed:',error)}
}
function renderAgentMessages(messages=[],thread=null){
 const chat=document.querySelector('#supportChat');if(!chat)return;
 if(!chat.dataset.previewBound){chat.dataset.previewBound='1';chat.addEventListener('click',async event=>{
  const trigger=event.target.closest('[data-support-preview]');if(!trigger)return;
  const host=trigger.closest('.support-message')?.querySelector('.support-file-preview');if(!host)return;
  if(!host.hidden){host.hidden=true;host.innerHTML='';return;}
  host.hidden=false;host.textContent='Loading attachment…';
  try{const user=auth.currentUser;if(!user)throw new Error('Please sign in to view this file.');const token=await user.getIdToken();
   const response=await fetch(ADMIN_API_URL.replace('/admin','')+'/support/threads/'+encodeURIComponent(supportThreadId)+'/attachments/'+encodeURIComponent(trigger.dataset.supportPreview),{headers:{Authorization:'Bearer '+token},cache:'no-store'});
   if(!response.ok)throw new Error('Could not open this attachment.');
   const blob=await response.blob(),url=URL.createObjectURL(blob),type=trigger.dataset.supportType||blob.type;host.innerHTML='';
   if(type.startsWith('image/')){const img=document.createElement('img');img.src=url;img.alt='Support attachment';img.style.cssText='display:block;max-width:100%;max-height:360px;border-radius:10px';host.append(img);}
   else{const frame=document.createElement('iframe');frame.src=url;frame.title='Support attachment';frame.style.cssText='width:100%;height:360px;border:0;border-radius:10px;background:#fff';host.append(frame);}
   host.dataset.objectUrl=url;
  }catch(error){host.textContent=error.message||'Could not open attachment.';}
 });}
 const online=!!thread?.adminLastSeen&&Date.now()-Date.parse(thread.adminLastSeen)<45000;
 const adminTyping=!!thread?.adminTyping&&Date.now()-Date.parse(thread.adminLastSeen)<8000;
 const fingerprint=JSON.stringify(messages.map(item=>[item.id||'',item.senderRole||'',item.message||'',!!item.edited]));
 const wasNearBottom=chat.scrollHeight-chat.scrollTop-chat.clientHeight<48;
 if(chat.dataset.messageFingerprint!==fingerprint){
  const rows=messages.map(item=>'<article class="'+(item.senderRole==='user'?'user-message':'bot-message')+' support-message"><strong>'+(item.senderRole==='user'?'You':item.senderRole==='support'?'BIBYT AI Support':'BIBYT Support')+'</strong><br>'+escapeHtml(item.message)+(item.attachment?'<br><button type="button" class="support-file-link" data-support-preview="'+escapeHtml(item.id)+'" data-support-type="'+escapeHtml(item.attachment.contentType||'application/octet-stream')+'">📎 '+escapeHtml(item.attachment.filename)+' · View in chat</button><div class="support-file-preview" hidden></div>':'')+(item.edited?' <small>(edited)</small>':'')+'</article>').join('')||'<p class="bot-message">You are connected to BIBYT Support. Send a message and our team will reply here.</p>';
  chat.querySelectorAll('#bibyt-support-presence,#bibyt-support-typing').forEach(node=>node.remove());
  chat.innerHTML=rows;
  chat.dataset.messageFingerprint=fingerprint;
  if(wasNearBottom)chat.scrollTop=chat.scrollHeight;
 }
 let presence=chat.querySelector('#bibyt-support-presence');
 if(!presence){presence=document.createElement('p');presence.id='bibyt-support-presence';presence.style.cssText='font-size:12px;color:#93a5b8;margin:8px 0';chat.append(presence);}
 presence.innerHTML='<span class="bibyt-presence-dot '+(online?'online':'')+'"></span> BIBYT Support · '+(online?'Online':'Offline');presence.style.color=online?'#39c979':'#93a5b8';
 let typing=chat.querySelector('#bibyt-support-typing');
 if(!typing){typing=document.createElement('p');typing.id='bibyt-support-typing';typing.style.cssText='font-size:12px;color:#39c9df;min-height:18px;margin:3px 0';chat.append(typing);}
 typing.innerHTML=adminTyping?'<span class="bibyt-typing-dots"><i></i><i></i><i></i></span> Support is typing…':'';
}
async function updateSupportPresence(typing=false,online=true){
 if(!supportThreadId||!auth.currentUser)return;
 try{await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/presence',{method:'POST',body:JSON.stringify({typing:!!typing,online:!!online})});}catch(error){console.warn('BIBYT support presence update failed:',error);}
}
function stopSupportLiveUpdates(){
 clearInterval(supportPresenceTimer);clearInterval(supportPollTimer);clearTimeout(supportTypingTimer);
 supportPresenceTimer=null;supportPollTimer=null;supportTypingTimer=null;
 if(supportThreadId)void updateSupportPresence(false,false);
}
function startSupportLiveUpdates(){
 clearInterval(supportPresenceTimer);clearInterval(supportPollTimer);
 if(!supportThreadId)return;
 void updateSupportPresence(false,true);
 supportPresenceTimer=setInterval(()=>updateSupportPresence(false,true),15000);
 supportPollTimer=setInterval(async()=>{
  if(!supportThreadId||supportMode!=='agent'||document.visibilityState!=='visible'||supportPollInFlight)return;
  supportPollInFlight=true;
  try{const detail=await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/messages');if(detail.thread?.id===supportThreadId){renderAgentMessages(detail.messages||[],detail.thread);if(detail.thread.unreadByUser===true){await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/read',{method:'POST',body:'{}'});await refreshCustomerSupportUnread();}}}
  catch(error){console.warn('BIBYT live support refresh failed:',error);}
  finally{supportPollInFlight=false;}
 },5000);
}
async function loadAgentConversation(){
 const chat=document.querySelector('#supportChat');if(!chat)return;
 if(!auth.currentUser){chat.innerHTML='<p class="bot-message">Please sign in to start a private conversation with a support agent.</p>';return}
 chat.innerHTML='<p class="bot-message">Loading your support conversation…</p>';
 try{
  const list=await supportApi('/support/threads');
  const thread=(list.items||[]).find(item=>item.status!=='closed')||(list.items||[])[0];
  if(!thread){supportThreadId=null;renderAgentMessages([],{adminLastSeen:null});return}
  supportThreadId=thread.id;
  const detail=await supportApi('/support/threads/'+encodeURIComponent(thread.id)+'/messages');
  await supportApi('/support/threads/'+encodeURIComponent(thread.id)+'/read',{method:'POST',body:'{}'});
  await refreshCustomerSupportUnread();
  renderAgentMessages(detail.messages||[],detail.thread);
  startSupportLiveUpdates();
  if(detail.thread?.status==='closed'){stopSupportLiveUpdates();chat.insertAdjacentHTML('beforeend','<p class="bot-message">This conversation is closed. Send a new message to open a new support request.</p>');supportThreadId=null}
 }catch(error){chat.innerHTML='<p class="bot-message">'+escapeHtml(error.message)+'</p>'}
}
async function sendAgentMessage(message){
 const chat=document.querySelector('#supportChat'),input=document.querySelector('#supportInput'),send=document.querySelector('#supportForm button[type="submit"]');
 if(!auth.currentUser){if(chat)chat.innerHTML='<p class="bot-message">Please sign in before sending a private support message.</p>';return}
 if(supportPending)return;supportPending=true;if(send)send.disabled=true;if(input)input.disabled=true;
 try{
  let result;
  if(!supportThreadId){result=await supportApi('/support/threads',{method:'POST',body:JSON.stringify({subject:'Customer support',message})});supportThreadId=result.thread.id;startSupportLiveUpdates();}
  else await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/messages',{method:'POST',body:JSON.stringify({message})});
  await updateSupportPresence(false,true);
  let detail=await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/messages');
  renderAgentMessages(detail.messages||[],detail.thread);
  const latestUserMessage=[...(detail.messages||[])].reverse().find(item=>item.senderRole==='user');
  if(latestUserMessage){
   const waiting=document.createElement('p');waiting.className='bot-message support-thinking';waiting.textContent='BIBYT AI is reviewing your message…';chat?.append(waiting);if(chat)chat.scrollTop=chat.scrollHeight;
   try{
    const history=(detail.messages||[]).slice(-8).map(item=>({role:item.senderRole==='user'?'user':item.senderRole==='admin'?'agent':'assistant',message:item.message}));
    const response=await fetch(AI_SUPPORT_API_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,history}),cache:'no-store'});
    const aiResult=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(aiResult.error||'AI Support is temporarily unavailable.');
    const answer=String(aiResult.answer||'').trim()||'I’m here to help while our support team joins. Please tell me which part you need help with and what happened.';
    await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/assistant-reply',{method:'POST',body:JSON.stringify({message:answer,replyToMessageId:latestUserMessage.id})});
   }catch(aiError){
    const fallback='I’m here to help while a BIBYT support agent joins. Please tell me which service you need help with, what happened, and any message or error you can see.';
    try{await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/assistant-reply',{method:'POST',body:JSON.stringify({message:fallback,replyToMessageId:latestUserMessage.id})});}
    catch(saveError){console.warn('BIBYT support fallback could not be saved:',saveError);}
    console.warn('BIBYT AI support response failed:',aiError);
   }
   finally{waiting?.remove();}
   detail=await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/messages');renderAgentMessages(detail.messages||[],detail.thread);
  }
 }catch(error){if(chat)chat.insertAdjacentHTML('beforeend','<p class="bot-message">'+escapeHtml(error.message)+'</p>')}
 finally{supportPending=false;if(send)send.disabled=false;if(input){input.disabled=false;input.focus()}}
}
async function supportAnswer(q){
 const message=String(q||'').trim();
 const chat=document.querySelector('#supportChat');
 const input=document.querySelector('#supportInput');
 const send=document.querySelector('#supportForm button[type="submit"]');
 if(!message||!chat||supportPending)return;
 supportPending=true;
 const userMessage=document.createElement('p');
 userMessage.className='user-message';
 userMessage.textContent=message;
 chat.append(userMessage);
 const waiting=document.createElement('p');
 waiting.className='bot-message support-thinking';
 waiting.textContent='Let me check that for you…';
 chat.append(waiting);
 chat.scrollTop=chat.scrollHeight;
 if(send)send.disabled=true;
 if(input)input.disabled=true;
 try{
  const response=await fetch(AI_SUPPORT_API_URL,{
   method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({message}),
   cache:'no-store'
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||'Support is temporarily unavailable. Please try again.');
  waiting.classList.remove('support-thinking');
  waiting.textContent=result.answer||'Your answer is being prepared. Please try again shortly.';
 }catch(error){
  waiting.classList.remove('support-thinking');
  waiting.textContent=error.message||'BIBYT Support is reconnecting. Please try again shortly.';
 }finally{
  supportPending=false;
  if(send)send.disabled=false;
  if(input){input.disabled=false;input.focus()}
  chat.scrollTop=chat.scrollHeight;
 }
}
function bindChartRows(root){root?.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.chart)))}
function bindBrowserWatchlist(root){
 root?.querySelectorAll('[data-watchlist]').forEach(b=>b.addEventListener('click',()=>{
  const base=b.dataset.watchlist;
  state.watchlist=state.watchlist.includes(base)?state.watchlist.filter(x=>x!==base):[...state.watchlist,base];
  const rows=document.querySelector('#browserCoinRows');if(rows)rows.innerHTML=browserCoinList();bindChartRows(rows);bindBrowserWatchlist(rows);
 }));
}
function refreshMarketView(){const rows=document.querySelector('#marketRows');if(rows)rows.innerHTML=marketTable();bindChartRows(rows);document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('selected',b.dataset.filter===state.marketFilter))}
function refreshMarketDisplays(){
 refreshWalletValuations(document.querySelector('#page-wallet'),()=>state.markets);
 refreshMarketView();
 renderHotCoins();
 const cards=document.querySelector('#page-home .asset-card-grid');
 if(cards){const featuredCards=featured.map(f=>state.markets.find(m=>m.base===f.base)).filter(Boolean);cards.innerHTML=featuredCards.length?featuredCards.slice(0,4).map(assetCard).join(''):'<div class="loading-card">Connecting to public market data…</div>';}
 const browser=document.querySelector('#browserCoinRows');
 if(browser){browser.innerHTML=browserCoinList();bindChartRows(browser);bindBrowserWatchlist(browser);}
 const selected=getAsset(state.selectedAsset);
 const tradePrice=document.querySelector('#page-trade .trade-marketbar strong');
 const tradeAssetSelect=document.querySelector('#tradeAsset');
 if(tradeAssetSelect&&state.markets.length){const selected=state.selectedAsset;tradeAssetSelect.innerHTML=state.markets.map(m=>'<option value="'+m.base+'" '+(selected===m.base?'selected':'')+'>'+m.base+(m.quote?'/'+m.quote:'/USDT')+'</option>').join('');tradeAssetSelect.value=selected;}
 if(tradePrice)tradePrice.textContent=selected?.price?(selected.quote||'USD')+' '+money(selected.price,selected.price<1?5:2):'Price loading';
 document.querySelectorAll('.market-live-status').forEach(node=>{const label=node.querySelector('span:last-child');if(label)label.textContent=statusText();});
}
async function navigate(page){if(!navItems.some(n=>n.id===page)&&!['profile','deposit','withdraw','activity','notifications','about','faqs','contact'].includes(page))return;if(!state.user&&['trade','wallet','profile','deposit','withdraw','activity','notifications'].includes(page)){openAuth('login');showToast('Log in or create a BIBYT account to access your private account features.');return}if(page==='admin'){if(!state.user){showToast('Please log in with your administrator account.');return}try{await verifyAdminWithWorker(state.user);state.isAdmin=true}catch(error){state.isAdmin=false;showToast(error.message||'Administrator access could not be verified.');render();return}}state.page=page;state.mobileMenu=false;history.pushState({page},'',`#${page}`);render();window.scrollTo({top:0,behavior:'smooth'})}
async function verifyAdminWithWorker(user){const token=await user.getIdToken(true);const response=await fetch(ADMIN_API_URL+'/admin/me',{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store'});let result={};try{result=await response.json()}catch{}if(!response.ok||result.success!==true||result.admin!==true||result.uid!==user.uid){if(response.status===401||response.status===403)throw new Error(result.error||'Administrator access denied. Check the enabled admins document.');throw new Error(result.error||'BIBYT Admin security service is temporarily unavailable.')}if(result.claimUpdated)await user.getIdToken(true);return result}
async function performLogout(){try{await logoutUser();state.user=null;state.isAdmin=false;state.homeAction='';state.page='home';state.mobileMenu=false;history.replaceState({page:'home'},'',location.pathname);render();showToast('You have securely signed out.')}catch(e){showToast('Logout could not be completed. Please try again.')}}
function authErrorMessage(err){const code=err?.code||'';if(code.includes('user-not-found')||code.includes('invalid-credential')||code.includes('wrong-password'))return 'Email or password is incorrect.';if(code.includes('email-already-in-use'))return 'This email already has an account. Please log in.';if(code.includes('weak-password'))return 'Please use a stronger password (at least 6 characters).';if(code.includes('invalid-email'))return 'Please enter a valid email address.';if(code.includes('too-many-requests'))return 'Too many attempts. Please wait before trying again.';if(code.includes('network-request-failed'))return 'BIBYT could not reach Firebase Authentication. Check your internet connection, VPN, firewall or DNS, then try again.';if(code.includes('permission-denied'))return 'Firebase Authentication succeeded, but Firestore blocked saving your profile. The account may already exist: try logging in with the same email and password. The profile permissions need to be updated.';if(code.includes('operation-not-allowed'))return 'This sign-in method is not enabled in Firebase Authentication. Enable the required provider in Firebase Console → Authentication → Sign-in method.';if(code.includes('popup-closed-by-user'))return 'Google sign-in was cancelled. Try again when ready.';if(code.includes('account-exists-with-different-credential'))return 'An account already exists with this email. Sign in using your original method.';if(code.includes('invalid-phone-number'))return 'Enter a valid phone number with its country code.';if(code.includes('captcha-check-failed'))return 'Phone verification could not be completed. Refresh and try again.';if(code.includes('quota-exceeded'))return 'SMS verification is temporarily unavailable. Please try again later.';if(code.includes('invalid-verification-code'))return 'That verification code is incorrect. Please check the SMS and try again.';if(code.includes('unauthorized-domain'))return 'This website domain is not authorized in Firebase Authentication. Add bibyt-exchange.web.app under Authentication → Settings → Authorized domains.';if(code.includes('api-key-not-valid')||code.includes('invalid-api-key'))return 'Firebase rejected the web API key. Check the BIBYT Web App configuration in Firebase Project settings.';if(code.includes('app-not-authorized'))return 'This BIBYT web app is not authorized for Firebase Authentication. Check its Firebase app configuration and authorized domains.';if(code.includes('timeout'))return 'Firebase Authentication timed out. Check your connection and retry.';return `Authentication failed (${code||'unknown error'}). ${err?.message||'Check Firebase Authentication settings and try again.'}`}
function toggleTheme(){const light=document.documentElement.dataset.theme!=='light';document.documentElement.dataset.theme=light?'light':'dark';safeStorageSet('localStorage','bibyt-theme',light?'light':'dark')}
function showToast(message){const t=document.querySelector('#toast');if(!t)return;t.textContent=message;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),3600)}
function chartUrl(base){const goldSymbols={XAUUSD:'OANDA:XAUUSD',XAUEUR:'OANDA:XAUEUR',XAUGBP:'OANDA:XAUGBP',XAU:'OANDA:XAUUSD'};const symbol=goldSymbols[base]||`BINANCE:${base}USDT`;return `https://www.tradingview.com/widgetembed/?symbol=${encodeURIComponent(symbol)}&interval=60&hidesidetoolbar=0&symboledit=1&saveimage=0&theme=dark&style=1&timezone=Etc%2FUTC&withdateranges=1&hideideas=1`}
function openChart(base){const modal=document.querySelector('#chartModal'),mount=document.querySelector('#chartMount');if(!modal||!mount)return;const a=getAsset(base);state.chartAsset=base;document.querySelector('#chartTitle').textContent=`${a?.name||base} · ${a?.base?.startsWith('XAU')?'XAU/'+(a.quote||'USD'):base+'/USDT'}`;const snapshot=document.querySelector('#chartMarketSnapshot');if(snapshot){const change=Number(a?.change||0),direction=change>0?'Positive 24h movement':change<0?'Negative 24h movement':'Flat 24h movement',tone=change>0?'positive':change<0?'negative':'neutral',venue=base.startsWith('XAU')?'Gold reference market':'Binance market pair';snapshot.innerHTML=`<div><span>MARKET</span><strong>${escapeHtml(venue)}</strong></div><div><span>PRICE</span><strong>${a?.price!=null?escapeHtml((a.quote||'USDT')+' '+money(a.price,priceDigits(a.price))):'—'}</strong></div><div><span>24H CHANGE</span><strong class="${tone}">${escapeHtml(signed(change))}</strong></div><div><span>MARKET DIRECTION</span><strong class="${tone}">${escapeHtml(direction)}</strong></div>`}mount.innerHTML=`<iframe title="${escapeHtml(base)} market chart" src="${chartUrl(base)}" loading="lazy" allowtransparency="true"></iframe>`;modal.classList.add('open');modal.setAttribute('aria-hidden','false');document.body.classList.add('modal-open')}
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
async function loadTradeOrderBook(){
 const asks=document.querySelector('#orderBookAsks'),bids=document.querySelector('#orderBookBids'),status=document.querySelector('#orderBookStatus'),mid=document.querySelector('#orderBookMid'),spread=document.querySelector('#orderBookSpread');
 if(!asks||!bids)return;
 const base=state.selectedAsset;
 if(base.startsWith('XAU')){
  asks.innerHTML='<p class="orderbook-message">Verified gold order-book data will appear here when available.</p>';
  bids.innerHTML='<p class="orderbook-message">Gold price is an indicative reference.</p>';
  if(status)status.textContent='Gold venue depth is being prepared; only verified liquidity will be displayed.';
  if(mid)mid.textContent='—';if(spread)spread.textContent='Spread —';return;
 }
 try{
  const response=await fetch('https://data-api.binance.vision/api/v3/depth?symbol='+encodeURIComponent(base+'USDT')+'&limit=8',{cache:'no-store'});
  if(!response.ok)throw new Error('Order book unavailable');
  const book=await response.json();
  const renderRows=(levels,kind)=>levels.slice(0,8).map(([p,q])=>{
   const price=Number(p),qty=Number(q),total=price*qty;
   return '<div class="orderbook-row '+kind+'"><span>'+money(price,price<1?6:2)+'</span><span>'+money(qty,5)+'</span><span>'+money(total,2)+'</span></div>';
  }).join('');
  asks.innerHTML=renderRows(book.asks||[],'ask')||'<p class="orderbook-message">Ask levels will appear here when available.</p>';
  bids.innerHTML=renderRows(book.bids||[],'bid')||'<p class="orderbook-message">Bid levels will appear here when available.</p>';
  const bestAsk=Number(book.asks?.[0]?.[0]),bestBid=Number(book.bids?.[0]?.[0]);
  if(mid)mid.textContent=bestAsk>0&&bestBid>0?money((bestAsk+bestBid)/2,2):'—';
  if(spread)spread.textContent=bestAsk>0&&bestBid>0?'Spread '+money(bestAsk-bestBid,2)+' ('+(((bestAsk-bestBid)/bestAsk)*100).toFixed(3)+'%)':'Spread —';
  if(status)status.textContent='Binance public spot depth · refreshed '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'})+'. Public reference snapshot · submit customer orders in the BIBYT order form.';
 }catch(error){
  asks.innerHTML='<p class="orderbook-message">Order book feed is reconnecting.</p>';
  bids.innerHTML='<p class="orderbook-message">Please retry in a moment.</p>';
  if(status)status.textContent='Verified order-book data for '+base+'/USDT. Only verified market depth is displayed.';
  if(mid)mid.textContent='—';if(spread)spread.textContent='Spread —';
 }
}
async function loadCustomerOrderData(){
 const bookAsks=document.querySelector('#bibytBookAsks'),bookBids=document.querySelector('#bibytBookBids'),bookStatus=document.querySelector('#bibytBookStatus'),myRows=document.querySelector('#myOrderRows'),myStatus=document.querySelector('#myOrderStatus'),fillRows=document.querySelector('#myTradeFillRows'),fillStatus=document.querySelector('#myTradeFillStatus');
 if(!bookAsks||!bookBids||!myRows||!fillRows||!state.user)return;
 const user=state.user,base=state.selectedAsset,market=base+'/USDT';
 try{
  const token=await user.getIdToken();
  const headers={Authorization:'Bearer '+token};
  const requests=[fetch(ADMIN_API_URL+'/wallet/orders',{headers,cache:'no-store'})];
  const supportsBook=/^[A-Z0-9]{2,15}$/.test(base);
  if(supportsBook)requests.push(fetch(ADMIN_API_URL+'/wallet/order-book?market='+encodeURIComponent(market),{headers,cache:'no-store'}));
   requests.push(fetch(ADMIN_API_URL+'/wallet/trade-fills',{headers,cache:'no-store'}));
  const responses=await Promise.all(requests);
  const ownResult=await responses[0].json().catch(()=>({}));
  const bookResult=supportsBook?await responses[1].json().catch(()=>({})):null;
   const fillResponse=responses[supportsBook?2:1];
   const fillResult=await fillResponse.json().catch(()=>({}));
  if(state.user?.uid!==user.uid||state.selectedAsset!==base||state.page!=='buy')return;
  if(!responses[0].ok||ownResult.success!==true)throw new Error(ownResult.error||'Order history is unavailable');
  const own=(ownResult.items||[]).filter(order=>order.market===market).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))).slice(0,12);
  myRows.innerHTML=own.length?own.map(order=>'<div class="my-order-row"><span>'+escapeHtml(order.market+' · '+String(order.side||'').toUpperCase())+'</span><span>'+money(Number(order.limitPrice),Number(order.limitPrice)<1?6:2)+'</span><span class="order-status-'+escapeHtml(String(order.status||'').replace(/[^a-z_]/g,''))+'">'+escapeHtml(String(order.status||'').replace(/_/g,' '))+'</span>'+(["open","partially_filled"].includes(order.status)?'<button type="button" class="order-cancel-button" data-cancel-order="'+escapeHtml(order.id)+'">Cancel</button>':'<span>—</span>')+'</div>').join(''):'<p class="orderbook-message">You have no orders for '+escapeHtml(market)+'.</p>';
  myRows.querySelectorAll('[data-cancel-order]').forEach(button=>button.addEventListener('click',async()=>{
   const orderId=button.dataset.cancelOrder;
   if(!state.user||!orderId)return;
   button.disabled=true;
   if(myStatus)myStatus.textContent='Cancelling order and releasing its remaining reservation…';
   try{
    const token=await state.user.getIdToken();
    const response=await fetch(ADMIN_API_URL+'/wallet/orders/cancel',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({orderId})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||result.success!==true)throw new Error(result.error||'Order cancellation could not be completed.');
    showToast('Order cancelled. Remaining reserved funds are available in your wallet.');
    await loadCustomerOrderData();
   }catch(error){showToast(error.message||'Order cancellation could not be completed.');button.disabled=false;}
  }));
  if(myStatus)myStatus.textContent=own.length?own.length+' recent order(s) for '+market+'.':'Your order history is up to date.';
  const fills=Array.isArray(fillResult?.items)?fillResult.items.filter(fill=>fill.market===market):[];
  if(fillRows)fillRows.innerHTML=fills.length?fills.slice(0,8).map(fill=>'<div class="my-order-row"><span>'+escapeHtml(String(fill.side||'').toUpperCase()+' '+fill.market)+'</span><span>'+money(Number(fill.quantity),fill.market.startsWith('SOL/')?9:8)+' '+escapeHtml(fill.market.split('/')[0])+'</span><span>'+money(Number(fill.quoteAmount),2)+' USDT</span></div>').join(''):'<p class="orderbook-message">Your settled spot fills will appear here.</p>';
  if(fillStatus)fillStatus.textContent=fills.length?fills.length+' settled fill(s) for '+market+'.':'No settled fills for this market yet.';
  if(!supportsBook||!bookResult||bookResult.success!==true){
   bookAsks.innerHTML='<p class="orderbook-message">Sell orders will appear here.</p>';
   bookBids.innerHTML='<p class="orderbook-message">Buy orders will appear here.</p>';
   if(bookStatus)bookStatus.textContent=bookResult?.error||'Customer orders for this market will appear here.';
   return;
  }
  if(!responses[1].ok)throw new Error(bookResult.error||'Customer order book is unavailable');
  const levels=bookResult.items||[];
  const renderLevel=(order)=>{const decimals=order.market.startsWith('SOL/')?9:order.market.startsWith('XRP/')?6:8;return '<div class="customer-book-row '+(order.side==='buy'?'customer-bid':'customer-ask')+'"><span>'+(order.side==='buy'?'BUY':'SELL')+'</span><strong>'+money(Number(order.limitPrice),Number(order.limitPrice)<1?6:2)+'</strong><span>'+money(Number(order.remainingQuantity),decimals)+'</span></div>';};
  const asks=levels.filter(order=>order.side==='sell').slice(0,8),bids=levels.filter(order=>order.side==='buy').slice(0,8);
  bookAsks.innerHTML=asks.length?asks.map(renderLevel).join(''):'<p class="orderbook-message">Sell orders will appear here.</p>';
  bookBids.innerHTML=bids.length?bids.map(renderLevel).join(''):'<p class="orderbook-message">Buy orders will appear here.</p>';
  if(bookStatus)bookStatus.textContent=levels.length+' open customer order(s) · '+market+' · Read-only view';
 }catch(error){
  if(state.user?.uid!==user.uid)return;
  if(bookStatus)bookStatus.textContent=error.message||'Customer order book is reconnecting.';
  if(myStatus)myStatus.textContent=error.message||'Order history is reconnecting.';
 }
}
async function loadBuyHoldings(){
 const mount=document.querySelector('#buyHoldHoldings');
 if(!mount||!state.user)return;
 const user=state.user;
 mount.innerHTML='<p class="orderbook-message">Refreshing wallet holdings…</p>';
 try{
  const token=await user.getIdToken();
  const response=await fetch(ADMIN_API_URL+'/wallet/account',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.success!==true)throw new Error(result.error||'Wallet holdings are unavailable.');
  if(state.user?.uid!==user.uid||state.page!=='buy')return;
  const holdings=(Array.isArray(result.wallets)?result.wallets:[]).filter(wallet=>Number(wallet.balance)>0).sort((a,b)=>String(a.asset||'').localeCompare(String(b.asset||'')));
  mount.innerHTML=holdings.length?holdings.map(wallet=>{
   const asset=String(wallet.asset||'').toUpperCase(),balance=Number(wallet.balance||0),reserved=Number(wallet.reserved||0),available=Math.max(0,balance-reserved);
   const market=getAsset(asset),value=market?.price?money(balance*Number(market.price),2)+' USDT':'';
   const decimals=asset==='SOL'?9:['XRP','USDT','USDC'].includes(asset)?6:8;
   return '<div class="my-order-row buy-holding-row"><strong>'+escapeHtml(asset)+'</strong><span>'+money(balance,decimals)+'</span><span>'+money(available,decimals)+' available</span><span>'+value+'</span></div>';
  }).join(''):'<p class="orderbook-message">Your coin holdings will appear here after your first matched purchase.</p>';
 }catch(error){
  if(state.user?.uid!==user.uid)return;
  mount.innerHTML='<p class="orderbook-message">'+escapeHtml(error.message||'Wallet holdings are reconnecting.')+'</p>';
 }
}
let marketLoadInFlight=false;
async function loadMarkets(){
 if(marketLoadInFlight)return;
 marketLoadInFlight=true;
 let crypto=[],gold=[];
 try{
  // The Worker is the primary feed; use Binance's public data-only host if it is down.
  let tickers=[];
  try{
   const marketResponse=await fetch(ADMIN_API_URL+'/market/ticker',{cache:'no-store',headers:{'Accept':'application/json'},signal:AbortSignal.timeout(12000)});
   if(!marketResponse.ok)throw new Error('Market service returned '+marketResponse.status);
   const marketPayload=await marketResponse.json();
   if(marketPayload.success!==true||!Array.isArray(marketPayload.items)||!marketPayload.items.length)throw new Error(marketPayload.error||'Ticker feed returned no markets');
   tickers=marketPayload.items;
  }catch(workerError){
   const fallbackHosts=['https://data-api.binance.vision','https://api.binance.com','https://api1.binance.com','https://api2.binance.com'];
   const payload=await Promise.any(fallbackHosts.map(async host=>{
    const response=await fetch(host+'/api/v3/ticker/24hr',{cache:'no-store',headers:{'Accept':'application/json'},signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error('Binance fallback returned '+response.status);
    const data=await response.json();
    if(!Array.isArray(data)||!data.length)throw new Error('Binance fallback returned no tickers');
    return data;
   }));
   tickers=payload.filter(t=>typeof t.symbol==='string'&&t.symbol.endsWith('USDT')).map(t=>({symbol:t.symbol,lastPrice:t.lastPrice,priceChangePercent:t.priceChangePercent,quoteVolume:t.quoteVolume}));
  }
  const featuredOrder=new Map(featured.map((a,i)=>[a.base,i]));
  crypto=tickers.filter(t=>typeof t.symbol==='string'&&t.symbol.endsWith('USDT')&&Number.isFinite(Number(t.lastPrice))&&Number(t.lastPrice)>0)
   .map(t=>makeMarketAsset(t.symbol.slice(0,-4),t))
   .sort((a,b)=>(featuredOrder.get(a.base)??999)-(featuredOrder.get(b.base)??999)||a.base.localeCompare(b.base));
 }catch(error){console.warn('BIBYT crypto market feed reconnecting:',error)}
 try{
  const goldSources=[
   async()=>{const response=await fetch('https://xaus.com/api/v1/spot?compact=1',{cache:'no-store',signal:AbortSignal.timeout(5000)});if(!response.ok)throw new Error('Gold spot source unavailable');return await response.json()},
   async()=>{const response=await fetch('https://api.gold-api.com/price/XAU',{cache:'no-store',signal:AbortSignal.timeout(5000)});if(!response.ok)throw new Error('Gold fallback source unavailable');return await response.json()}
  ];
  let p=null;
  for(const read of goldSources){try{p=await read();break}catch(error){console.warn('BIBYT gold source unavailable:',error)}}
  if(p){
   // XAUS returns spot_usd_oz / xau.price; Gold API returns price.
   const usd=Number(p.price??p.gold??p.data?.price??p.spot_usd_oz??p.xau?.price);
   if(Number.isFinite(usd)&&usd>0){
    let rates={EUR:null,GBP:null};
    try{const fxResponse=await fetch('https://open.er-api.com/v6/latest/USD',{cache:'no-store',signal:AbortSignal.timeout(5000)});if(fxResponse.ok){const fx=await fxResponse.json();rates={EUR:Number(fx.rates?.EUR)||null,GBP:Number(fx.rates?.GBP)||null}}}catch(error){console.warn('BIBYT FX reference feed unavailable:',error)}
    const change=Number(p.changePercent??p.change_percent);
    gold=[{base:'XAUUSD',name:'Gold',category:'Gold',icon:'Au',tone:'gold',quote:'USD',price:usd,change,volume:null},{base:'XAUEUR',name:'Gold',category:'Gold',icon:'Au',tone:'gold',quote:'EUR',price:rates.EUR?usd*rates.EUR:null,change,volume:null},{base:'XAUGBP',name:'Gold',category:'Gold',icon:'Au',tone:'gold',quote:'GBP',price:rates.GBP?usd*rates.GBP:null,change,volume:null}];
    state.goldPerOunce=usd;state.goldRates=rates;
   }
  }
 }catch(error){console.warn('BIBYT gold reference feed unavailable:',error)}
 if(crypto.length||gold.length){
  state.markets=[...crypto,...gold];
  // Connected means both independent feeds are healthy; never label a gold-only
  // or crypto-only response as a fully connected market.
  state.marketStatus=crypto.length&&gold.length?'ready':'partial';
  state.lastUpdated=new Date();
 }else{
  state.marketStatus='error';
 }
 marketLoadInFlight=false;
 refreshMarketDisplays();
}
window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Administrator access is restricted.');return}if(['trade','wallet','activity','profile','deposit'].includes(p)&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();openAuth('login');showToast('Log in or create an account to access this function.');return}if((navItems.some(n=>n.id===p)||['profile','deposit','about','faqs','contact'].includes(p))){state.page=p;render()}});
window.addEventListener('popstate',()=>{const p=location.hash.slice(1)||'home';if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Administrator access is restricted.');return}if(['trade','wallet','activity','profile','deposit'].includes(p)&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();openAuth('login');showToast('Private functions are locked until you log in.');return}if((navItems.some(n=>n.id===p)||['profile','deposit','about','faqs','contact'].includes(p))){state.page=p;render()}else{state.page='home';render()}});
window.addEventListener('keydown',e=>{if(e.key==='Escape')closeChart();if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)&&state.page==='markets'){e.preventDefault();document.querySelector('#marketSearch')?.focus()}});
const savedTheme=safeStorageGet('localStorage','bibyt-theme');if(savedTheme==='light')document.documentElement.dataset.theme='light';
state.page=(navItems.some(n=>n.id===location.hash.slice(1))||['profile','deposit','about','faqs','contact'].includes(location.hash.slice(1)))&&location.hash.slice(1)!=='admin'?location.hash.slice(1):'home';
render();
readyAuth.then(()=>watchAuth(async user=>{
  // A login/logout state change must never auto-open the customer support panel.
  document.querySelector("#supportPanel")?.classList.remove("open");
  stopSupportLiveUpdates();
  supportThreadId=null;
  const wasSignedIn=!!state.user;
  unsubscribeNotifications?.();unsubscribeNotifications=null;
  if(supportUnreadTimer)clearInterval(supportUnreadTimer);supportUnreadTimer=null;
  state.user=user;state.profile=null;state.isAdmin=false;
  if(user){supportUnreadTimer=setInterval(()=>{if(auth.currentUser?.uid===user.uid)void refreshCustomerSupportUnread();else{clearInterval(supportUnreadTimer);supportUnreadTimer=null}},10000);void refreshCustomerSupportUnread();}
  state.kycSubmitted=false;state.kycStatus='missing';
  if(user){
    try{await verifyAdminWithWorker(user);state.isAdmin=true}
    catch(error){state.isAdmin=false;console.warn('BIBYT admin verification failed:',error)}
    
    try{
      state.profile=await loadMyProfile();
      try{
        const identity=await getMyKycSubmissionStatus(user);
        if(state.user===user){state.kycSubmitted=identity.submitted;state.kycStatus=identity.status;}
      }catch(error){
        if(state.user===user){state.kycSubmitted=false;state.kycStatus='unknown';}
        console.warn('BIBYT identity status could not be loaded:',error);
      }
      unsubscribeNotifications=await subscribeMyNotifications(items=>{
        if(state.user?.uid!==user.uid)return;
        state.notifications=items;syncNotificationUI();
      },error=>{
        console.warn('BIBYT notifications could not be synchronized:',error);
        showToast('Live notifications are reconnecting. Refresh to update them.');
      });
    }catch(error){
      console.warn('BIBYT profile could not be loaded:',error);
      showToast('Your profile is reconnecting. Please try again shortly.');
    }
  }else{
    state.notifications=[];state.notificationsOpen=false;
  }
  state.authReady=true;
  if(!user&&['trade','wallet','activity','profile','admin'].includes(state.page)){
    state.homeAction='';state.page='home';
    history.replaceState({page:'home'},'',location.pathname);
  }
  if(state.page==='admin'&&!state.isAdmin){
    state.page='home';history.replaceState({page:'home'},'',location.pathname);
  }
  render();
  if(wasSignedIn&&!user)showToast('You have securely signed out.');
})).catch(()=>{
  state.authReady=true;showToast('Account services are reconnecting. Please try again shortly.');
});
// Load market and customer-trade data on entry; do not poll in the background
// while customers are selecting amounts or placing orders.
loadMarkets();
window.setInterval(()=>{if(document.visibilityState!=='hidden')loadMarkets()},30000);
window.addEventListener('online',()=>loadMarkets());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&state.marketStatus!=='ready')loadMarkets()});
const refreshCustomerKycStatus=async()=>{
  const user=auth.currentUser;
  if(!user||state.user?.uid!==user.uid)return;
  try{
    const identity=await getMyKycSubmissionStatus(user);
    if(state.user?.uid!==user.uid)return;
    const changed=state.kycStatus!==identity.status||state.kycSubmitted!==identity.submitted;
    state.kycStatus=identity.status;
    state.kycSubmitted=identity.submitted;
    if(changed)render();
  }catch(error){console.warn('BIBYT identity status refresh failed:',error)}
};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refreshCustomerKycStatus()});
window.addEventListener('focus',()=>void refreshCustomerKycStatus());
window.setInterval(updateTradeCountdown,1000);
window.setInterval(()=>{if(state.page==='trade'&&document.visibilityState!=='hidden')void loadTradeOrderBook()},5000);
