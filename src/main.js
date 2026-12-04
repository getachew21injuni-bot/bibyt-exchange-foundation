import './style.css'
import './unified-design.css'
import './trade-terminal-theme.css'
import { renderWalletView, renderDepositView, renderWithdrawView, bindWalletEvents } from './wallet-ui.js'
import { renderAdminView, bindAdminEvents } from './admin-ui.js'
import { auth, readyAuth, watchAuth, loginWithEmail, registerWithEmail, signInWithGoogle, startPhoneRegistration, completePhoneRegistration, logoutUser } from './auth.js'
import { loadMyProfile, renderProfileWorkspace, bindProfileWorkspace, getMyKycSubmissionStatus, loadMyNotifications, subscribeMyNotifications, markMyNotificationRead } from './profile-ui.js'

const app = document.querySelector('#app')
const safeStorageGet = (storage, key) => { try { return window[storage].getItem(key) } catch { return null } }
const safeStorageSet = (storage, key, value) => { try { window[storage].setItem(key, value) } catch (error) { console.warn(`BIBYT ${storage} is unavailable:`, error) } }
const savedTrade = (() => { try { return JSON.parse(safeStorageGet('sessionStorage','bibyt-active-trade') || 'null') } catch { return null } })()
const savedTradeResult = (() => { try { return JSON.parse(safeStorageGet('sessionStorage','bibyt-trade-result') || 'null') } catch { return null } })()
let supportPending = false;
let supportMode = 'agent';
let supportPresenceTimer = null, supportPollTimer = null, supportTypingTimer = null, supportUnreadTimer = null;
let supportThreadId = null;
let unsubscribeNotifications = null;
const state = {
  tradeStage: savedTrade ? 'active' : savedTradeResult ? 'result' : 'choose',
  activeTrade: savedTrade, tradeResult: savedTradeResult, settlingTrade: false,
  page: 'home', homeAction: '', browserSearch: '', browserFilter: 'All assets', chartAsset: null, showWelcome: !safeStorageGet('sessionStorage', 'bibyt-visitor-choice'), supportOpen: false, marketFilter: 'All assets', search: '', markets: [],
  marketStatus: 'loading', lastUpdated: null, mobileMenu: false,
  user: null, profile: null, kycSubmitted: false, kycStatus: 'missing', notifications: [], notificationsOpen: false, isAdmin: false, adminTab: 'overview', authReady: false, authMode: 'login',
  selectedAsset: 'BTC', side: 'buy', orderType: 'market', amount: '100',
  quoteCurrency: 'USDT', watchlist: ['BTC', 'ETH', 'SOL'], investmentAmount: '100', tradeControls: null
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

const navItems = [{id:'home',label:'Home'},{id:'markets',label:'Markets'},{id:'trade',label:'Trade'},{id:'explore',label:'Browser'},{id:'wallet',label:'Wallet'}]
const ADMIN_API_URL = 'https://bibyt-admin-api.getachew21-inj-uni.workers.dev';
const bibytSupportPresenceStyle=document.createElement('style');bibytSupportPresenceStyle.textContent='.history-nav{display:flex;align-items:center;gap:6px;margin-left:12px}.history-nav-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:34px;padding:0 11px;border:1px solid #9a7b35;border-radius:9px;background:linear-gradient(180deg,#24211a,#15130f);color:#e8c66d;font:600 12px/1 inherit;cursor:pointer;transition:background .18s,border-color .18s,color .18s,transform .18s}.history-nav-button:hover{background:#3a301c;border-color:#e4bd57;color:#fff;transform:translateY(-1px)}.history-nav-button:focus-visible{outline:2px solid #e8c66d;outline-offset:2px}.history-nav-button span{letter-spacing:.01em}@media(max-width:760px){.history-nav{margin-left:auto;margin-right:8px;gap:4px}.history-nav-button{min-width:36px;min-height:36px;padding:0 9px}.history-nav-button span{display:none}}'+'.bibyt-presence-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#718096;margin-right:4px}.bibyt-presence-dot.online{background:#35c979;box-shadow:0 0 8px #35c97999}.bibyt-typing-dots{display:inline-flex;gap:3px;margin-right:5px;vertical-align:middle}.bibyt-typing-dots i{width:5px;height:5px;border-radius:50%;background:#39c9df;animation:bibytTypingPulse 1s infinite ease-in-out}.bibyt-typing-dots i:nth-child(2){animation-delay:.15s}.bibyt-typing-dots i:nth-child(3){animation-delay:.3s}@keyframes bibytTypingPulse{0%,60%,100%{opacity:.35;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}';document.head.append(bibytSupportPresenceStyle);
const AI_SUPPORT_API_URL = 'https://bibyt-ai-support.getachew21-inj-uni.workers.dev';
const money = (v,d=2) => Number.isFinite(v) ? new Intl.NumberFormat('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}).format(v) : '—'
const signed = v => Number.isFinite(v) ? `${v>=0?'+':''}${v.toFixed(2)}%` : '—'
const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const iconMarkup = item => `<span class="coin-icon ${item.tone}">${item.icon}</span>`
const getAsset = base => state.markets.find(m=>m.base===base) || featured.find(m=>m.base===base)
const statusText = () => state.marketStatus==='loading'?'Connecting to market data':state.marketStatus==='error'?'Market data connection needs attention':state.lastUpdated?`Updated ${state.lastUpdated.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`:'Market data connected'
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
function canUseTradeControls(amount, asset) {
 const controls=state.tradeControls;
 return Boolean(controls?.enabled===true && controls?.tradingAllowed!==false &&
  Array.isArray(controls.allowedAssets) && controls.allowedAssets.includes(String(asset||'').toUpperCase()) &&
  Number(amount)>=Number(controls.minOrderUsdt) && Number(amount)<=Number(controls.maxOrderUsdt));
}
function updateLimitOrderEstimate() {
 const side=document.querySelector('#limitOrderSide')?.value||'buy';
 const price=Number(document.querySelector('#limitOrderPrice')?.value);
 const usdtAmount=Number(document.querySelector('#limitOrderUsdtAmount')?.value);
 const quantity=price>0&&usdtAmount>0&&Number.isFinite(usdtAmount)
  ?Math.floor((usdtAmount/price+Number.EPSILON)*1e8)/1e8:0;
 const quantityInput=document.querySelector('#limitOrderQuantity');
 if(quantityInput)quantityInput.value=quantity>0?quantity.toFixed(8):'';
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
  if(note)note.textContent='Enter the USDT order amount and limit price. Quantity (BTC) will be calculated automatically.';
  return;
 }
 if(totalValue)totalValue.textContent=money(total,2)+' USDT';
 if(reserveValue)reserveValue.textContent=side==='buy'?money(total,2)+' USDT':money(quantity,8)+' '+state.selectedAsset;
 if(note)note.textContent=side==='buy'
  ? 'You are requesting '+money(quantity,8)+' '+state.selectedAsset+' and the server will verify and reserve '+money(total,2)+' USDT.'
  : 'You are offering '+money(quantity,8)+' '+state.selectedAsset+' and the server will verify and reserve that asset; estimated proceeds are '+money(total,2)+' USDT.';
}
function applyTradeControls() {
 const amount=Number(document.querySelector('#orderAmount')?.value||state.amount);
 const allowed=canUseTradeControls(amount,state.selectedAsset);
 const review=document.querySelector('[data-trade-review]');
 if(review)review.disabled=!allowed;
 const start=document.querySelector('[data-trade-start]');
 if(start)start.disabled=!state.tradeControls?.enabled;
 const note=document.querySelector('#tradeControlsNotice');
 if(note)note.textContent=state.tradeControls?.tradingAllowed===false
  ? 'Your BIBYT trading access is paused by administration.'
  : !state.tradeControls?.enabled
   ? 'Trade planning is currently paused by BIBYT administration.'
   : 'Planning only · No exchange order is placed and no wallet balance changes.';
 const limitButton=document.querySelector('[data-submit-limit-order]');
 if(limitButton)limitButton.disabled=!(state.user&&state.tradeControls?.tradingAllowed!==false&&state.tradeControls?.enabled===true&&state.tradeControls?.executionMode==='customer_orders');
 const limitNotice=document.querySelector('#limitOrderNotice');
 if(limitNotice)limitNotice.textContent=state.tradeControls?.tradingAllowed===false
  ? 'Your account is not currently permitted to place customer orders.'
  : state.tradeControls?.executionMode==='customer_orders'
   ? 'Customer order matching is enabled. Orders reserve the required asset until filled or cancelled.'
   : 'Order entry will open after matching and settlement are verified.';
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
  state.tradeControls=result.controls||{enabled:false,allowedAssets:[],minOrderUsdt:100,maxOrderUsdt:100000};
 }catch{
  if(state.user!==user||state.page!=='trade')return;
  state.tradeControls={enabled:false,allowedAssets:[],minOrderUsdt:100,maxOrderUsdt:100000};
 }
 applyTradeControls();
}
function renderTradeOrderPanel(current,price,estimate){
 const amount=Number(state.amount),tier=getInvestmentTier(amount),base=current?.base||state.selectedAsset;
 const sideLabel=state.side==='buy'?'Buy':'Sell';
 const priceText=price?(current?.quote||'USDT')+' '+money(price,price<1?5:2):'—';
 if(state.tradeStage==='active'&&state.activeTrade){
  const t=state.activeTrade,remaining=Math.max(0,Math.ceil((t.expiresAt-Date.now())/1000));
  return `<aside class="order-panel trade-ticket-panel"><div class="order-panel-head"><strong>Price timer</strong></div><div class="trade-ticket-market"><span>${escapeHtml(t.side.toUpperCase())} · ${escapeHtml(t.base)}/USDT</span><strong>${money(t.amount)} USDT</strong></div><div class="trade-countdown-card"><span class="eyebrow">TIME REMAINING</span><strong id="tradeCountdown">${remaining}s</strong><small>Entry price: ${money(t.entryPrice,priceDigits(t.entryPrice))} USDT</small></div><p class="trade-ticket-note">Reference prices only. No order was placed and no funds moved.</p></aside>`;
 }
 if(state.tradeStage==='result'&&state.tradeResult){
  const r=state.tradeResult,unavailable=r.status!=='settled',win=r.pnl>0,loss=r.pnl<0;
  return `<aside class="order-panel trade-ticket-panel"><div class="order-panel-head"><strong>Price result</strong></div><div class="trade-result-state ${win?'is-win':loss?'is-loss':'is-flat'}"><span>${unavailable?'RESULT UNAVAILABLE':win?'WIN':loss?'LOSS':'BREAK EVEN'}</span><strong>${unavailable?'—':(win?'+':'')+money(r.pnl)+' USDT'}</strong><small>${r.status==='settled'?'Calculated from reference-price movement':'Settlement unavailable'}</small></div><div class="order-summary"><div><span>Market</span><strong>${escapeHtml(r.base)}/USDT</strong></div><div><span>Direction</span><strong>${escapeHtml(r.side.toUpperCase())}</strong></div><div><span>Entry price</span><strong>${money(r.entryPrice,priceDigits(r.entryPrice))}</strong></div><div><span>Exit price</span><strong>${r.exitPrice?money(r.exitPrice,priceDigits(r.exitPrice)):'Unavailable'}</strong></div><div><span>Amount</span><strong>${money(r.amount)} USDT</strong></div></div><button type="button" class="button button-primary order-preview-button" data-trade-reset>New trade</button><p class="trade-ticket-note">Results use market reference prices only. No account balance is changed.</p></aside>`;
 }
 if(state.tradeStage==='confirm'&&tier){
  const t=state.pendingTrade||{amount,base,side:state.side,price};
  return `<aside class="order-panel trade-ticket-panel"><div class="order-panel-head"><strong>Confirm details</strong></div><div class="trade-confirm-direction ${t.side==='buy'?'confirm-buy':'confirm-sell'}">${t.side.toUpperCase()} ${escapeHtml(t.base)}/USDT</div><div class="order-summary"><div><span>Investment amount</span><strong>${money(t.amount)} USDT</strong></div><div><span>Plan tier</span><strong>${escapeHtml(tier.label)}</strong></div><div><span>Plan reference rate</span><strong>${tier.rate}%</strong></div><div><span>Countdown</span><strong>${tier.seconds} seconds</strong></div><div><span>Reference entry price</span><strong>${priceText}</strong></div></div><p class="trade-ticket-note" id="tradeControlsNotice">Checking BIBYT trade controls…</p><button type="button" class="button button-primary order-preview-button" data-trade-start ${state.tradeControls?.enabled===true?'':'disabled'}>Start price timer</button><button type="button" class="button button-quiet trade-secondary-button" data-trade-cancel>Back to edit</button></aside>`;
 }
 if(state.tradeStage==='configure'){
  return `<aside class="order-panel trade-ticket-panel"><div class="order-panel-head"><strong>${sideLabel} ${escapeHtml(base)}/USDT</strong></div><div class="trade-ticket-market"><span>Available balance</span><strong>USDT 0.00</strong></div><label class="field-label" for="orderAmount">Investment amount (USDT)</label><div class="amount-input-wrap"><input class="trade-input" id="orderAmount" type="number" min="100" step="0.01" value="${escapeHtml(state.amount)}" placeholder="Minimum 100 USDT"><span>USDT</span></div><div class="trade-plan-selection"><div class="eyebrow">INVESTMENT PLAN</div><div class="trade-plan-selected"><strong id="tradePlanName">${tier?escapeHtml(tier.label):'Enter at least 100 USDT'}</strong><span id="tradePlanMeta">${tier?tier.rate+'% reference · '+tier.seconds+' sec':'Select an amount to match a plan'}</span></div><div class="trade-plan-tier-options">${investmentTiers.map((p,i)=>'<div class="trade-plan-tier-chip '+(tier===p?'selected':'')+'"><strong>'+p.rate+'%</strong><small>'+p.seconds+' sec</small></div>').join('')}</div></div><div class="order-summary"><div><span>Market price</span><strong>${priceText}</strong></div><div><span>Estimated quantity</span><strong id="orderEstimate">${estimate?money(estimate,8)+' '+escapeHtml(base):'—'}</strong></div></div><p class="trade-ticket-note" id="tradeControlsNotice">Checking BIBYT trade controls…</p><button type="button" class="button button-primary order-preview-button" data-trade-review disabled>Review details</button><button type="button" class="button button-quiet trade-secondary-button" data-trade-cancel>Cancel</button></aside>`;
 }
 return `<aside class="order-panel trade-ticket-panel"><div class="order-panel-head"><strong>Trade plan</strong></div><p class="trade-ticket-intro">Choose Buy or Sell and set your investment amount.</p><div class="side-switch"><button type="button" data-side="buy" class="${state.side==='buy'?'active-buy':''}">Buy</button><button type="button" data-side="sell" class="${state.side==='sell'?'active-sell':''}">Sell</button></div><div class="trade-ticket-market"><span>Market</span><strong>${escapeHtml(base)}/USDT</strong></div><div class="order-summary"><div><span>Indicative price</span><strong>${priceText}</strong></div><div><span>Available balance</span><strong>USDT 0.00</strong></div></div><p class="trade-ticket-note">Select Buy or Sell to view the investment plan and countdown details.</p></aside>`;
}
function updateTradePlanPreview(){
 const amount=Number(document.querySelector('#orderAmount')?.value),tier=getInvestmentTier(amount),name=document.querySelector('#tradePlanName'),meta=document.querySelector('#tradePlanMeta'),estimate=document.querySelector('#orderEstimate'),price=getAsset(state.selectedAsset)?.price;
 if(name)name.textContent=tier?tier.label:(amount>0?'Minimum amount is 100 USDT':'Enter at least 100 USDT');
 if(meta)meta.textContent=tier?tier.rate+'% reference · '+tier.seconds+' sec':'No matching plan';
 if(estimate)estimate.textContent=price>0&&amount>0?money(amount/price,8)+' '+state.selectedAsset:'—';
 document.querySelectorAll('.trade-plan-tier-chip').forEach((el,i)=>el.classList.toggle('selected',!!tier&&investmentTiers[i]===tier));
 applyTradeControls();
}
function persistPreviewTrade(){
 safeStorageSet('sessionStorage','bibyt-active-trade',state.activeTrade?JSON.stringify(state.activeTrade):'');
 safeStorageSet('sessionStorage','bibyt-trade-result',state.tradeResult?JSON.stringify(state.tradeResult):'');
}
async function settlePreviewTrade(){
 if(!state.activeTrade||state.settlingTrade)return;
 state.settlingTrade=true;
 const t=state.activeTrade;
 try{
  const response=await fetch('https://data-api.binance.vision/api/v3/ticker/price?symbol='+encodeURIComponent(t.base+'USDT'),{cache:'no-store'});
  if(!response.ok)throw new Error('Market price unavailable');
  const quote=await response.json(),exitPrice=Number(quote.price);
  if(!(exitPrice>0&&t.entryPrice>0))throw new Error('Invalid market quote');
  const direction=t.side==='buy'?1:-1;
  const pnl=t.amount*((exitPrice-t.entryPrice)/t.entryPrice)*direction;
  state.tradeResult={status:'settled',base:t.base,side:t.side,amount:t.amount,entryPrice:t.entryPrice,exitPrice,pnl,settledAt:Date.now()};
 }catch(error){
  state.tradeResult={status:'unavailable',base:t.base,side:t.side,amount:t.amount,entryPrice:t.entryPrice,exitPrice:null,pnl:0,settledAt:Date.now()};
 }
 state.activeTrade=null;state.tradeStage='result';state.settlingTrade=false;persistPreviewTrade();render();
}
function updateTradeCountdown(){
 const t=state.activeTrade;if(!t)return;
 const remaining=Math.max(0,Math.ceil((t.expiresAt-Date.now())/1000));
 const output=document.querySelector('#tradeCountdown');if(output)output.textContent=remaining+'s';
 if(remaining===0)settlePreviewTrade();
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
 deposit:['Deposit','Select a coin and network. Check details before sending.', field('Asset','homeDepositAsset',select('homeDepositAsset',coins))+field('Network','homeDepositNetwork',select('homeDepositNetwork',network))+'<div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong id="homeSharedDepositAddress">Loading verified address…</strong><button class="button button-quiet wallet-copy-address" type="button" id="homeCopyDepositAddress" disabled>Copy address</button><small id="homeDepositAddressNote">Only send the selected asset on the matching network.</small></div><div class="wallet-deposit-qr" id="homeDepositQrPanel" hidden><span>SCAN TO DEPOSIT</span><img id="homeDepositQrImage" alt="Deposit address QR code" width="200" height="200" loading="lazy"><small>Confirm the selected asset and network before sending.</small></div>'+field('Expected amount','homeDepositAmount',amount('homeDepositAmount'))],
 withdraw:['Withdraw','Withdraw to a verified wallet address.',field('Asset','homeWithdrawAsset',select('homeWithdrawAsset',coins))+field('Network','homeWithdrawNetwork',select('homeWithdrawNetwork',network))+field('Destination address','homeWithdrawAddress',input('homeWithdrawAddress','Paste your wallet address'))+field('Amount','homeWithdrawAmount',amount('homeWithdrawAmount'))],
 'buy-crypto':['Buy Crypto','Buy with USDT or USDC.',field('Buy asset','homeBuyCryptoAsset',select('homeBuyCryptoAsset',coins.filter(x=>!['USDT','USDC'].includes(x[0]))))+field('Pay with','homeBuyCryptoPay',select('homeBuyCryptoPay',[['USDT','USDT'],['USDC','USDC']]))+field('Purchase amount','homeBuyCryptoAmount',amount('homeBuyCryptoAmount'))],
 'sell-crypto':['Sell Crypto','Sell for USDT or USDC.',field('Sell asset','homeSellCryptoAsset',select('homeSellCryptoAsset',coins.filter(x=>!['USDT','USDC'].includes(x[0]))))+field('Receive in','homeSellCryptoReceive',select('homeSellCryptoReceive',[['USDT','USDT'],['USDC','USDC']]))+field('Sale amount','homeSellCryptoAmount',amount('homeSellCryptoAmount'))],
 'buy-gold':['Buy Gold','Buy a supported gold asset.',field('Gold asset','homeBuyGoldAsset',select('homeBuyGoldAsset',[['PAXG','PAXG · PAX Gold'],['XAUT','XAUT · Tether Gold'],['XAUUSD','XAU/USD · Spot gold reference']]))+field('Pay with','homeBuyGoldPay',select('homeBuyGoldPay',[['USDT','USDT'],['USDC','USDC']]))+field('Purchase amount','homeBuyGoldAmount',amount('homeBuyGoldAmount'))],
 'sell-gold':['Sell Gold','Sell a supported gold asset.',field('Gold asset','homeSellGoldAsset',select('homeSellGoldAsset',[['PAXG','PAXG · PAX Gold'],['XAUT','XAUT · Tether Gold'],['XAUUSD','XAU/USD · Spot gold reference']]))+field('Receive in','homeSellGoldReceive',select('homeSellGoldReceive',[['USDT','USDT'],['USDC','USDC']]))+field('Sale amount','homeSellGoldAmount',amount('homeSellGoldAmount'))],
 convert:['Convert','Choose assets and amount.',field('From asset','homeConvertFrom',select('homeConvertFrom',coins))+field('To asset','homeConvertTo',select('homeConvertTo',coins.filter(x=>x[0]!=='USDT')))+field('Amount','homeConvertAmount',amount('homeConvertAmount'))],
 history:['Transaction history','Transaction records will appear here when available.','<div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div><div class="wallet-history-empty">No transaction records to display.</div>']
 };
 const cfg=configs[action];if(!cfg)return '';
 const isHistory=action==='history';
 return '<section class="home-action-workspace wallet-panel" id="homeActionWorkspace"><div class="wallet-panel-heading"><div><span class="eyebrow">HOME · ACTION</span><h2>'+cfg[0]+'</h2></div><button class="button button-quiet" data-home-action-close>Back to quick actions</button></div><p class="wallet-helper">'+cfg[1]+'</p><div class="home-action-fields">'+cfg[2]+'</div>'+(isHistory?'':'<button class="button button-primary wallet-submit wallet-submit-'+action+'" type="button" data-service-preview="'+action+'">Continue</button><p class="wallet-security-note">Please try this service again shortly. No request has been submitted.</p>')+'</section>';
}
async function loadHomeTransactionHistory(){
 const root=document.querySelector('#homeActionWorkspace');
 const mount=root?.querySelector('.home-action-fields');
 if(!root||!mount||state.homeAction!=='history')return;
 if(!state.user){mount.innerHTML='<p class="wallet-helper">Log in to view your transaction history.</p>';return}
 mount.innerHTML='<p class="wallet-helper">Loading your account activity…</p>';
 try{
  const token=await state.user.getIdToken();
  const response=await fetch(ADMIN_API_URL+'/wallet/account',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.success!==true)throw new Error(result.error||'Please refresh to load your transaction history.');
  const ledger=Array.isArray(result.transactions)?result.transactions:[];
  const requests=Array.isArray(result.requests)?result.requests:[];
  const pending=requests.filter(item=>item.status!=='approved'||!ledger.some(entry=>entry.requestId===item.id));
  const activity=[...ledger.map(item=>({...item,displayStatus:item.status||'completed'})),...pending.map(item=>({...item,displayStatus:item.status||'pending'}))]
   .sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))).slice(0,50);
  mount.innerHTML=activity.length
   ? '<div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div>'+activity.map(item=>{
      const date=item.createdAt?new Date(item.createdAt).toLocaleString():'—';
      const amount=Number(item.amount)||0;
      const signed=Number.isFinite(Number(item.signedAmount))?(Number(item.signedAmount)>0?'+':'')+money(Number(item.signedAmount),6):money(amount,6);
      return '<div class="wallet-history-row"><span>'+escapeHtml(item.type||'wallet')+'</span><span>'+escapeHtml(item.asset||'—')+'</span><span>'+signed+'</span><span>'+escapeHtml(item.displayStatus)+'</span><span>'+escapeHtml(date)+'</span></div>';
     }).join('')
   : '<div class="wallet-history-empty">No transaction records to display.</div>';
 }catch(error){
  mount.innerHTML='<p class="wallet-helper">'+escapeHtml(error.message)+'</p>';
 }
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
 const unreadCount=state.notifications.filter(n=>n.read!==true).length
 app.innerHTML=`
 <div class="app-shell">
  <header class="topbar">
   <a class="brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a>
   <div class="history-nav" role="group" aria-label="Page history">
    <button class="history-nav-button" id="historyBack" type="button" aria-label="Go back" title="Go back">‹ <span>Back</span></button>
    <button class="history-nav-button" id="historyForward" type="button" aria-label="Go forward" title="Go forward"><span>Forward</span> ›</button>
   </div>
   <button class="mobile-menu-toggle" id="mobileMenuToggle" aria-label="Toggle navigation">☰</button>
   <nav class="main-nav ${state.mobileMenu?'open':''}" aria-label="Main navigation">${navItems.filter(n=>state.user?(n.id!=='admin'||state.isAdmin):['home','markets','explore'].includes(n.id)).map(n=>`<button class="nav-link ${state.page===n.id?'active':''}" data-page="${n.id}">${n.label}</button>`).join('')}</nav>
   <div class="top-actions"><button class="icon-button" id="themeToggle" aria-label="Toggle theme">◐</button>${state.user?`<button class="icon-button account-dashboard-button" data-page="profile" aria-label="Open my dashboard and profile" title="My dashboard">👤</button><button class="icon-button notification-bell ${unreadCount?'has-unread':''}" data-action="notifications" aria-label="${unreadCount?unreadCount+' unread notifications':'Notifications'}">🔔<span class="notification-count">${unreadCount>99?'99+':unreadCount||''}</span></button><span class="signed-in-label">${escapeHtml(state.user?.email||'Account')}</span><button class="button button-quiet" data-action="logout">Log out</button>`:`<button class="button button-quiet" data-action="login">Log in</button><button class="button button-primary" data-action="signup">Create account <span>↗</span></button>`}</div>
  </header>
  ${state.user&&state.notificationsOpen?`<section class="notification-drawer"><div class="account-panel-heading"><div><span class="eyebrow">ACCOUNT INBOX</span><h2>Notifications</h2></div><button class="button button-outline" data-action="notifications">Close</button></div>${state.notifications.length?state.notifications.map(n=>`<article class="notification-row"><div><strong>${escapeHtml(n.title||'Account update')}</strong><small>${escapeHtml(n.body||n.message||'')}${n.createdAt?.toDate?' · '+n.createdAt.toDate().toLocaleString():''}</small></div>${n.read?'<span class="account-status">Read</span>':`<button class="button button-outline" data-mark-notification="${escapeHtml(n.id)}">Mark read</button>`}</article>`).join(''):'<p class="account-note">No notifications yet.</p>'}</section>`:''}
  <main>
   <section class="page-section ${state.page==='home'||(!state.user&&['trade','wallet','profile','admin'].includes(state.page))?'visible':''}" id="page-home">
    <div class="hero-section"><div class="hero-copy"><div class="eyebrow"><span class="live-dot"></span> DIGITAL ASSET MARKETS</div><h1>Discover markets.<br><span>Invest with clarity.</span></h1><p class="hero-description">${state.user?'Track crypto and gold prices, fund your account and explore trading opportunities in one clear workspace.':'Track crypto and gold prices, compare market movements and explore BIBYT before creating an account.'}</p>${state.user?'<div class="hero-actions"><button class="button button-primary button-large home-add-funds" data-home-action="deposit">＋ Add funds</button><button class="button button-outline button-large home-start-trading" data-page="trade">Start trading <span>→</span></button></div>':'<div class="hero-actions"><button class="button button-outline button-large" data-page="markets">Explore markets <span>→</span></button></div>'}<div class="hero-note"><span class="shield-icon">◇</span> Market insights for informed decisions. Trading involves risk.</div></div></div>
    <section class="home-quick-section ${state.user?'':'visitor-quick-hidden'}"><div class="home-quick-heading"><div><div class="eyebrow">QUICK ACTIONS</div><h2>Manage your assets</h2><p>Access funding, trading tools and account activity.</p></div><button class="text-link" data-page="markets">Explore all markets →</button></div><div class="home-quick-grid">
<button class="home-quick-card" data-home-action="deposit"><span class="home-quick-icon">↓</span><strong>Deposit</strong><small>Choose coin, network and amount</small><b>Open deposit ↗</b></button>
<button class="home-quick-card" data-home-action="withdraw"><span class="home-quick-icon">↑</span><strong>Withdraw</strong><small>Choose coin, network and destination</small><b>Open withdrawal ↗</b></button>
<button class="home-quick-card" data-home-action="buy-crypto"><span class="home-quick-icon">₿</span><strong>Buy Crypto</strong><small>Choose asset and amount</small><b>Buy</b></button>
<button class="home-quick-card" data-home-action="buy-gold"><span class="home-quick-icon">Au</span><strong>Buy Gold</strong><small>Choose gold asset and amount</small><b>Buy gold ↗</b></button>
<button class="home-quick-card" data-home-action="sell-crypto"><span class="home-quick-icon">↗</span><strong>Sell Crypto</strong><small>Choose asset and amount</small><b>Sell</b></button>
<button class="home-quick-card" data-home-action="sell-gold"><span class="home-quick-icon">Au</span><strong>Sell Gold</strong><small>Choose gold asset and sale amount</small><b>Sell gold ↗</b></button>
<button class="home-quick-card" data-home-action="convert"><span class="home-quick-icon">⇄</span><strong>Convert</strong><small>Swap assets</small><b>Convert</b></button>
<button class="home-quick-card" data-home-action="history"><span class="home-quick-icon">▤</span><strong>History</strong><small>Review account activity</small><b>View history ↗</b></button>
<button class="home-quick-card" data-page="markets"><span class="home-quick-icon">⌁</span><strong>Markets</strong><small>Crypto and gold prices</small><b>Open markets ↗</b></button>
<button class="home-quick-card" data-page="wallet"><span class="home-quick-icon">◈</span><strong>Wallet</strong><small>Balances and wallet services</small><b>Open wallet ↗</b></button>
</div>${state.homeAction?renderHomeAction(state.homeAction):''}</section>
    <section class="home-market-panel"><div class="home-market-heading"><div><div class="eyebrow">MARKET MOVERS</div><h2>Hot markets</h2><p>Follow live prices and daily market changes.</p></div><span class="market-live-tag"><span class="live-dot"></span> LIVE DATA</span></div><div class="hot-coins-strip"><div class="hot-coins-track" id="hotCoinsTrack">Loading market movers…</div></div></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">MARKET SNAPSHOT</div><h2>Markets at a glance</h2><p>Public market prices, refreshed automatically.</p></div><button class="text-link" data-page="markets">View all markets →</button></div><div class="asset-card-grid">${cards.length?cards.slice(0,4).map(assetCard).join(''):'<div class="loading-card">Connecting to public market data…</div>'}</div><div class="data-footnote"><span class="live-dot"></span><span>${statusText()}</span><span class="footnote-spacer"></span><span>Live market insights · Trade responsibly</span></div></section>
    <section class="section-block"><div class="section-heading"><div><div class="eyebrow">THE BIBYT EXPERIENCE</div><h2>Markets, tools and insight</h2><p>Explore the platform before creating an account.</p></div></div><div class="feature-grid"><article class="feature-card"><span class="feature-icon blue">⌁</span><h3>Market discovery</h3><p>Compare crypto assets and gold with clear pricing and market movement.</p><button class="text-link" data-page="markets">Explore markets →</button></article><article class="feature-card"><span class="feature-icon violet">◷</span><h3>Trading workspace</h3><p>Review charts, market depth and risk information.</p><button class="text-link" data-page="trade">Explore trading →</button></article></div></section>
   </section>
   <section class="page-section ${state.page==='markets'?'visible':''}" id="page-markets"><div class="page-heading"><div><div class="eyebrow">DISCOVER DIGITAL ASSETS</div><h1>Markets</h1><p>Follow cryptocurrency markets and gold in one place.</p></div><div class="market-live-status"><span class="live-dot"></span><span>${statusText()}</span></div></div><div class="market-toolbar"><div class="filter-tabs">${['All assets','Crypto','Gold'].map(f=>`<button class="filter-tab ${state.marketFilter===f?'selected':''}" data-filter="${f}">${f}</button>`).join('')}</div><label class="search-box"><span>⌕</span><input id="marketSearch" value="${escapeHtml(state.search)}" placeholder="Search assets" aria-label="Search assets"><kbd>/</kbd></label></div><div class="market-table-wrap"><div class="market-table-head"><span>#</span><span>Asset</span><span>Last price</span><span>24h change</span><span>24h volume</span><span></span></div><div id="marketRows">${marketTable()}</div></div><section class="gold-quote-panel"><div class="gold-quote-heading"><div><div class="eyebrow">PRECIOUS METALS</div><h2>Gold market · XAU</h2><p>Indicative spot price per troy ounce and gram.</p></div><span class="gold-live-tag">SPOT REFERENCE</span></div><div class="gold-pair-grid">${['USD','EUR','GBP'].map(q=>{const a=state.markets.find(m=>m.base==='XAU'+q);const v=a?.price;return '<button class="gold-pair-card" data-chart="XAU'+q+'"><span class="gold-pair-label">XAU / '+q+'</span><strong>'+(v?' '+q+' '+money(v,2):'—')+'</strong><small>Per troy ounce</small><b>'+(v?q+' '+money(v/31.1034768,2):'—')+' / gram</b><em>Open gold chart ↗</em></button>'}).join('')}</div><p class="table-disclaimer">Gold values are indicative. Currency conversions use a separate reference FX feed; rates and market availability may be delayed.</p></section><p class="table-disclaimer">Market prices are indicative and may update with delays. Confirm current quotes with your trading venue before placing an order.</p></section>
   <section class="page-section ${state.page==='trade'&&state.user?'visible':''}" id="page-trade">
    <div class="page-heading"><div><div class="eyebrow">ADVANCED TRADING WORKSPACE</div><h1>Trade</h1><p>View market prices and plan trades.</p></div></div>
    <div class="trade-layout">
     <div class="trade-main">
      <div class="trade-marketbar"><label for="tradeAsset">Market</label><select id="tradeAsset">${state.markets.map(m=>'<option value="'+m.base+'" '+(state.selectedAsset===m.base?'selected':'')+'>'+m.base+(m.quote?'/'+m.quote:'/USDT')+'</option>').join('')}</select><strong>${price?(current?.quote||'USD')+' '+money(price,price<1?5:2):'Price loading'}</strong></div>
      <div class="trade-chart-orderbook"><div class="trade-chart-frame" id="tradeChartFrame"><div class="chart-loading">Loading market chart…</div></div><aside class="live-orderbook" aria-label="Binance public spot order book"><div class="orderbook-heading"><div><strong>Order book</strong><small id="orderBookVenue">Binance spot · public feed</small></div><span class="book-live-indicator"><i></i> LIVE SNAPSHOT</span></div><div class="orderbook-columns"><span>Price (USDT)</span><span>Amount</span><span>Total</span></div><div class="orderbook-side-label asks-label">Sell orders · asks</div><div id="orderBookAsks" class="orderbook-rows"><p class="orderbook-message">Connecting to order book…</p></div><div class="orderbook-mid-price"><span id="orderBookSpread">Spread —</span><strong id="orderBookMid">—</strong></div><div class="orderbook-side-label bids-label">Buy orders · bids</div><div id="orderBookBids" class="orderbook-rows"><p class="orderbook-message">Waiting for market data…</p></div><p class="orderbook-footnote" id="orderBookStatus">Public exchange depth snapshot. Refreshes every 5 seconds; not an execution feed.</p></aside></div>
      <section class="customer-orders-panel" aria-label="BIBYT customer order book and order history">
       <div class="customer-orders-grid">
        <article class="customer-orders-card"><div class="customer-orders-head"><div><span class="eyebrow">CUSTOMER LIQUIDITY</span><h3>BIBYT order book</h3></div><span class="customer-orders-tag">Customer orders</span></div><p class="customer-orders-note">Limit orders placed by BIBYT customers. Customer identities are never shown.</p><div class="customer-book-columns"><span>Side</span><span>Price (USDT)</span><span>Remaining</span></div><div id="bibytBookAsks" class="customer-book-list"><p class="orderbook-message">Loading customer orders…</p></div><div id="bibytBookBids" class="customer-book-list"><p class="orderbook-message">Loading customer orders…</p></div><p class="customer-orders-status" id="bibytBookStatus">Connecting to BIBYT order book…</p></article>
        <article class="customer-orders-card"><div class="customer-orders-head"><div><span class="eyebrow">YOUR ACCOUNT</span><h3>My orders</h3></div><span class="customer-orders-tag">Private history</span></div><p class="customer-orders-note">Your own order records and current status.</p><div class="customer-book-columns my-orders-columns"><span>Market / side</span><span>Price</span><span>Status</span><span>Action</span></div><div id="myOrderRows" class="my-order-list"><p class="orderbook-message">Loading your orders…</p></div><p class="customer-orders-status" id="myOrderStatus">Retrieving your order history…</p></article>
        <article class="customer-orders-card customer-limit-order-card"><div class="customer-orders-head"><div><span class="eyebrow">CUSTOMER TRADING</span><h3>Place a limit order</h3></div><span class="customer-orders-tag">BIBYT matching</span></div><p class="customer-orders-note">Set your price and quantity. Orders are matched only with other BIBYT customers at the resting customer's price.</p><label class="field-label" for="limitOrderSide">Order side</label><select id="limitOrderSide" class="trade-input"><option value="buy" ${state.side==='buy'?'selected':''}>Buy ${escapeHtml(state.selectedAsset)}</option><option value="sell" ${state.side==='sell'?'selected':''}>Sell ${escapeHtml(state.selectedAsset)}</option></select><label class="field-label" for="limitOrderPrice">Limit price (USDT)</label><input id="limitOrderPrice" class="trade-input" type="number" min="0.000001" step="0.000001" value="${price?escapeHtml(String(price)):''}" placeholder="Enter limit price"><label class="field-label" for="limitOrderUsdtAmount">Order amount (USDT)</label><input id="limitOrderUsdtAmount" class="trade-input" type="number" min="0.01" step="0.01" placeholder="Enter amount in USDT"><label class="field-label" for="limitOrderQuantity">Quantity (${escapeHtml(state.selectedAsset)}) · calculated automatically</label><input id="limitOrderQuantity" class="trade-input" type="number" min="0.00000001" step="0.00000001" placeholder="Calculated quantity" readonly aria-readonly="true"><div class="order-summary limit-order-estimate" id="limitOrderCalculation"><div><span id="limitOrderTotalLabel">Estimated order value</span><strong id="limitOrderTotal">—</strong></div><div><span id="limitOrderReserveLabel">Balance to reserve</span><strong id="limitOrderReserve">—</strong></div></div><p class="customer-orders-status" id="limitOrderCalcNote">Enter a limit price and quantity to calculate your order.</p><p class="customer-orders-status" id="limitOrderNotice">${state.tradeControls?.executionMode==='customer_orders'?'Customer order matching is enabled.':'Order entry will open after matching and settlement are verified.'}</p><button type="button" class="button button-primary customer-limit-submit" data-submit-limit-order ${state.tradeControls?.executionMode==='customer_orders'&&state.user?'':'disabled'}>Place limit order</button></article>
       </div>
      </section>
      <div class="trade-market-info"><div><strong>Market information</strong><span>Public reference data</span></div><p>Market prices, spreads and liquidity vary by venue. Gold currency pairs use indicative spot and FX reference rates.</p></div>
     </div>
     ${renderTradeOrderPanel(current,price,estimate)}
    </div>
    <section class="trade-plan-section">
     <div class="section-heading"><div><div class="eyebrow">PLAN BEFORE YOU TRADE</div><h2>Trading plan builder</h2><p>Set a timeframe and risk limits for a trade idea. Market information is general and is not personalized financial advice; outcomes are never guaranteed.</p></div></div>
     <div class="trade-plan-grid">
      <article class="trade-plan-card"><label class="field-label" for="planHorizon">Trading timeframe</label><select id="planHorizon" class="trade-input"><option value="Scalp · 5–15 minutes">Scalp · 5–15 minutes</option><option value="Intraday · 1–4 hours" selected>Intraday · 1–4 hours</option><option value="Swing · 1–5 days">Swing · 1–5 days</option><option value="Position · 1–4 weeks">Position · 1–4 weeks</option></select><label class="field-label" for="planRisk">Maximum planned risk</label><select id="planRisk" class="trade-input"><option value="0.5">0.5% of planned capital</option><option value="1" selected>1% of planned capital</option><option value="2">2% of planned capital</option></select></article>
      <article class="trade-plan-card"><label class="field-label" for="planStop">Stop-loss distance (%)</label><input class="trade-input" id="planStop" type="number" min="0.1" max="50" step="0.1" value="2"><label class="field-label" for="planTarget">Take-profit target distance (%)</label><input class="trade-input" id="planTarget" type="number" min="0.1" max="100" step="0.1" value="4"></article>
      <article class="trade-plan-card"><span class="eyebrow">RISK / REWARD ESTIMATE</span><strong id="planRiskReward" class="plan-ratio">2.00 : 1</strong><p id="planRiskNote">A 2% stop and 4% target imply a 2:1 planned reward-to-risk ratio before fees, slippage and gaps.</p><button type="button" class="button button-outline" data-plan-preview>Review trading plan</button></article>
     </div>
     <p class="table-disclaimer">Stop-loss orders cannot guarantee a specific exit price during gaps or volatile markets. A plan does not remove the risk of losing some or all of the amount committed.</p>
    </section>
    <section class="investment-plan-section">
     <div class="section-heading"><div><div class="eyebrow">BIBYT INVESTMENT TIERS</div><h2>Investment plan</h2><p>Enter an amount in USDT to see the matching tier, stated percentage and expiry duration.</p></div></div>
     <div class="investment-plan-layout">
      <article class="investment-calculator">
       <label class="field-label" for="investmentAmount">Investment amount (USDT)</label>
       <input class="trade-input" id="investmentAmount" type="number" min="0" step="0.01" value="${escapeHtml(state.investmentAmount)}" placeholder="Enter at least 100 USDT">
       <div class="investment-result-grid">
        <div><span>Matched tier</span><strong id="investmentLevel">${investmentTier?investmentTier.label:'Available balance is below the amount entered'}</strong></div>
        <div><span>Stated rate</span><strong id="investmentRate">${investmentTier?investmentTier.rate+'% estimated':'—'}</strong></div>
        <div><span>Expiry duration</span><strong id="investmentExpiry">${investmentTier?investmentTier.seconds+' seconds':'—'}</strong></div>
        <div><span>Estimated amount</span><strong id="investmentEstimate">${investmentEstimate===null?'—':money(investmentEstimate)+' USDT'}</strong></div>
        <div class="investment-result-total"><span>Estimated total</span><strong id="investmentTotal">${investmentEstimate===null?'—':money(investmentAmount+investmentEstimate)+' USDT'}</strong></div>
       </div>
       <p class="investment-disclaimer">Plan estimates only. Returns are not guaranteed. No funds or payouts are processed.</p>
      </article>
      <div class="investment-tier-list">${investmentTiers.map((tier,i)=>'<div class="investment-tier-row"><span class="investment-tier-number">'+(i+1)+'</span><span class="investment-tier-amount">'+tier.label+'</span><strong>'+tier.rate+'%</strong><small>'+tier.seconds+' sec</small></div>').join('')}</div>
     </div>
    </section>
    <section class="trade-insights-section">
     <div class="section-heading"><div><div class="eyebrow">TRADE INSIGHTS</div><h2>Trade insights &amp; recommendations</h2><p>Use these checks to review market conditions before making a decision.</p></div></div>
     <div class="trade-insights-grid">
      <article class="trade-insight-card"><span class="trade-insight-number">01</span><strong>Confirm the trend</strong><p>Review the selected market, recent price direction and volume. Avoid relying on a single candle or signal.</p></article>
      <article class="trade-insight-card"><span class="trade-insight-number">02</span><strong>Wait for a clear setup</strong><p>Define your entry, invalidation level and target before choosing Buy or Sell. Do not chase sudden price moves.</p></article>
      <article class="trade-insight-card"><span class="trade-insight-number">03</span><strong>Protect your balance</strong><p>Set a maximum acceptable loss, use an amount you can afford to lose and reassess during volatile conditions.</p></article>
     </div>
     <p class="trade-insights-disclaimer">General educational information only, not a prediction or a guarantee of results.</p>
    </section>
    <section class="trade-controls-section"><div class="eyebrow">EXECUTION READINESS</div><h2>Before live trading</h2><div class="trade-controls-grid"><article><strong>Risk controls</strong><p>Live orders require secure balance checks, position limits, market validation and auditable execution.</p></article><article><strong>Supported markets</strong><p>Crypto spot pairs and XAU/USD, XAU/EUR and XAU/GBP market references are available for exploration.</p></article><article><strong>Trade history</strong><p>Verified order status and settlement records must be stored securely before live trading is enabled.</p></article></div></section>
   </section>
   <section class="page-section ${state.page==='profile'&&state.user?'visible':''}" id="page-profile"><div class="page-heading"><div><div class="eyebrow">ACCOUNT DASHBOARD</div><h1>My Dashboard &amp; Profile</h1><p>Manage your personal information, identity verification, privacy, notification preferences and account security.</p></div></div><div id="profileWorkspace"></div></section>
   <section class="page-section ${state.page==='wallet'&&state.user?'visible':''}" id="page-wallet"><div class="page-heading"><div><div class="eyebrow">PRIVATE ACCOUNT AREA</div><h1>Wallet</h1><p>Manage your assets and review wallet services from one secure workspace.</p></div></div>${renderWalletView()}</section>
   ${renderDepositView(state.page==='deposit'&&state.user)}
   ${renderWithdrawView(state.page==='withdraw'&&state.user)}
   <section class="page-section ${state.page==='explore'?'visible':''}" id="page-explore">
    <div class="page-heading"><div><div class="eyebrow">BIBYT MARKET EXPLORER</div><h1>Crypto &amp; Gold Explorer</h1><p>Explore crypto, stablecoins and gold-backed assets. Compare USDT prices and 24-hour market movement.</p></div><span class="market-live-status"><span class="live-dot"></span>${statusText()}</span></div>
    <div class="browser-discovery-panel"><div class="browser-search-row"><label class="search-box browser-search-box"><span>⌕</span><input id="browserSearch" value="${escapeHtml(state.browserSearch)}" placeholder="Search by coin name or symbol (e.g. Bitcoin, BTC)" aria-label="Search coins"><button type="button" id="clearBrowserSearch" class="browser-clear-search" ${state.browserSearch?'':'hidden'}>Clear</button></label><span class="browser-result-count">${browserRows().length} assets</span></div>
    <div class="browser-category-tabs">${['All assets','Crypto','Stablecoins','Gold','DeFi','Layer 1','Layer 2','Meme','Gaming & Metaverse','Other crypto'].map(f=>`<button class="filter-tab ${state.browserFilter===f?'selected':''}" data-browser-filter="${f}">${f}</button>`).join('')}</div>
    <div class="browser-coin-list-head"><span>ASSET</span><span>LAST PRICE</span><span>24H CHANGE</span><span>WATCHLIST</span></div><div id="browserCoinRows">${browserCoinList()}</div></div>
    <div class="browser-secondary-grid"><article class="workspace-panel"><div class="eyebrow">YOUR WATCHLIST</div><h2>Saved coins</h2><p>Keep an eye on the assets you follow. Use the Watchlist button beside any coin to add or remove it.</p><div class="workspace-points"><span>Quick access</span><span>Personal selection</span><span>Market tracking</span></div></article><article class="workspace-panel"><div class="eyebrow">BLOCKCHAIN TOOLS</div><h2>Network explorer</h2><p>Search a transaction ID, wallet address or block number on the relevant network explorer. Never enter a recovery phrase or private key.</p><div class="workspace-points"><span>Transaction lookup</span><span>Wallet address lookup</span><span>Block lookup</span></div><p class="browser-tool-note">Network-specific explorer links and verified on-chain results can be connected in a later step.</p></article></div>
   </section>
  </main>
  <section class="page-section ${state.page==='admin'&&state.isAdmin?'visible':''}" id="page-admin">${state.isAdmin?renderAdminView(state.user,state.adminTab):''}</section>
  <footer class="site-footer"><div class="footer-main"><a class="brand footer-brand" href="#home" data-page="home"><span class="brand-mark">B</span><span>BIBYT</span></a><p>Explore cryptocurrency and gold markets with clear tools for your next move.</p></div><nav class="footer-links" aria-label="Footer navigation"><a href="#home" data-page="home">Home</a><a href="#markets" data-page="markets">Markets</a><a href="#trade" data-page="trade">Trade</a><a href="#wallet" data-page="wallet">Wallet</a></nav><div class="footer-bottom"><span>© ${new Date().getFullYear()} BIBYT Exchange</span><span>Digital assets involve risk. Review details before trading.</span></div></footer>
 </div>
 <div class="chart-modal" id="chartModal" aria-hidden="true"><div class="chart-backdrop" data-close-chart></div><div class="chart-dialog"><div class="chart-dialog-head"><div><span class="eyebrow">MARKET CHART</span><h2 id="chartTitle">Asset chart</h2></div><button class="icon-button" data-close-chart>✕</button></div><div id="chartMarketSnapshot" class="chart-market-snapshot"></div><div id="chartMount" class="chart-mount"></div><div class="chart-action-row"><p class="chart-note">Public market chart and 24-hour movement. This is market information, not a trading recommendation.</p><button type="button" class="button button-primary" id="chartBuyCoin">Buy Coin</button></div></div></div><div class="visitor-welcome" id="visitorWelcome"><div class="welcome-backdrop"></div><div class="welcome-card"><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow">WELCOME TO BIBYT</div><h2>Your market journey<br><span>starts here.</span></h2><p>Sign in or create an account for your personal BIBYT experience. Or continue as a visitor to explore public cryptocurrency and gold markets.</p><div class="welcome-actions"><button class="button button-primary" id="welcomeLogin">Log in</button><button class="button button-outline" id="welcomeSignup">Create account</button></div><button class="visitor-continue" id="welcomeGuest">Continue exploring markets ↗</button><div class="welcome-safe">Private account information stays protected.</div></div></div><button class="support-launcher ${state.page==='home'?'support-home-visible':''}" id="supportLauncher" type="button" aria-label="Open BIBYT support" title="BIBYT Support"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="12" width="4" height="7" rx="2"/><rect x="17" y="12" width="4" height="7" rx="2"/><path d="M17 19a5 5 0 0 1-5 3h-1"/></svg><span class="support-unread-count" id="supportUnreadCount" hidden></span></button><section class="support-panel" id="supportPanel" aria-label="BIBYT Support chat"><div class="support-head"><strong>BIBYT Support</strong><button id="supportClose" type="button" aria-label="Close support">×</button></div><div class="support-mode-switch" style="display:flex;gap:8px;padding:10px 14px;border-bottom:1px solid rgba(140,160,180,.18)"><button id="supportAiMode" type="button" class="support-mode-button" style="flex:1;padding:9px 10px;border:1px solid rgba(140,160,180,.35);border-radius:9px;background:transparent;color:inherit">AI Support</button><button id="supportAgentMode" type="button" class="support-mode-button active" style="flex:1;padding:9px 10px;border:1px solid rgba(140,160,180,.35);border-radius:9px;background:rgba(40,190,120,.14);color:inherit">Talk to an agent</button></div><details class="support-faq"><summary>Common topics</summary><div class="support-faq-list"><button type="button" data-faq="I need help with a withdrawal. Please explain the withdrawal steps, supported network, fees and current status.">Withdraw</button><button type="button" data-faq="I need help making a deposit. Please explain how to choose the correct network and check my deposit status.">Deposit</button><button type="button" data-faq="I need help with KYC identity verification, required documents and my verification status.">KYC</button><button type="button" data-faq="I need help with registration or creating my BIBYT account.">Registration</button></div></details><div class="support-chat" id="supportChat" aria-live="polite"><p class="bot-message">Welcome to BIBYT Support. Choose a common question, use AI Support, or talk to an agent. You can also write your message below.</p></div><form class="support-compose" id="supportForm"><input id="supportInput" maxlength="4000" autocomplete="off" placeholder="Ask BIBYT Support…" aria-label="Your support question" required><button type="submit" aria-label="Send message">↑</button></form><small class="support-disclaimer">Never share passwords, one-time codes, private keys or recovery phrases.</small></section><div class="auth-modal" id="authModal" aria-hidden="true"><div class="auth-backdrop" data-close-auth></div><form class="auth-card" id="authForm" novalidate><button type="button" class="auth-close" data-close-auth aria-label="Close">×</button><div class="welcome-brand"><span class="brand-mark">B</span> BIBYT</div><div class="eyebrow" id="authEyebrow">SECURE ACCOUNT ACCESS</div><h2 id="authTitle">Create your BIBYT account</h2><p id="authDescription">Create an account to access your private BIBYT area.</p><div id="authNameFields" class="auth-name-grid"><div><label class="auth-label" for="authFirstName">First name</label><input id="authFirstName" class="auth-input" type="text" autocomplete="given-name" maxlength="60" placeholder="First name"></div><div><label class="auth-label" for="authLastName">Last name</label><input id="authLastName" class="auth-input" type="text" autocomplete="family-name" maxlength="60" placeholder="Last name"></div></div><label class="auth-label" for="authEmail" id="authContactLabel">Email address or phone number</label><input id="authEmail" class="auth-input" type="text" autocomplete="username" required placeholder="name@example.com or +country code"><div id="authPasswordGroup"><label class="auth-label" for="authPassword">Password</label><div class="auth-password-wrap"><input id="authPassword" class="auth-input" type="password" autocomplete="new-password" minlength="8" placeholder="At least 8 characters"><button type="button" id="authPasswordToggle" class="auth-password-toggle" aria-label="Show password" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></div><p class="auth-field-hint" id="authPasswordHint">Use at least 8 characters.</p></div><div id="authReferralGroup"><label class="auth-label" for="authReferral">Referral code <span>(Optional)</span></label><input id="authReferral" class="auth-input" type="text" maxlength="40" autocomplete="off" placeholder="Enter referral code"></div><div id="authPhoneCodeGroup" hidden><label class="auth-label" for="authPhoneCode">Verification code</label><input id="authPhoneCode" class="auth-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="Enter SMS code"></div><div id="recaptcha-container"></div><p class="auth-error" id="authError" role="alert"></p><button class="button button-primary auth-submit" id="authSubmit" type="submit">Create account</button><div class="auth-divider"><span>or</span></div><button type="button" class="auth-google" id="authGoogle"><span class="google-g">G</span><span id="authGoogleLabel">Register with Google</span></button><button class="auth-switch" id="authSwitch" type="button">Already have an account? Log in</button><p class="auth-privacy">Your account is protected by Firebase Authentication. Never share your password.</p></form></div><div class="toast" id="toast" role="status" aria-live="polite"></div>`
 const profileMount=document.querySelector('#profileWorkspace')
 if(profileMount)profileMount.innerHTML=renderProfileWorkspace({user:state.user,profile:state.profile||{}})
 bindProfileWorkspace({
  requireKyc: Boolean(state.user && !state.isAdmin && !state.kycSubmitted),
  onSaved:async()=>{state.profile=await loadMyProfile();render()},
  onKycSubmitted:async()=>{state.kycSubmitted=true;state.kycStatus='pending';state.page='home';state.homeAction='';history.replaceState({page:'home'},'',location.pathname+'#home');render();showToast('Identity documents submitted. You can now explore BIBYT while verification is reviewed.')}
})
 bindEvents()
 if(state.page==='trade'){loadTradeChart();loadTradeOrderBook();void loadCustomerOrderData()}renderHotCoins()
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
 if(state.homeAction==='history')loadHomeTransactionHistory();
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
 document.querySelector('#supportLauncher')?.addEventListener('click',()=>{const panel=document.querySelector('#supportPanel');panel?.classList.toggle('open');const faq=document.querySelector('.support-faq');if(panel?.classList.contains('open')&&faq)faq.open=false;if(panel?.classList.contains('open')&&supportMode==='agent'){if(supportThreadId)startSupportLiveUpdates();else void loadAgentConversation()}else if(!panel?.classList.contains('open'))stopSupportLiveUpdates()});
 document.querySelector('#supportAiMode')?.addEventListener('click',()=>{document.querySelector('.support-faq')?.removeAttribute('open');stopSupportLiveUpdates();supportMode='ai';supportThreadId=null;document.querySelector('#supportAiMode')?.classList.add('active');document.querySelector('#supportAgentMode')?.classList.remove('active');const chat=document.querySelector('#supportChat');if(chat)chat.innerHTML='<p class="bot-message">Hello! I am BIBYT AI Support. How can I help?</p>';document.querySelector('#supportInput').placeholder='Ask BIBYT Support…'});
 document.querySelector('#supportAgentMode')?.addEventListener('click',()=>{document.querySelector('.support-faq')?.removeAttribute('open');if(!state.user){openAuth('login');showToast('Log in to start a private support-agent conversation.');return}supportMode='agent';document.querySelector('#supportAgentMode')?.classList.add('active');document.querySelector('#supportAiMode')?.classList.remove('active');void loadAgentConversation()});
 document.querySelector('#supportClose')?.addEventListener('click',()=>{stopSupportLiveUpdates();document.querySelector('#supportPanel')?.classList.remove('open')});
 document.querySelectorAll('[data-faq]').forEach(b=>b.addEventListener('click',()=>{document.querySelector('.support-faq')?.removeAttribute('open');void supportAnswer(b.dataset.faq)}));
 document.querySelector('#supportInput')?.addEventListener('input',()=>{document.querySelector('.support-faq')?.removeAttribute('open');if(supportMode!=='agent'||!supportThreadId)return;void updateSupportPresence(true,true);clearTimeout(supportTypingTimer);supportTypingTimer=setTimeout(()=>updateSupportPresence(false,true),2500);});
 document.querySelector('#supportInput')?.addEventListener('blur',()=>{clearTimeout(supportTypingTimer);void updateSupportPresence(false,true);});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&supportMode==='agent'&&supportThreadId)void updateSupportPresence(false,true);});
 window.addEventListener('beforeunload',()=>{if(supportThreadId&&auth.currentUser){const url=API+'/support/threads/'+encodeURIComponent(supportThreadId)+'/presence';navigator.sendBeacon?.(url,new Blob([JSON.stringify({online:false,typing:false})],{type:'application/json'}));}});
 document.querySelector('#supportForm')?.addEventListener('submit',e=>{e.preventDefault();const i=document.querySelector('#supportInput');if(i?.value.trim()){const message=i.value.trim();i.value='';if(supportMode==='agent')void sendAgentMessage(message);else void supportAnswer(message)}});

 app.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)))
  app.querySelector('#historyBack')?.addEventListener('click',()=>history.back());
  app.querySelector('#historyForward')?.addEventListener('click',()=>history.forward());
 const walletPage=app.querySelector('#page-wallet');walletPage?.addEventListener('click',event=>{const trigger=event.target.closest('[data-wallet-action="deposit"]');if(!trigger)return;event.preventDefault();event.stopImmediatePropagation();navigate('deposit')},true)
 app.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{state.marketFilter=b.dataset.filter;refreshMarketView()}))
 app.querySelector('#browserSearch')?.addEventListener('input',e=>{state.browserSearch=e.target.value;const pos=e.target.selectionStart;const rows=document.querySelector('#browserCoinRows');if(rows)rows.innerHTML=browserCoinList();const count=document.querySelector('.browser-result-count');if(count)count.textContent=browserRows().length+' assets';const clear=document.querySelector('#clearBrowserSearch');if(clear)clear.hidden=!state.browserSearch;bindChartRows(rows);bindBrowserWatchlist(rows);const input=document.querySelector('#browserSearch');input?.focus();input?.setSelectionRange(pos,pos)})
 app.querySelector('#clearBrowserSearch')?.addEventListener('click',()=>{state.browserSearch='';render()})
 app.querySelectorAll('[data-browser-filter]').forEach(b=>b.addEventListener('click',()=>{state.browserFilter=b.dataset.browserFilter;render()}))
 bindBrowserWatchlist(app.querySelector('#browserCoinRows'));

 app.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>openChart(b.dataset.chart)))
 document.querySelector('#chartBuyCoin')?.addEventListener('click',()=>{const base=state.chartAsset;if(!base)return;if(!state.user){closeChart();openAuth('login');showToast('Log in or create an account to buy '+base+'.');return}state.selectedAsset=base;closeChart();navigate('trade')})
 app.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',async()=>{if(b.dataset.action==='logout')performLogout();else if(b.dataset.action==='login'||b.dataset.action==='signup')showAuth(b.dataset.action);else if(b.dataset.action==='notifications'){state.notificationsOpen=!state.notificationsOpen;if(state.notificationsOpen&&state.user){try{state.notifications=await loadMyNotifications()}catch(error){showToast(error.message||'Notifications could not be refreshed.')}}render()}}))
 app.querySelectorAll('[data-mark-notification]').forEach(b=>b.addEventListener('click',async()=>{try{await markMyNotificationRead(b.dataset.markNotification);state.notifications=await loadMyNotifications();render()}catch(error){showToast(error.message||'Could not update notification.')}}))
 app.querySelectorAll('[data-home-action]').forEach(b=>b.addEventListener('click',()=>{if(!state.user){openAuth('login');showToast('Log in or create an account to use account actions.');return}if(b.dataset.homeAction==='deposit'){state.homeAction='';navigate('deposit');return}if(b.dataset.homeAction==='withdraw'){state.homeAction='';navigate('withdraw');return}state.homeAction=b.dataset.homeAction;render();document.querySelector('#homeActionWorkspace')?.scrollIntoView({behavior:'smooth',block:'start'})}))
 app.querySelector('[data-home-action-close]')?.addEventListener('click',()=>{state.homeAction='';render()})
 app.querySelector('[data-service-preview]')?.addEventListener('click',()=>showToast('This service is being prepared. Your request was not submitted and no funds were moved.'))
 app.querySelector('[data-order-preview]')?.addEventListener('click',()=>showToast('Trading access is being prepared. No order was placed and no funds were moved.'))
 document.querySelector('#investmentAmount')?.addEventListener('input',e=>{state.investmentAmount=e.target.value;updateInvestmentPlan()})
 document.querySelector('#limitOrderSide')?.addEventListener('change',updateLimitOrderEstimate);
 document.querySelector('#limitOrderPrice')?.addEventListener('input',updateLimitOrderEstimate);
 document.querySelector('#limitOrderUsdtAmount')?.addEventListener('input',updateLimitOrderEstimate);
 updateLimitOrderEstimate();
 app.querySelector('[data-plan-preview]')?.addEventListener('click',()=>{const stop=Number(document.querySelector('#planStop')?.value),target=Number(document.querySelector('#planTarget')?.value),risk=Number(document.querySelector('#planRisk')?.value),horizon=document.querySelector('#planHorizon')?.value;if(!(stop>0&&target>0&&risk>0)){showToast('Enter positive stop-loss, target and risk values.');return}const ratio=target/stop;showToast(horizon+' plan · '+risk+'% planned risk · '+ratio.toFixed(2)+':1 reward/risk. No order was placed.')})
 app.querySelectorAll('#planStop,#planTarget').forEach(el=>el.addEventListener('input',()=>{const stop=Number(document.querySelector('#planStop')?.value),target=Number(document.querySelector('#planTarget')?.value),out=document.querySelector('#planRiskReward'),note=document.querySelector('#planRiskNote');const ratio=stop>0&&target>0?target/stop:null;if(out)out.textContent=ratio?ratio.toFixed(2)+' : 1':'—';if(note)note.textContent=ratio?'A '+stop+'% stop and '+target+'% target imply a '+ratio.toFixed(2)+':1 planned reward-to-risk ratio before fees, slippage and gaps.':'Enter positive stop-loss and target percentages.'}))
 app.querySelector('[data-submit-limit-order]')?.addEventListener('click',async()=>{
  if(!state.user){showToast('Sign in to place a customer limit order.');return}
  if(state.tradeControls?.executionMode!=='customer_orders'||state.tradeControls?.enabled!==true){showToast('Customer order placement is not enabled yet.');return}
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
   showToast(count?'Order submitted and '+count+' customer fill(s) settled.':'Order submitted to the BIBYT customer order book.');
   await loadCustomerOrderData();
  }catch(error){
   if(notice)notice.textContent=error.message||'Order submission could not be completed.';
   showToast(error.message||'Order submission could not be completed.');
  }finally{
   const enabled=state.tradeControls?.executionMode==='customer_orders'&&state.tradeControls?.enabled===true;
   if(button)button.disabled=!enabled;
  }
 });
 app.querySelectorAll('[data-close-chart]').forEach(b=>b.addEventListener('click',closeChart))
 app.querySelectorAll('[data-side]').forEach(b=>b.addEventListener('click',()=>{state.side=b.dataset.side;state.tradeStage='configure';state.pendingTrade=null;render()}))
 app.querySelector('[data-trade-cancel]')?.addEventListener('click',()=>{state.tradeStage='choose';state.pendingTrade=null;render()})
 app.querySelector('[data-trade-review]')?.addEventListener('click',()=>{const amount=Number(document.querySelector('#orderAmount')?.value),tier=getInvestmentTier(amount),asset=getAsset(state.selectedAsset);if(!canUseTradeControls(amount,state.selectedAsset)){showToast('Review the selected amount and asset against the current BIBYT trade settings.');return}if(!tier){showToast('Enter an amount that matches an investment plan.');return}if(!asset?.price||!Number.isFinite(asset.price)){showToast('A valid market price is required.');return}state.amount=String(amount);state.pendingTrade={amount,base:state.selectedAsset,side:state.side,price:asset.price};state.tradeStage='confirm';render()})
 app.querySelector('[data-trade-start]')?.addEventListener('click',()=>{const p=state.pendingTrade,tier=p&&getInvestmentTier(p.amount);if(!p||!tier)return;if(!canUseTradeControls(p.amount,p.base)){showToast('Review the selected amount and asset against the current BIBYT trade settings.');return}if(!/^[A-Z0-9]+$/.test(p.base)||!getAsset(p.base)?.price){showToast('A supported crypto market is required.');return}state.activeTrade={...p,entryPrice:p.price,duration:tier.seconds,startedAt:Date.now(),expiresAt:Date.now()+tier.seconds*1000};state.pendingTrade=null;state.tradeResult=null;state.tradeStage='active';persistPreviewTrade();render();updateTradeCountdown()})
 app.querySelector('[data-trade-reset]')?.addEventListener('click',()=>{state.tradeStage='choose';state.tradeResult=null;state.activeTrade=null;persistPreviewTrade();render()})
 app.querySelectorAll('[data-order-type]').forEach(b=>b.addEventListener('click',()=>{state.orderType=b.dataset.orderType;render()}))
 app.querySelectorAll('[data-amount]').forEach(b=>b.addEventListener('click',()=>{state.amount=b.dataset.amount;render()}))
 document.querySelector('#mobileMenuToggle')?.addEventListener('click',()=>{state.mobileMenu=!state.mobileMenu;render()})
 document.querySelector('#themeToggle')?.addEventListener('click',toggleTheme)
 document.querySelector('#tradeAsset')?.addEventListener('change',e=>{state.selectedAsset=e.target.value;render()})
 document.querySelector('#orderAmount')?.addEventListener('input',e=>{state.amount=e.target.value;updateTradePlanPreview()})
 document.querySelector('#marketSearch')?.addEventListener('input',e=>{state.search=e.target.value;const pos=e.target.selectionStart;const rows=document.querySelector('#marketRows');if(rows)rows.innerHTML=marketTable();bindChartRows(rows);const input=document.querySelector('#marketSearch');input?.focus();input?.setSelectionRange(pos,pos)})
 if(state.page==='trade')void loadTradeControls();
 bindWalletEvents(document.querySelector('#page-wallet'),showToast,()=>state.user)
 bindWalletEvents(document.querySelector('#page-deposit'),showToast,()=>state.user)
 bindWalletEvents(document.querySelector('#page-withdraw'),showToast,()=>state.user)
 bindAdminEvents(document.querySelector('#page-admin'),tab=>{state.adminTab=tab;render()},()=>state.user?.getIdToken(true),showToast)
}

async function supportApi(path, options = {}) {
 const user=auth.currentUser;
 if(!user)throw new Error('Please sign in to talk to a BIBYT support agent.');
 const token=await user.getIdToken();
 const response=await fetch(ADMIN_API_URL.replace('/admin','')+path,{...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(options.headers||{})},cache:'no-store'});
 const result=await response.json().catch(()=>({}));
 if(!response.ok||result.success!==true)throw new Error(result.error||'Support service is unavailable.');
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
 const online=!!thread?.adminLastSeen&&Date.now()-Date.parse(thread.adminLastSeen)<45000;
 const adminTyping=!!thread?.adminTyping&&Date.now()-Date.parse(thread.adminLastSeen)<8000;
 chat.innerHTML=messages.map(item=>'<p class="'+(item.senderRole==='user'?'user-message':'bot-message')+'"><strong>'+(item.senderRole==='user'?'You':'BIBYT Support')+'</strong><br>'+escapeHtml(item.message)+(item.edited?' <small>(edited)</small>':'')+'</p>').join('')||'<p class="bot-message">You are connected to BIBYT Support. Send a message and our team will reply here.</p>';
 const presence=document.createElement('p');presence.id='bibyt-support-presence';presence.style.cssText='font-size:12px;color:'+(online?'#39c979':'#93a5b8')+';margin:8px 0';presence.innerHTML='<span class="bibyt-presence-dot '+(online?'online':'')+'"></span> BIBYT Support · '+(online?'Online':'Offline');
 const typing=document.createElement('p');typing.id='bibyt-support-typing';typing.style.cssText='font-size:12px;color:#39c9df;min-height:18px;margin:3px 0';typing.innerHTML=adminTyping?'<span class="bibyt-typing-dots"><i></i><i></i><i></i></span> Support is typing…':'';
 chat.append(presence,typing);chat.scrollTop=chat.scrollHeight;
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
  if(!supportThreadId||supportMode!=='agent'||document.visibilityState!=='visible')return;
  try{const detail=await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/messages');renderAgentMessages(detail.messages||[],detail.thread);}
  catch(error){console.warn('BIBYT live support refresh failed:',error);}
 },1000);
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
  const detail=await supportApi('/support/threads/'+encodeURIComponent(supportThreadId)+'/messages');renderAgentMessages(detail.messages||[],detail.thread);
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
  waiting.textContent=result.answer||'I could not prepare an answer just now. Please try again.';
 }catch(error){
  waiting.classList.remove('support-thinking');
  waiting.textContent=error.message||'I could not connect to BIBYT Support. Please try again shortly.';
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
async function navigate(page){if(!navItems.some(n=>n.id===page)&&!['profile','deposit','withdraw'].includes(page))return;if(['trade','wallet','profile','deposit','withdraw'].includes(page)&&!state.user){openAuth('login');showToast('Please log in to access this private function.');return}if(state.user&&!state.isAdmin&&!state.kycSubmitted&&page!=='profile'){state.page='profile';state.mobileMenu=false;history.pushState({page:'profile'},'','#profile');render();showToast('Complete Identity Verification before continuing.');return}if(page==='admin'){if(!state.user){showToast('Please log in with your administrator account.');return}try{await verifyAdminWithWorker(state.user);state.isAdmin=true}catch(error){state.isAdmin=false;showToast(error.message||'Administrator access could not be verified.');render();return}}state.page=page;state.mobileMenu=false;history.pushState({page},'',`#${page}`);render();window.scrollTo({top:0,behavior:'smooth'})}
async function verifyAdminWithWorker(user){const token=await user.getIdToken(true);const response=await fetch(ADMIN_API_URL+'/admin/me',{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store'});let result={};try{result=await response.json()}catch{}if(!response.ok||result.success!==true||result.admin!==true||result.uid!==user.uid){if(response.status===401||response.status===403)throw new Error(result.error||'Administrator access denied. Check the enabled admins document.');throw new Error(result.error||'BIBYT Admin security service is temporarily unavailable.')}if(result.claimUpdated)await user.getIdToken(true);return result}
async function performLogout(){try{await logoutUser();state.user=null;state.isAdmin=false;state.homeAction='';state.page='home';state.mobileMenu=false;history.replaceState({page:'home'},'',location.pathname);render();showToast('You have logged out. Private pages are locked.')}catch(e){showToast('Logout could not be completed. Please try again.')}}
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
 if(base.startsWith('XAU')||['PAXG','XAUT'].includes(base)){
  asks.innerHTML='<p class="orderbook-message">No verified order-book venue for this gold reference.</p>';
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
  asks.innerHTML=renderRows(book.asks||[],'ask')||'<p class="orderbook-message">No ask levels returned.</p>';
  bids.innerHTML=renderRows(book.bids||[],'bid')||'<p class="orderbook-message">No bid levels returned.</p>';
  const bestAsk=Number(book.asks?.[0]?.[0]),bestBid=Number(book.bids?.[0]?.[0]);
  if(mid)mid.textContent=bestAsk>0&&bestBid>0?money((bestAsk+bestBid)/2,2):'—';
  if(spread)spread.textContent=bestAsk>0&&bestBid>0?'Spread '+money(bestAsk-bestBid,2)+' ('+(((bestAsk-bestBid)/bestAsk)*100).toFixed(3)+'%)':'Spread —';
  if(status)status.textContent='Binance public spot depth · refreshed '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'})+'. Read-only snapshot; no orders are sent.';
 }catch(error){
  asks.innerHTML='<p class="orderbook-message">Order book feed is reconnecting.</p>';
  bids.innerHTML='<p class="orderbook-message">Please retry in a moment.</p>';
  if(status)status.textContent='Verified order-book data for '+base+'/USDT. Only verified market depth is displayed.';
  if(mid)mid.textContent='—';if(spread)spread.textContent='Spread —';
 }
}
async function loadCustomerOrderData(){
 const bookAsks=document.querySelector('#bibytBookAsks'),bookBids=document.querySelector('#bibytBookBids'),bookStatus=document.querySelector('#bibytBookStatus'),myRows=document.querySelector('#myOrderRows'),myStatus=document.querySelector('#myOrderStatus');
 if(!bookAsks||!bookBids||!myRows||!state.user)return;
 const user=state.user,base=state.selectedAsset,market=base+'/USDT';
 try{
  const token=await user.getIdToken();
  const headers={Authorization:'Bearer '+token};
  const requests=[fetch(ADMIN_API_URL+'/wallet/orders',{headers,cache:'no-store'})];
  const supportsBook=/^[A-Z0-9]{2,15}$/.test(base);
  if(supportsBook)requests.push(fetch(ADMIN_API_URL+'/wallet/order-book?market='+encodeURIComponent(market),{headers,cache:'no-store'}));
  const responses=await Promise.all(requests);
  const ownResult=await responses[0].json().catch(()=>({}));
  const bookResult=supportsBook?await responses[1].json().catch(()=>({})):null;
  if(state.user?.uid!==user.uid||state.selectedAsset!==base||state.page!=='trade')return;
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
  if(!supportsBook||!bookResult||bookResult.success!==true){
   bookAsks.innerHTML='<p class="orderbook-message">No customer sell orders are available.</p>';
   bookBids.innerHTML='<p class="orderbook-message">No customer buy orders are available.</p>';
   if(bookStatus)bookStatus.textContent=bookResult?.error||'Customer order book is not available for this market.';
   return;
  }
  if(!responses[1].ok)throw new Error(bookResult.error||'Customer order book is unavailable');
  const levels=bookResult.items||[];
  const renderLevel=(order)=>'<div class="customer-book-row '+(order.side==='buy'?'customer-bid':'customer-ask')+'"><span>'+(order.side==='buy'?'BUY':'SELL')+'</span><strong>'+money(Number(order.limitPrice),Number(order.limitPrice)<1?6:2)+'</strong><span>'+money(Number(order.remainingQuantity),8)+'</span></div>';
  const asks=levels.filter(order=>order.side==='sell').slice(0,8),bids=levels.filter(order=>order.side==='buy').slice(0,8);
  bookAsks.innerHTML=asks.length?asks.map(renderLevel).join(''):'<p class="orderbook-message">No customer sell orders.</p>';
  bookBids.innerHTML=bids.length?bids.map(renderLevel).join(''):'<p class="orderbook-message">No customer buy orders.</p>';
  if(bookStatus)bookStatus.textContent=levels.length+' open customer order(s) · '+market+' · Read-only view';
 }catch(error){
  if(state.user?.uid!==user.uid)return;
  if(bookStatus)bookStatus.textContent=error.message||'Customer order book is reconnecting.';
  if(myStatus)myStatus.textContent=error.message||'Order history is reconnecting.';
 }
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
window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Administrator access is restricted.');return}if(['trade','wallet','profile','deposit'].includes(p)&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();openAuth('login');showToast('Log in or create an account to access this function.');return}if((navItems.some(n=>n.id===p)||['profile','deposit'].includes(p))){state.page=p;render()}});
window.addEventListener('popstate',()=>{const p=location.hash.slice(1)||'home';if(state.user&&!state.isAdmin&&!state.kycSubmitted&&p!=='profile'){state.page='profile';history.replaceState({page:'profile'},'',location.pathname+'#profile');render();showToast('Complete Identity Verification before continuing.');return}if(p==='admin'&&!state.isAdmin){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();showToast('Administrator access is restricted.');return}if(['trade','wallet','profile','deposit'].includes(p)&&!state.user){state.page='home';history.replaceState({page:'home'},'',location.pathname);render();openAuth('login');showToast('Private functions are locked until you log in.');return}if((navItems.some(n=>n.id===p)||['profile','deposit'].includes(p))){state.page=p;render()}else{state.page='home';render()}});
window.addEventListener('keydown',e=>{if(e.key==='Escape')closeChart();if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)&&state.page==='markets'){e.preventDefault();document.querySelector('#marketSearch')?.focus()}});
const savedTheme=safeStorageGet('localStorage','bibyt-theme');if(savedTheme==='light')document.documentElement.dataset.theme='light';
state.page=(navItems.some(n=>n.id===location.hash.slice(1))||['profile','deposit'].includes(location.hash.slice(1)))&&location.hash.slice(1)!=='admin'?location.hash.slice(1):'home';
render();
readyAuth.then(()=>watchAuth(async user=>{
  const wasSignedIn=!!state.user;
  unsubscribeNotifications?.();unsubscribeNotifications=null;
  if(supportUnreadTimer)clearInterval(supportUnreadTimer);supportUnreadTimer=null;
  state.user=user;state.profile=null;state.isAdmin=false;
  if(user){supportUnreadTimer=setInterval(()=>{if(auth.currentUser?.uid===user.uid)void refreshCustomerSupportUnread();else{clearInterval(supportUnreadTimer);supportUnreadTimer=null}},10000);void refreshCustomerSupportUnread();}
  state.kycSubmitted=false;state.kycStatus='missing';
  if(user){
    try{await verifyAdminWithWorker(user);state.isAdmin=true}
    catch(error){state.isAdmin=false;console.warn('BIBYT admin verification failed:',error)}
    if(!state.isAdmin){
      try{
        const kyc=await getMyKycSubmissionStatus(user);
        state.kycSubmitted=kyc.submitted;state.kycStatus=kyc.status;
      }catch(error){
        state.kycSubmitted=false;state.kycStatus='unavailable';
        console.warn('BIBYT KYC status unavailable; access remains restricted:',error);
      }
    }
    try{
      state.profile=await loadMyProfile();
      unsubscribeNotifications=await subscribeMyNotifications(items=>{
        if(state.user?.uid!==user.uid)return;
        state.notifications=items;render();
      },error=>{
        console.warn('BIBYT notifications could not be synchronized:',error);
        showToast('Live notifications are reconnecting. Refresh to update them.');
      });
    }catch(error){
      console.warn('BIBYT profile could not be loaded:',error);
      showToast('Profile settings could not be loaded. Check Firestore setup and security rules.');
    }
  }else{
    state.notifications=[];state.notificationsOpen=false;
  }
  state.authReady=true;
  if(user&&!state.isAdmin&&!state.kycSubmitted){
    state.page='profile';
    history.replaceState({page:'profile'},'',location.pathname+'#profile');
  }else if(!user&&['trade','wallet','profile','admin'].includes(state.page)){
    state.homeAction='';state.page='home';
    history.replaceState({page:'home'},'',location.pathname);
  }
  if(state.page==='admin'&&!state.isAdmin){
    state.page='home';history.replaceState({page:'home'},'',location.pathname);
  }
  render();
  if(wasSignedIn&&!user)showToast('You have logged out. Private pages are locked.');
})).catch(()=>{
  state.authReady=true;showToast('Account service is temporarily unavailable.');
});
loadMarkets();window.setInterval(loadMarkets,60000);
window.setInterval(()=>{if(state.page==='trade')loadTradeOrderBook()},5000);
window.setInterval(()=>{if(state.page==='trade')void loadCustomerOrderData()},15000);
window.setInterval(updateTradeCountdown,1000);
