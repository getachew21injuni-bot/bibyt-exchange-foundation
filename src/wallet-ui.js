const API_BASE = 'https://api.bibytpro.com';
const money = value => new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:6}).format(Number(value)||0);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const WALLET_ASSET_CATALOG = [
  'BTC','ETH','USDT','USDC','BNB','SOL','XRP','DOGE','ADA','TRX','LTC','BCH','LINK','AVAX','DOT','ATOM','ETC','NEAR','UNI','XLM','TON','SHIB','PEPE','SUI','APT','ARB','OP','FIL','ICP','HBAR','VET','ALGO','AAVE','MKR','CRV','COMP','SAND','MANA','AXS','GALA','FTM','INJ','SEI','TIA','RUNE','EGLD','FLOW','XTZ','EOS','ZEC','DASH','XMR','PAXG','XAUT','XAU'
];
const ASSET_NETWORKS = {
  BTC:['Bitcoin'], ETH:['Ethereum (ERC20)','Arbitrum One','Optimism','Base','zkSync Era'], USDT:['Ethereum (ERC20)','Tron (TRC20)','BNB Smart Chain (BEP20)','Polygon','Solana','Arbitrum One','Optimism','Avalanche C-Chain','TON'], USDC:['Ethereum (ERC20)','Solana','Base','Polygon','Arbitrum One','Optimism','Avalanche C-Chain','Stellar'],
  BNB:['BNB Beacon Chain (BEP2)','BNB Smart Chain (BEP20)'], SOL:['Solana'], XRP:['XRP Ledger'], DOGE:['Dogecoin'], ADA:['Cardano'], TRX:['Tron (TRC20)'], LTC:['Litecoin'], BCH:['Bitcoin Cash'], LINK:['Ethereum (ERC20)','BNB Smart Chain (BEP20)','Polygon','Arbitrum One','Avalanche C-Chain'], AVAX:['Avalanche C-Chain','Ethereum (ERC20)'], DOT:['Polkadot'], ATOM:['Cosmos Hub'], ETC:['Ethereum Classic'], NEAR:['NEAR Protocol'], UNI:['Ethereum (ERC20)','Arbitrum One','Polygon','Base'], XLM:['Stellar'], TON:['TON'], SHIB:['Ethereum (ERC20)'], PEPE:['Ethereum (ERC20)'], SUI:['Sui'], APT:['Aptos'], ARB:['Arbitrum One'], OP:['Optimism'], FIL:['Filecoin'], ICP:['Internet Computer'], HBAR:['Hedera'], VET:['VeChain'], ALGO:['Algorand'], AAVE:['Ethereum (ERC20)','Polygon','Arbitrum One','Avalanche C-Chain'], MKR:['Ethereum (ERC20)'], CRV:['Ethereum (ERC20)','Arbitrum One','Polygon'], COMP:['Ethereum (ERC20)'], SAND:['Ethereum (ERC20)','Polygon'], MANA:['Ethereum (ERC20)','Polygon'], AXS:['Ethereum (ERC20)','Ronin'], GALA:['Ethereum (ERC20)','BNB Smart Chain (BEP20)'], FTM:['Fantom Opera'], INJ:['Injective'], SEI:['Sei'], TIA:['Celestia'], RUNE:['THORChain'], EGLD:['MultiversX'], FLOW:['Flow'], XTZ:['Tezos'], EOS:['EOS'], ZEC:['Zcash'], DASH:['Dash'], XMR:['Monero'], PAXG:['Ethereum (ERC20)'], XAUT:['Ethereum (ERC20)']
};
const assetOptions = assets => [...new Set(assets.map(a => String(a || '').toUpperCase()).filter(a => /^[A-Z0-9]{2,15}$/.test(a)))].sort();
const networksForAsset = (asset, configured = []) => [...new Set([...(ASSET_NETWORKS[String(asset || '').toUpperCase()] || []), ...configured.map(String).filter(Boolean)])].sort();

function depositNetworkLabel(asset, network) {
  const symbol = String(asset || '').toUpperCase();
  const normalized = String(network || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (symbol === 'USDT' && (normalized.includes('BNB') || normalized.includes('BSC') || normalized.includes('BEP20'))) return 'BNB Smart Chain (BEP20) — Binance-Peg USDT (BSC-USD)';
  if (symbol === 'USDT' && normalized.includes('SOLANA')) return 'Solana — USDT (SPL token; not native SOL)';
  if (symbol === 'USDT' && normalized.includes('POLYGON')) return 'Polygon PoS — USDT0';
  if (symbol === 'USDT' && (normalized.includes('ETHEREUM') || normalized.includes('ERC20'))) return 'Ethereum — USDT (ERC-20)';
  if (symbol === 'USDT' && (normalized.includes('TRON') || normalized.includes('TRC20'))) return 'Tron — USDT (TRC-20)';
  return String(network || '');
}

function depositNetworkGuidance(asset, network) {
  const symbol = String(asset || '').toUpperCase();
  const normalized = String(network || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (symbol === 'USDT' && (normalized.includes('BNB') || normalized.includes('BSC') || normalized.includes('BEP20'))) return 'This network uses Binance-Peg USDT (BSC-USD), not issuer-native Tether. Send only this BNB Chain token.';
  if (symbol === 'USDT' && normalized.includes('SOLANA')) return 'Send USDT as the Solana SPL token. Do not send native SOL to this USDT address.';
  if (symbol === 'USDT' && normalized.includes('POLYGON')) return 'This is Polygon PoS USDT0 (often displayed as USDT in wallets).';
  if (symbol === 'USDT' && (normalized.includes('ETHEREUM') || normalized.includes('ERC20'))) return 'Send only USDT on Ethereum ERC-20.';
  if (symbol === 'USDT' && (normalized.includes('TRON') || normalized.includes('TRC20'))) return 'Send only USDT on Tron TRC-20.';
  return 'Send only the selected asset on the selected network.';
}



export function renderDepositView(visible = false) {
  return `
    <section class="page-section ${visible ? 'visible' : ''}" id="page-deposit" data-deposit-standalone="true">
      <div class="page-heading">
        <div><div class="eyebrow">PRIVATE ACCOUNT AREA</div><h1>Deposit</h1><p>Select an asset and network. Check the details before sending.</p></div>
        <button class="button button-quiet" type="button" data-page="wallet">Back to Wallet</button>
      </div>
      <div class="wallet-dashboard">
        <div class="wallet-content-grid">
          <section class="wallet-panel wallet-action-panel">
            <div class="wallet-panel-heading"><div><span class="eyebrow">FUND YOUR ACCOUNT</span><h2 id="walletActionTitle">Deposit</h2></div></div>
            <div id="walletActionContent"></div>
            <p class="wallet-security-note">Your verified BIBYT wallet records</p>
          </section>
        </div>
      </div>
    </section>`;
}

export function renderWithdrawView(visible = false) {
  return `
    <section class="page-section ${visible ? 'visible' : ''}" id="page-withdraw" data-withdraw-standalone="true">
      <div class="page-heading">
        <div><div class="eyebrow">PRIVATE ACCOUNT AREA</div><h1>Withdraw</h1><p>Submit a withdrawal request. Your available balance is reserved while it is being processed.</p></div>
        <button class="button button-quiet" type="button" data-page="wallet">Back to Wallet</button>
      </div>
      <div class="wallet-dashboard">
        <div class="wallet-content-grid">
          <section class="wallet-panel wallet-action-panel">
            <div class="wallet-panel-heading"><div><span class="eyebrow">WITHDRAW FUNDS</span><h2 id="walletActionTitle">Withdraw</h2></div></div>
            <div id="walletActionContent"></div>
            <p class="wallet-security-note">Your withdrawal request is reviewed by an administrator, and the decision is recorded in your BIBYT wallet ledger.</p>
          </section>
        </div>
      </div>
    </section>`;
}

export function renderWalletView() {
  return `
    <div class="wallet-dashboard">
      <div class="wallet-overview">
        <div><span class="eyebrow">USDT WALLET BALANCE</span><div class="wallet-total-line"><div class="wallet-total" id="walletTotal">— <small>USDT</small></div><button class="wallet-balance-toggle" id="walletBalanceToggle" type="button" aria-label="Hide wallet balance" aria-pressed="false" title="Hide balance">◉</button></div><p>Account balance</p></div>
        <div class="wallet-overview-mark">B</div>
      </div>
      <div class="wallet-quick-actions" aria-label="Wallet actions">
        <button class="wallet-action active" data-wallet-action="deposit"><span>↓</span>Deposit</button>
        <button class="wallet-action" data-wallet-action="withdraw"><span>↑</span>Withdraw</button>
        <button class="wallet-action" data-wallet-action="convert"><span>⇄</span>Convert</button>
        <button class="wallet-action" data-wallet-action="send"><span>➤</span>Send</button>
      </div>
      <div class="wallet-content-grid">
        <section class="wallet-panel wallet-action-panel">
          <div class="wallet-panel-heading"><div><span class="eyebrow">WALLET SERVICES</span><h2 id="walletActionTitle">Deposit</h2></div></div>
          <div id="walletActionContent"></div>
        </section>
        <section class="wallet-panel">
          <div class="wallet-panel-heading"><div><span class="eyebrow">TOTAL ASSETS</span><h2>Your assets</h2></div><span class="wallet-asset-count" id="walletAssetCount">—</span></div>
          <div id="walletHoldings"><p class="wallet-helper">Loading your secure wallet…</p></div>
        </section>
      </div>
      <p class="wallet-notice" id="walletNotice" role="status">Wallet balances and wallet services are loaded from your secure BIBYT account.</p>
    </div>`;
}

async function walletApi(path, user, options = {}) {
  if (!user) throw new Error('Please log in to access your wallet.');
  const token = await user.getIdToken();
  const response = await fetch(API_BASE + path, {
    ...options,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(options.headers || {}) },
    cache: 'no-store'
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success !== true) throw new Error(result.error || 'Wallet service is temporarily unavailable.');
  return result;
}

async function loadWalletAccount(root, getUser, getMarkets) {
  const user = getUser?.();
  const holdings = root.querySelector('#walletHoldings');
  const history = root.querySelector('#walletHistory');
  const total = root.querySelector('#walletTotal');
  const notice = root.querySelector('#walletNotice');
  if (!user) {
    if (holdings) holdings.innerHTML = '<p class="wallet-helper">Log in to view your private wallet.</p>';
    if (history) history.innerHTML = '<p class="wallet-helper">Log in to view account activity.</p>';
    if (total) total.innerHTML = '— <small>USDT</small>';
    return;
  }
  try {
    const data = await walletApi('/wallet/account', user);
    const wallets = Array.isArray(data.wallets) ? data.wallets : [];
    const requests = Array.isArray(data.requests) ? data.requests : [];
    const ledger = Array.isArray(data.transactions) ? data.transactions : [];
    const markets = Array.isArray(getMarkets?.()) ? getMarkets() : [];
    root._bibytWalletHoldings = wallets.map(w => ({
      asset: String(w.asset || w.coin || 'Asset').toUpperCase(),
      balance: Math.max(0, Number(w.balance) || 0),
      reserved: Math.max(0, Number(w.reserved) || 0)
    }));
    refreshWalletValuations(root, () => markets);
    const overviewLabel = root.querySelector('.wallet-overview .eyebrow');
    if (overviewLabel) overviewLabel.textContent = 'TOTAL PORTFOLIO VALUE · USDT';
    const overviewNote = root.querySelector('.wallet-overview p');
    if (overviewNote) overviewNote.remove();
    const pending = requests.filter(r => !['approved','completed'].includes(r.status) || !ledger.some(l => l.requestId === r.id));
    const activity = [
      ...ledger.map(item => ({...item, displayStatus: item.status || 'completed'})),
      ...pending.map(item => ({...item, displayStatus: item.status || 'pending'}))
    ].sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0,50);
    if (history) {
      root.querySelector('#walletHistoryCount').textContent = activity.length + ' records';
      history.innerHTML = activity.length ? '<div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div>' + activity.map(item => {
        const date = item.createdAt ? new Date(item.createdAt).toLocaleString() : '—';
        const rawType = String(item.type || item.requestType || 'wallet').toLowerCase();
        const isCredit = /admin[_ -]?credit|credit/.test(rawType);
        const isDeposit = /deposit/.test(rawType);
        const isWithdrawal = /withdraw/.test(rawType);
        const isQuickTrade = /^quick_trade_(win|loss|even)$/.test(rawType);
        const tradeResult = isQuickTrade ? rawType.replace('quick_trade_', '').toUpperCase() : '';
        const pnl = Number(item.signedAmount ?? item.pnlUSDT ?? 0);
        const displayType = isQuickTrade ? 'Quick Trade · ' + tradeResult : isCredit ? 'Received' : isDeposit ? 'Deposit' : isWithdrawal ? 'Withdrawal' : item.type || 'Wallet';
        const displayStatus = isQuickTrade
          ? tradeResult === 'WIN' ? 'WON · +' + money(Math.abs(pnl)) + ' USDT' : tradeResult === 'LOSS' ? 'LOST · −' + money(Math.abs(pnl)) + ' USDT' : 'EVEN · 0.00 USDT'
          : isCredit && item.displayStatus === 'completed' ? 'Received successfully' : isDeposit && item.displayStatus === 'completed' ? 'Deposited successfully' : isWithdrawal && item.displayStatus === 'completed' ? (item.payoutTxid ? 'Payout recorded · ' + item.payoutTxid : 'Legacy ledger-only record · no payout reference') : String(item.displayStatus || 'completed').replace(/_/g, ' ');
        const details = [
          ['Market', item.market || '—'],
          ['Direction', item.side || '—'],
          ['Investment amount', item.investmentAmount == null ? '—' : money(item.investmentAmount) + ' USDT'],
          ['Entry price', item.entryPrice == null ? '—' : money(item.entryPrice, 8) + ' USDT'],
          ['Exit price', item.exitPrice == null ? '—' : money(item.exitPrice, 8) + ' USDT'],
          ['Trade result', isQuickTrade ? tradeResult + ' · ' + (pnl > 0 ? '+' : pnl < 0 ? '−' : '') + money(Math.abs(pnl)) + ' USDT' : '—'],
          ['Wallet balance after settlement', item.balanceAfter == null ? '—' : money(item.balanceAfter) + ' USDT'],
          ['Network', item.network || '—'],
          ['Destination address', item.destinationAddress || '—'],
          ['Payout transaction ID', item.payoutTxid || item.txid || '—'],
          ['Recipient', item.counterpartyEmail || item.recipientEmail || '—'],
          ['Status', isCredit && item.displayStatus === 'completed' ? 'Received successfully · ' + money(item.amount) + ' ' + String(item.asset || '') : isDeposit && item.displayStatus === 'completed' ? 'Deposited successfully · ' + money(item.amount) + ' ' + String(item.asset || '') : displayStatus]
        ];
        const detailMarkup = details.filter(([,value]) => value !== '—').map(([label,value]) => '<div><small>' + escapeHtml(label) + '</small><strong>' + escapeHtml(value) + '</strong></div>').join('');
        const displayAsset = isQuickTrade ? item.market || 'USDT' : item.asset || '—';
        const displayAmount = isQuickTrade ? (pnl > 0 ? '+' : pnl < 0 ? '−' : '') + money(Math.abs(pnl)) : money(item.amount);
        return '<div class="wallet-history-row"><span>' + escapeHtml(displayType) + '</span><span>' + escapeHtml(displayAsset) + '</span><span>' + displayAmount + '</span><span><strong>' + escapeHtml(displayStatus) + '</strong><details class="wallet-status-details"><summary>View status</summary>' + detailMarkup + '</details></span><span>' + escapeHtml(date) + '</span></div>';
      }).join('') : '<div class="wallet-history-empty">Your transaction history will appear here.</div>';
    }
    if (notice) notice.textContent = 'Your wallet details are up to date.';
  } catch (error) {
    if (holdings) holdings.innerHTML = '<p class="wallet-helper">' + escapeHtml(error.message) + '</p>';
    if (history) history.innerHTML = '<p class="wallet-helper">Your account activity will appear here when the latest records are available.</p>';
    if (notice) notice.textContent = 'Wallet details are refreshing. Your balance remains unchanged until the latest update is confirmed.';
  }
}

export function refreshWalletValuations(root, getMarkets) {
  if (!root || !Array.isArray(root._bibytWalletHoldings)) return;
  const markets = Array.isArray(getMarkets?.()) ? getMarkets() : [];
  const valueInUsdt = (asset, quantity) => {
    if (asset === 'USDT') return quantity;
    if (['USDC','FDUSD','DAI','TUSD','USDE','PYUSD'].includes(asset)) {
      const stablePair = markets.find(m => String(m.base || '').toUpperCase() === asset && String(m.quote || '').toUpperCase() === 'USDT' && Number(m.price) > 0);
      return stablePair ? quantity * Number(stablePair.price) : quantity;
    }
    const pair = markets.find(m => String(m.base || '').toUpperCase() === asset && String(m.quote || '').toUpperCase() === 'USDT' && Number(m.price) > 0);
    if (pair) return quantity * Number(pair.price);
    const usdPair = markets.find(m => String(m.base || '').toUpperCase() === asset && String(m.quote || '').toUpperCase() === 'USD' && Number(m.price) > 0);
    if (usdPair) return quantity * Number(usdPair.price);
    return null;
  };
  const holdings = root._bibytWalletHoldings.map(item => ({
    ...item,
    available: Math.max(0, item.balance - item.reserved),
    value: valueInUsdt(item.asset, item.balance)
  }));
  const totalUsdt = holdings.reduce((sum, item) => sum + (item.value === null ? 0 : item.value), 0);
  root.dataset.walletBalanceRaw = money(totalUsdt);
  const total = root.querySelector('#walletTotal');
  if (total) total.innerHTML = '<span id="walletBalanceValue">' + (root.dataset.balanceHidden === 'true' ? '••••••' : root.dataset.walletBalanceRaw) + '</span> <small>USDT</small>';
  const holdingsNode = root.querySelector('#walletHoldings');
  if (holdingsNode) {
    const count = root.querySelector('#walletAssetCount');
    if (count) count.textContent = holdings.length + ' assets';
    holdingsNode.innerHTML = holdings.length ? holdings.map(item => {
      const quantity = money(item.balance);
      const available = money(item.available);
      const reserved = money(Math.min(item.balance, item.reserved));
      const details = item.reserved > 0
        ? quantity + ' ' + escapeHtml(item.asset) + ' held · ' + available + ' available · ' + reserved + ' reserved'
        : quantity + ' ' + escapeHtml(item.asset) + ' held';
      const usdtValue = item.value === null ? 'Market quote unavailable' : '≈ ' + money(item.value) + ' USDT';
      return '<div class="wallet-holding-row"><span class="wallet-coin">' + escapeHtml(item.asset.slice(0,3)) + '</span><span><strong>' + escapeHtml(item.asset) + '</strong><small>' + details + '</small></span><strong>' + usdtValue + '</strong></div>';
    }).join('') : '<div class="wallet-empty-history"><strong>No asset balances yet</strong><small>Your asset holdings will appear here.</small></div>';
  }
}

async function loadSharedDepositAddress(content, getUser) {
  const addressNode = content.querySelector('#sharedDepositAddress');
  const noteNode = content.querySelector('#sharedDepositAddressNote');
  const assetSelect = content.querySelector('#depositAsset');
  const networkSelect = content.querySelector('#depositNetwork');
  if (!addressNode || !assetSelect || !networkSelect) return;
  try {
    const response = await fetch(API_BASE + '/wallet/deposit-addresses', { cache:'no-store' });
    const result = await response.json();
    if (!response.ok || result.success !== true) throw new Error(result.error || 'Wallet address service is reconnecting');
    const addresses = (result.items || []).filter(item => item.asset && item.network && item.address);
    const assets = [...new Set(addresses.map(item => String(item.asset).toUpperCase()))].sort();
    assetSelect.innerHTML = assets.length ? assets.map(asset => '<option value="' + escapeHtml(asset) + '">' + escapeHtml(asset) + '</option>').join('') : '<option value="">Deposit asset options will appear here when configured</option>';
    const copyButton = content.querySelector('#copyDepositAddress');
    const submitButton = content.querySelector('#depositSubmitButton');
    copyButton?.addEventListener('click', async () => {
      const address = addressNode.dataset.address || '';
      if (!address) return;
      try { await navigator.clipboard.writeText(address); if (noteNode) noteNode.textContent = 'Deposit address copied. Use only the selected asset and network.'; }
      catch { if (noteNode) noteNode.textContent = 'Select and copy the address to continue.'; }
    });
    const updateAddress = () => {
      const match = addresses.find(item => String(item.asset).toUpperCase() === assetSelect.value && item.network === networkSelect.value);
      const address = match?.address || '';
      addressNode.textContent = address || 'Deposit address details will appear here when configured';
      addressNode.dataset.address = address;
      const qrImage = content.querySelector('#depositQrImage');
      const qrPanel = content.querySelector('#depositQrPanel');
      const canUse = Boolean(address && match?.verificationAvailable === true);
      if (qrImage && qrPanel) {
        qrPanel.hidden = !canUse;
        qrImage.removeAttribute('src');
        if (canUse) {
          qrImage.src = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data=' + encodeURIComponent(address);
          qrImage.alt = 'QR code for ' + assetSelect.value + ' on ' + networkSelect.value;
        }
      }
      if (copyButton) copyButton.disabled = !canUse;
      if (submitButton) {
        submitButton.disabled = !canUse;
        submitButton.textContent = canUse ? 'Submit transaction for verification' : 'Network support is being prepared';
      }
      if (noteNode) noteNode.textContent = canUse
        ? depositNetworkGuidance(assetSelect.value, networkSelect.value) + ' This is a shared BIBYT address. After blockchain verification, an administrator must match the payment to your account before wallet credit.'
        : (address ? 'Deposit support for this asset and network is being prepared.' : 'A deposit address will appear here once setup is complete.');
    };
    const updateNetworks = () => {
      const networks = [...new Set(addresses.filter(item => String(item.asset).toUpperCase() === assetSelect.value).map(item => item.network))].sort();
      networkSelect.innerHTML = networks.length ? networks.map(network => '<option value="' + escapeHtml(network) + '">' + escapeHtml(depositNetworkLabel(assetSelect.value, network)) + '</option>').join('') : '<option value="">Network options will appear here when configured</option>';
      updateAddress();
    };
    assetSelect.addEventListener('change', updateNetworks);
    networkSelect.addEventListener('change', updateAddress);
    updateNetworks();
    void loadDepositRequestHistory(content, getUser);
  } catch (error) {
    addressNode.textContent = 'Wallet address service is reconnecting';
    if (noteNode) noteNode.textContent = error.message;
  }
}

async function compressDepositReceipt(file) {
  if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type)) throw new Error('Choose a JPG, PNG or WebP payment screenshot.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Screenshot must be smaller than 8 MB.');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the payment screenshot.'));
    reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => {
    const img = new Image(); img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The payment screenshot could not be opened.'));
    img.src = dataUrl;
  });
  const scale = Math.min(1, 1100 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  let jpeg = canvas.toDataURL('image/jpeg', .72);
  if (jpeg.length > 700000) {
    const smaller = document.createElement('canvas');
    const ratio = Math.min(.75, 850 / Math.max(canvas.width, canvas.height));
    smaller.width = Math.max(1, Math.round(canvas.width * ratio));
    smaller.height = Math.max(1, Math.round(canvas.height * ratio));
    smaller.getContext('2d').drawImage(canvas, 0, 0, smaller.width, smaller.height);
    jpeg = smaller.toDataURL('image/jpeg', .58);
  }
  if (jpeg.length > 760000) throw new Error('Screenshot is too large. Choose a smaller image.');
  return jpeg;
}
async function loadDepositRequestHistory(content, getUser) {
  const host = content.querySelector('#depositRequestHistory');
  if (!host) return;
  if (host.dataset.bound !== 'true') {
    host.dataset.bound = 'true';
    host.addEventListener('click', event => {
      if (event.target.closest('#refreshDepositHistory')) void loadDepositRequestHistory(content, getUser);
    });
  }
  try {
    const data = await walletApi('/wallet/deposit-requests', getUser?.());
    const items = Array.isArray(data.items) ? data.items : [];
    const pendingItems = items.filter(item => !['approved','completed','rejected','failed','cancelled'].includes(String(item.status || 'pending').toLowerCase()));
    const rows = pendingItems.slice(0, 30).map(item => {
      const status = String(item.status || 'pending').toLowerCase();
      return '<div class="wallet-history-row"><span><strong>' + escapeHtml(item.asset || '') + ' · ' + escapeHtml(item.amount || '') + '</strong><small>' + escapeHtml(item.network || '') + ' · TX: ' + escapeHtml(item.txid || '—') + '</small></span><strong style="color:#d9a441">' + escapeHtml(status.toUpperCase()) + '</strong></div>';
    }).join('');
    host.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><strong>Pending deposit requests</strong><button class="button button-quiet" type="button" id="refreshDepositHistory">Refresh</button></div>' + (rows || '<small>No pending deposit requests.</small>');
  } catch (error) {
    host.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><strong>Pending deposit requests</strong><button class="button button-quiet" type="button" id="refreshDepositHistory">Refresh</button></div><small>' + escapeHtml(error.message || 'Could not load your pending deposit requests.') + '</small>';
  }
}

async function loadWithdrawalOptions(content, getUser) {
  const assetSelect = content.querySelector('#withdrawAsset');
  const networkSelect = content.querySelector('#withdrawNetwork');
  if (!assetSelect || !networkSelect) return;
  let walletAssets = [];
  try {
    const account = await walletApi('/wallet/account', getUser?.());
    walletAssets = (account.wallets || []).map(w => w.asset || w.coin);
  } catch {}
  let configured = [];
  try {
    const response = await fetch(API_BASE + '/wallet/deposit-addresses', {cache:'no-store'});
    const result = await response.json();
    if (response.ok && result.success === true) configured = result.items || [];
  } catch {}
  const assets = assetOptions([...WALLET_ASSET_CATALOG, ...walletAssets, ...configured.map(x => x.asset)]);
  assetSelect.innerHTML = assets.map(asset => '<option value="' + escapeHtml(asset) + '">' + escapeHtml(asset) + '</option>').join('');
  const updateNetworks = () => {
    const asset = assetSelect.value;
    const configuredNetworks = configured.filter(x => String(x.asset || '').toUpperCase() === asset).map(x => x.network);
    const networks = networksForAsset(asset, configuredNetworks);
    networkSelect.innerHTML = networks.length
      ? networks.map(network => '<option value="' + escapeHtml(network) + '">' + escapeHtml(network) + '</option>').join('')
      : '<option value="">No network listed</option>';
    const note = content.querySelector('#withdrawNetworkNote');
    if (note) note.textContent = networks.length
      ? 'Select the correct network for your address.'
      : 'No network options are listed for this asset yet.';
  };
  assetSelect.addEventListener('change', updateNetworks);
  updateNetworks();
}

async function loadSendOptions(content, getUser) {
  const assetSelect = content.querySelector('#sendAsset');
  if (!assetSelect) return;
  try {
    const account = await walletApi('/wallet/account', getUser?.());
    const wallets = Array.isArray(account.wallets) ? account.wallets : [];
    const assets = assetOptions(wallets.map(w => w.asset || w.coin).filter(Boolean));
    assetSelect.innerHTML = assets.length
      ? assets.map(asset => '<option value="' + escapeHtml(asset) + '">' + escapeHtml(asset) + '</option>').join('')
      : '<option value="">No wallet assets available</option>';
    const updateNote = () => {
      const note = content.querySelector('#sendNetworkNote');
      const asset = assetSelect.value;
      const networks = networksForAsset(asset);
      if (note) note.textContent = asset
        ? asset + ' networks: ' + (networks.length ? networks.join(', ') : 'not listed') + '. This internal transfer stays within BIBYT and does not use a blockchain.'
        : 'Add a wallet asset to begin an internal transfer.';
    };
    assetSelect.addEventListener('change', updateNote);
    updateNote();
  } catch (error) {
    assetSelect.innerHTML = '<option value="">Wallet data is reconnecting</option>';
  }
}

async function loadConversionForm(content, getUser) {
  const from = content.querySelector('#convertFromAsset');
  const to = content.querySelector('#convertToAsset');
  if (!from || !to) return;
  try {
    const data = await walletApi('/wallet/account', getUser?.());
    const wallets = Array.isArray(data.wallets) ? data.wallets : [];
    const available = wallets.map(w => ({
      asset: String(w.asset || w.coin || '').toUpperCase(),
      amount: Math.max(0, Number(w.balance) - Number(w.reserved || 0))
    })).filter(w => /^[A-Z0-9]{2,15}$/.test(w.asset) && w.amount > 0);
    from.innerHTML = available.length
      ? available.map(w => '<option value="' + escapeHtml(w.asset) + '">' + escapeHtml(w.asset) + ' · available ' + money(w.amount) + '</option>').join('')
      : '<option value="">Available balance will appear here</option>';
    const destinations = assetOptions([...WALLET_ASSET_CATALOG, ...wallets.map(w => w.asset || w.coin)]);
    to.innerHTML = destinations.map(a => '<option value="' + escapeHtml(a) + '">' + escapeHtml(a) + '</option>').join('');
    if (from.value === to.value) to.value = destinations.find(a => a !== from.value) || '';
    const preview = content.querySelector('[data-wallet-quote]');
    if (preview) preview.disabled = !available.length;
  } catch (error) {
    from.innerHTML = '<option value="">Wallet data is reconnecting</option>';
    const quote = content.querySelector('#convertQuote');
    if (quote) quote.textContent = error.message;
  }
}
async function refreshConversionQuote(content, getUser, notify = () => {}) {
  const fromAsset = content.querySelector('#convertFromAsset')?.value || '';
  const toAsset = content.querySelector('#convertToAsset')?.value || '';
  const amount = content.querySelector('#convertAmount')?.value || '';
  const quoteNode = content.querySelector('#convertQuote');
  const confirmButton = content.querySelector('[data-wallet-submit="convert"]');
  if (confirmButton) confirmButton.disabled = true;
  if (!fromAsset || !toAsset || fromAsset === toAsset || !(Number(amount) > 0)) {
    if (quoteNode) quoteNode.textContent = 'Choose two different assets and enter a valid amount.';
    return;
  }
  if (quoteNode) quoteNode.textContent = 'Fetching current market quote…';
  try {
    const query = new URLSearchParams({ fromAsset, toAsset, amount });
    const result = await walletApi('/wallet/conversion-quote?' + query.toString(), getUser?.());
    if (quoteNode) quoteNode.innerHTML = '<div><small>Estimated receive</small><strong>' + money(result.quote.toAmount) + ' ' + escapeHtml(toAsset) + '</strong></div><div><small>Rate</small><strong>1 ' + escapeHtml(fromAsset) + ' = ' + money(result.quote.rate, 8) + ' ' + escapeHtml(toAsset) + '</strong></div><small>Live public market quote · no conversion fee · quote refreshed at confirmation</small>';
    if (confirmButton) confirmButton.disabled = false;
  } catch (error) {
    if (quoteNode) quoteNode.textContent = error.message;
    notify(error.message);
  }
}

export function bindWalletEvents(root, notify, getUser, getMarkets) {
  if (!root) return;
  const balanceToggle = root.querySelector('#walletBalanceToggle');
  balanceToggle?.addEventListener('click', () => {
    const hidden = root.dataset.balanceHidden !== 'true';
    root.dataset.balanceHidden = String(hidden);
    const value = root.querySelector('#walletBalanceValue');
    if (value) value.textContent = hidden ? '••••••' : (root.dataset.walletBalanceRaw || value.textContent);
    balanceToggle.textContent = hidden ? '◎' : '◉';
    balanceToggle.setAttribute('aria-pressed', String(hidden));
    balanceToggle.setAttribute('aria-label', hidden ? 'Show wallet balance' : 'Hide wallet balance');
    balanceToggle.title = hidden ? 'Show balance' : 'Hide balance';
  });
  const title = root.querySelector('#walletActionTitle');
  const content = root.querySelector('#walletActionContent');
  const actions = {
    deposit: ['Deposit', `<p class="wallet-helper" role="status">Select an asset and network to view your deposit address.</p><label class="wallet-field-label" for="depositAsset">Asset</label><select class="wallet-field" id="depositAsset"><option value="">Loading available assets…</option></select><label class="wallet-field-label" for="depositNetwork">Network</label><select class="wallet-field" id="depositNetwork"><option value="">Select network</option></select><div class="wallet-deposit-qr" id="depositQrPanel" hidden><span>SCAN TO DEPOSIT</span><img id="depositQrImage" alt="Deposit address QR code" width="200" height="200" loading="lazy"><small>Check the deposit address and its network before sending.</small></div><div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong id="sharedDepositAddress" style="overflow-wrap:anywhere">Loading available address…</strong><button class="button button-quiet wallet-copy-address" type="button" id="copyDepositAddress" disabled>Copy address</button><small id="sharedDepositAddressNote"></small></div><label class="wallet-field-label" for="depositAmount">Amount sent</label><input class="wallet-field" id="depositAmount" type="number" min="0.000001" step="0.000001" placeholder="0.00"><label class="wallet-field-label" for="depositTxid">Transaction ID / Hash</label><input class="wallet-field" id="depositTxid" type="text" maxlength="180" autocomplete="off" spellcheck="false" placeholder="Paste transaction hash"><label class="wallet-field-label" for="depositReceiptFile">Payment screenshot</label><input class="wallet-field" id="depositReceiptFile" class="wallet-field" type="file" accept="image/jpeg,image/png,image/webp"><small class="wallet-helper">Attach a screenshot of the completed transfer for administrator review.</small><button class="button button-primary wallet-submit wallet-submit-deposit" type="button" data-wallet-submit="deposit" id="depositSubmitButton" disabled>Loading network status…</button><p id="depositSubmitMessage" class="wallet-helper" role="status"></p><section class="wallet-address-placeholder" id="depositRequestHistory"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><strong>Pending deposit requests</strong><button class="button button-quiet" type="button" id="refreshDepositHistory">Refresh</button></div><small>Loading pending requests…</small></section>`],
    withdraw: ['Withdraw', '<p class="wallet-security-note">Check the address and network before sending.</p><label class="wallet-field-label" for="withdrawAsset">Asset</label><select class="wallet-field" id="withdrawAsset"><option value="">Loading assets…</option></select><label class="wallet-field-label" for="withdrawAmount">Amount</label><input class="wallet-field" id="withdrawAmount" type="number" min="0.00000001" step="0.00000001" placeholder="0.00"><label class="wallet-field-label" for="withdrawNetwork">Network</label><select class="wallet-field" id="withdrawNetwork"><option value="">Choose an asset first</option></select><small id="withdrawNetworkNote" class="wallet-helper">Networks update automatically when you select an asset.</small><label class="wallet-field-label" for="withdrawAddress">Destination address</label><input class="wallet-field" id="withdrawAddress" maxlength="200" autocomplete="off" placeholder="Paste your receiving wallet address"><button class="button button-primary wallet-submit" type="button" data-wallet-submit="withdrawal">Submit withdrawal request</button><p id="withdrawSubmitMessage" class="wallet-helper" role="status"></p>'],
    convert: ['Convert', '<p class="wallet-helper">Swap supported assets using a live market quote.</p><label class="wallet-field-label" for="convertFromAsset">From</label><select class="wallet-field" id="convertFromAsset"><option value="">Loading balances…</option></select><div class="wallet-convert-swap-row"><button class="button button-quiet" type="button" data-convert-swap aria-label="Swap">⇅ Swap</button></div><label class="wallet-field-label" for="convertToAsset">To</label><select class="wallet-field" id="convertToAsset"><option value="USDT">USDT</option></select><p id="convertNetworkNote" class="wallet-helper">Choose the assets you want to swap.</p><label class="wallet-field-label" for="convertAmount">Amount</label><input class="wallet-field" id="convertAmount" type="number" min="0.00000001" step="0.00000001" placeholder="0.00"><button class="button button-quiet wallet-submit" type="button" data-wallet-quote>Get quote</button><div class="wallet-address-placeholder" id="convertQuote" aria-live="polite"><small>Select assets and an amount to get a live quote.</small></div><button class="button button-primary wallet-submit" type="button" data-wallet-submit="convert" disabled>Confirm conversion</button><p id="convertSubmitMessage" class="wallet-helper" role="status"></p>'],
    send: ['Send', '<p class="wallet-helper">Transfer assets to another BIBYT account using an email or account ID.</p><label class="wallet-field-label" for="sendRecipient">Recipient email or account ID</label><input class="wallet-field" id="sendRecipient" maxlength="254" autocomplete="off" placeholder="Email or account ID"><label class="wallet-field-label" for="sendAsset">Asset</label><select class="wallet-field" id="sendAsset"><option value="">Loading wallet assets…</option></select><p id="sendNetworkNote" class="wallet-helper">Select an asset to view its network information. Internal transfers do not use a blockchain network.</p><label class="wallet-field-label" for="sendAmount">Amount</label><input class="wallet-field" id="sendAmount" type="number" min="0.00000001" step="0.00000001" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-submit="send">Send</button><p id="sendSubmitMessage" class="wallet-helper" role="status"></p>']
  };
  root.querySelectorAll('[data-wallet-action]').forEach(button => {
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => {
      root.querySelectorAll('[data-wallet-action]').forEach(item => {
        item.classList.toggle('active', item === button);
        item.setAttribute('aria-expanded', item === button ? 'true' : 'false');
      });
      const [label, markup] = actions[button.dataset.walletAction];
      title.textContent = label;
      content.innerHTML = markup;
      if (button.dataset.walletAction === 'convert') loadConversionForm(content, getUser);
      if (button.dataset.walletAction === 'withdraw') loadWithdrawalOptions(content, getUser);
      if (button.dataset.walletAction === 'send') loadSendOptions(content, getUser);
      if (button.dataset.walletAction === 'send') {
        const sendFormButton = content.querySelector('[data-wallet-submit="send"]');
        if (sendFormButton) sendFormButton.dataset.transferId = crypto.randomUUID().replace(/-/g, '');
      }
      if (button.dataset.walletAction === 'deposit') loadSharedDepositAddress(content, getUser);
    });
  });
  root.addEventListener('click', async event => {
    const swapButton = event.target.closest('[data-convert-swap]');
    if (swapButton) {
      const from = content.querySelector('#convertFromAsset');
      const to = content.querySelector('#convertToAsset');
      const quote = content.querySelector('#convertQuote');
      const confirm = content.querySelector('[data-wallet-submit="convert"]');
      if (!from || !to) return;
      const nextFrom = to.value;
      const nextTo = from.value;
      const canReverse = Array.from(from.options).some(option => option.value === nextFrom && !option.disabled);
      if (!canReverse) {
        const message = content.querySelector('#convertSubmitMessage');
        if (message) message.textContent = 'You need an available ' + nextFrom + ' balance to convert in this direction.';
        return;
      }
      from.value = nextFrom;
      to.value = nextTo;
      if (quote) quote.textContent = 'Direction changed. Get a fresh quote before confirming.';
      if (confirm) confirm.disabled = true;
      const message = content.querySelector('#convertSubmitMessage');
      if (message) message.textContent = '';
      return;
    }
    const copyButton = event.target.closest('#copyDepositAddress');
    if (copyButton) {
      const address = content.querySelector('#sharedDepositAddress')?.textContent || '';
      if (!address || address === 'Deposit address details will appear here when configured' || address === 'Wallet address service is reconnecting') return;
      try {
        await navigator.clipboard.writeText(address);
        notify('Deposit address copied.');
      } catch {
        notify('Copy is unavailable on this browser. Please select and copy the address.');
      }
      return;
    }
    const withdrawalButton = event.target.closest('[data-wallet-submit="withdrawal"]');
    if (withdrawalButton) {
      const asset = (content.querySelector("#withdrawAsset")?.value || "").trim().toUpperCase();
      const amount = content.querySelector("#withdrawAmount")?.value || "";
      const network = (content.querySelector("#withdrawNetwork")?.value || "").trim();
      const destinationAddress = (content.querySelector("#withdrawAddress")?.value || "").trim();
      const message = content.querySelector("#withdrawSubmitMessage");
      if (!asset || !network || !(Number(amount) > 0) || !destinationAddress) { if (message) message.textContent = "Enter the asset, amount, network and destination address."; return; }
      if (!window.confirm("Submit this withdrawal for administrator approval? The amount will be reserved from your available balance.")) return;
      withdrawalButton.disabled = true;
      if (message) message.textContent = "Submitting your request securely…";
      try {
        const result = await walletApi("/wallet/withdrawal-requests", getUser?.(), { method: "POST", body: JSON.stringify({ asset, amount, network, destinationAddress }) });
        content.innerHTML = '<section class="wallet-pending-confirmation" role="status" aria-live="polite"><div class="wallet-pending-icon" aria-hidden="true">✓</div><span class="eyebrow">WITHDRAWAL REQUEST</span><h3>Pending</h3><p>Your withdrawal request has been received and recorded in the BIBYT ledger.</p><p class="wallet-helper">The amount is reserved while an administrator reviews your request. You do not need to submit it again.</p><div class="wallet-pending-details"><div><span>Asset</span><strong>' + escapeHtml(asset) + '</strong></div><div><span>Amount</span><strong>' + escapeHtml(String(amount)) + ' ' + escapeHtml(asset) + '</strong></div><div><span>Network</span><strong>' + escapeHtml(network) + '</strong></div><div><span>Status</span><strong>Pending administrator review</strong></div></div></section>';
        notify("Withdrawal request submitted. Status: Pending.");
        await loadWalletAccount(root, getUser, getMarkets);
      } catch (error) { if (message) message.textContent = error.message; notify(error.message); }
      finally { withdrawalButton.disabled = false; }
      return;
    }
    const quoteButton = event.target.closest('[data-wallet-quote]');
    if (quoteButton) {
      await refreshConversionQuote(content, getUser, notify);
      return;
    }
    const convertButton = event.target.closest('[data-wallet-submit="convert"]');
    if (convertButton) {
      const fromAsset = content.querySelector('#convertFromAsset')?.value || '';
      const toAsset = content.querySelector('#convertToAsset')?.value || '';
      const amount = content.querySelector('#convertAmount')?.value || '';
      const message = content.querySelector('#convertSubmitMessage');
      if (!fromAsset || !toAsset || fromAsset === toAsset || !(Number(amount) > 0)) {
        if (message) message.textContent = 'Choose two different assets and enter a valid amount.';
        return;
      }
      if (!window.confirm('Confirm this BIBYT ledger conversion using a fresh market quote?')) return;
      convertButton.disabled = true;
      if (message) message.textContent = 'Getting a fresh market quote and updating your wallet…';
      try {
        const conversionId = crypto.randomUUID().replace(/-/g, '');
        const result = await walletApi('/wallet/conversions', getUser?.(), {
          method: 'POST', body: JSON.stringify({ fromAsset, toAsset, amount, conversionId })
        });
        if (message) message.textContent = 'Conversion recorded: ' + money(result.conversion?.fromAmount) + ' ' + fromAsset + ' → ' + money(result.conversion?.toAmount) + ' ' + toAsset + '. BIBYT ledger reference: ' + (result.conversion?.id || conversionId);
        notify('BIBYT conversion completed.');
        await loadWalletAccount(root, getUser, getMarkets);
        await loadConversionForm(content, getUser);
      } catch (error) {
        if (message) message.textContent = error.message;
        notify(error.message);
      } finally { convertButton.disabled = false; }
      return;
    }
    const sendButton = event.target.closest('[data-wallet-submit="send"]');
    if (sendButton) {
      const recipient = (content.querySelector('#sendRecipient')?.value || '').trim();
      const asset = (content.querySelector('#sendAsset')?.value || '').trim().toUpperCase();
      const amount = content.querySelector('#sendAmount')?.value || '';
      const message = content.querySelector('#sendSubmitMessage');
      if (!recipient || !asset || !(Number(amount) > 0)) {
        if (message) message.textContent = 'Enter the recipient, asset and a valid amount.';
        return;
      }
      if (!window.confirm('Confirm this BIBYT ledger transfer? Completed transfers cannot be reversed.')) return;
      sendButton.disabled = true;
      if (message) message.textContent = 'Verifying recipient and available balance…';
      try {
        const transferId = sendButton.dataset.transferId || crypto.randomUUID().replace(/-/g, '');
        sendButton.dataset.transferId = transferId;
        const result = await walletApi('/wallet/internal-transfers', getUser?.(), {
          method: 'POST', body: JSON.stringify({ recipient, asset, amount, transferId })
        });
        if (message) message.textContent = 'Transfer recorded in the BIBYT ledger. No blockchain transaction was created. Reference: ' + (result.transfer?.id || transferId);
        notify('BIBYT transfer completed.');
        sendButton.dataset.transferId = crypto.randomUUID().replace(/-/g, '');
        await loadWalletAccount(root, getUser, getMarkets);
      } catch (error) {
        if (message) message.textContent = error.message;
        notify(error.message);
      } finally {
        sendButton.disabled = false;
      }
      return;
    }
    const button = event.target.closest('[data-wallet-submit="deposit"]');
    if (!button) return;
    const asset = content.querySelector('#depositAsset')?.value || '';
    const network = content.querySelector('#depositNetwork')?.value || '';
    const amount = content.querySelector('#depositAmount')?.value || '';
    const txid = content.querySelector('#depositTxid')?.value.trim() || '';
    const receiptFile = content.querySelector('#depositReceiptFile')?.files?.[0];
    const message = content.querySelector('#depositSubmitMessage');
    if (!asset || !network || !(Number(amount) > 0) || !txid || !receiptFile) {
      if (message) message.textContent = 'Choose the asset and network, enter the amount and transaction hash, and attach a payment screenshot.';
      return;
    }
    button.disabled = true;
    if (message) message.textContent = 'Preparing your screenshot and checking the transaction on the blockchain…';
    try {
      const receiptImage = await compressDepositReceipt(receiptFile);
      const result = await walletApi('/wallet/deposit-requests', getUser?.(), {
        method: 'POST', body: JSON.stringify({ asset, network, amount, txid, receiptImage, receiptFileName: String(receiptFile.name || 'Payment screenshot').slice(0, 120) })
      });
      if (message) message.textContent = 'Deposit submitted. Status: ' + (result.request?.chainStatus || result.request?.status || 'pending') + '. Your request is pending administrator review; no wallet credit is made until approval.';
      content.querySelector('#depositAmount').value = '';
      content.querySelector('#depositTxid').value = '';
      content.querySelector('#depositReceiptFile').value = '';
      notify('Deposit submitted for verification and administrator review.');
      await loadWalletAccount(root, getUser, getMarkets);
      await loadDepositRequestHistory(content);
    } catch (error) {
      if (message) message.textContent = error.message;
      notify(error.message);
    } finally {
      button.disabled = false;
    }
  });
  const standaloneDeposit = root.dataset.depositStandalone === 'true';
  const standaloneWithdraw = root.dataset.withdrawStandalone === 'true';
  if (standaloneDeposit && root.classList.contains('visible')) {
    const [label, markup] = actions.deposit;
    if (title) title.textContent = label;
    if (content) { content.innerHTML = markup; loadSharedDepositAddress(content, getUser); }
  }
  if (standaloneWithdraw && root.classList.contains('visible')) {
    const [label, markup] = actions.withdraw;
    if (title) title.textContent = label;
    if (content) { content.innerHTML = markup; loadWithdrawalOptions(content, getUser); }
  }
  if (root.classList.contains('visible') && !standaloneDeposit && !standaloneWithdraw) loadWalletAccount(root, getUser, getMarkets);
}

export async function bindHomeDepositQr(content, notify = () => {}) {
  const assetSelect = content.querySelector('#homeDepositAsset');
  const networkSelect = content.querySelector('#homeDepositNetwork');
  const addressNode = content.querySelector('#homeSharedDepositAddress');
  const noteNode = content.querySelector('#homeDepositAddressNote');
  const qrPanel = content.querySelector('#homeDepositQrPanel');
  const qrImage = content.querySelector('#homeDepositQrImage');
  const copyButton = content.querySelector('#homeCopyDepositAddress');
  if (!assetSelect || !networkSelect || !addressNode || !qrPanel || !qrImage) return;
  try {
    const response = await fetch(API_BASE + '/wallet/deposit-addresses', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok || result.success !== true) throw new Error(result.error || 'Wallet address service is reconnecting');
    const addresses = (result.items || []).filter(item => item.asset && item.network && item.address);
    const assets = [...new Set(addresses.map(item => String(item.asset).toUpperCase()))].sort();
    assetSelect.innerHTML = assets.length ? assets.map(asset => '<option value="' + escapeHtml(asset) + '">' + escapeHtml(asset) + '</option>').join('') : '<option value="">Deposit asset options will appear here when configured</option>';
    const updateAddress = () => {
      const match = addresses.find(item => String(item.asset).toUpperCase() === assetSelect.value && item.network === networkSelect.value);
      const address = match?.address || '';
      const canUse = Boolean(address && match?.verificationAvailable === true);
      addressNode.textContent = address || 'Deposit address details will appear here when configured';
      addressNode.dataset.address = address;
      qrPanel.hidden = !canUse;
      qrImage.removeAttribute('src');
      if (canUse) {
        qrImage.src = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data=' + encodeURIComponent(address);
        qrImage.alt = 'QR code for ' + assetSelect.value + ' on ' + networkSelect.value;
      }
      if (copyButton) copyButton.disabled = !canUse;
      if (noteNode) noteNode.textContent = canUse
        ? depositNetworkGuidance(assetSelect.value, networkSelect.value) + ' This is a shared BIBYT address. After blockchain verification, an administrator must match the payment to your account before wallet credit.'
        : (address ? 'Verification options for this asset and network are being prepared.' : 'Deposit address details for this asset and network are being prepared.');
    };
    const updateNetworks = () => {
      const networks = [...new Set(addresses.filter(item => String(item.asset).toUpperCase() === assetSelect.value).map(item => item.network))].sort();
      networkSelect.innerHTML = networks.length ? networks.map(network => '<option value="' + escapeHtml(network) + '">' + escapeHtml(depositNetworkLabel(assetSelect.value, network)) + '</option>').join('') : '<option value="">Network options will appear here when configured</option>';
      updateAddress();
    };
    assetSelect.addEventListener('change', updateNetworks);
    networkSelect.addEventListener('change', updateAddress);
    copyButton?.addEventListener('click', async () => {
      const address = addressNode.dataset.address || '';
      if (!address) return;
      try { await navigator.clipboard.writeText(address); notify('Deposit address copied.'); }
      catch { notify('Select and copy the address to continue.'); }
    });
    updateNetworks();
  } catch (error) {
    addressNode.textContent = 'Wallet address service is reconnecting';
    qrPanel.hidden = true;
    if (noteNode) noteNode.textContent = error.message;
  }
}
