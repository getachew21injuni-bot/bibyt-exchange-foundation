const API = 'https://api.bibytpro.com';
const kycPreviewUrls = new Set();
function clearKycPreviewUrls() { for (const url of kycPreviewUrls) URL.revokeObjectURL(url); kycPreviewUrls.clear(); }
async function getKycPreviewUrl(submissionId, side, token) {
  if (!submissionId) return '';
  const response = await fetch(API + '/admin/kyc-requests/' + encodeURIComponent(submissionId) + '/document?side=' + side, {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store'
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'Could not load private identity document.');
  }
  const url = URL.createObjectURL(await response.blob());
  kycPreviewUrls.add(url);
  return url;
}

const sections = [
  { id: 'overview', label: 'Dashboard', icon: '', title: 'Dashboard Overview', endpoint: '/admin/overview', description: 'Platform summary and admin tools.' },
  { id: 'users', label: 'Users', icon: '', title: 'User Accounts', endpoint: '/admin/users', description: 'Manage customer accounts.' },
  { id: 'login-history', label: 'Login History', icon: '', title: 'Login History', endpoint: '/admin/login-history', description: 'Customer sign-in records.' },
  { id: 'activity', label: 'User Activity', icon: '', title: 'User Activity', endpoint: '/admin/activity', description: 'Account and admin activity.' },
  { id: 'notifications', label: 'Notifications', icon: '', title: 'Notifications', endpoint: '/admin/notifications', description: 'Send customer notifications.' },
  { id: 'kyc', label: 'KYC', icon: '', title: 'KYC Submissions', endpoint: '/admin/kyc-requests', description: 'Review identity checks.' },
  { id: 'email', label: 'Email', icon: '', title: 'Email Center', endpoint: '/admin/notifications', description: 'Send a one-time email and BIBYT inbox message to selected customers.' },
  { id: 'analytics', label: 'Analytics', icon: '', title: 'Platform Analytics', endpoint: '/admin/analytics', description: 'Live summaries of recorded platform activity and wallet balances.' },
  { id: 'deposits', label: 'Deposits', icon: '', title: 'Deposit Requests', endpoint: '/admin/wallet-requests', requestType: 'deposit', description: 'Review deposit requests.' },
  { id: 'withdrawals', label: 'Withdrawals', icon: '', title: 'Withdrawal Requests', endpoint: '/admin/wallet-requests', requestType: 'withdrawal', description: 'Review withdrawals.' },
  { id: 'transfers', label: 'Internal Transfers', icon: '', title: 'Internal Transfers', endpoint: '/admin/internal-transfers', description: 'Review completed customer-to-customer wallet transfers.' },
  { id: 'addresses', label: 'Addresses', icon: '', title: 'Shared Deposit Addresses', endpoint: '/admin/deposit-addresses', description: 'Manage shared deposit addresses.' },
  { id: 'trades', label: 'Trades', icon: '', title: 'Trade Activity', endpoint: '/admin/trades', description: 'Review recorded trade activity.' },
  { id: 'binance-testnet', label: 'Binance Testnet', icon: '₿', title: 'Binance Spot Testnet', endpoint: '/admin/binance-testnet/account', description: 'Read the test account and validate approved Spot Testnet orders only.' },
  { id: 'orders', label: 'Orders', icon: '', title: 'Customer Orders', endpoint: '/admin/orders', description: 'Review customer limit orders, remaining quantities and reserved assets.' },
  { id: 'trade-fills', label: 'Trade Fills', icon: '', title: 'Customer Trade Fills', endpoint: '/admin/trade-fills', description: 'Review completed customer-to-customer matches and settlement records.' },
  { id: 'brokerage', label: 'Brokerage', icon: '', title: 'Brokerage', description: 'Brokerage configuration and account mapping will be connected here.' },
  { id: 'trade-controls', label: 'Trade Management', icon: '', title: 'Trade Management', endpoint: '/admin/trade-controls', description: 'Manage real-money trading permissions, market availability, limits and settlement monitoring.' },
  { id: 'assets', label: 'Assets', icon: '', title: 'Asset Configuration', endpoint: '/admin/assets', description: 'Configure supported coins, their networks and availability.' },
  { id: 'wallets', label: 'Wallet Management', icon: '', title: 'Wallet Management', endpoint: '/admin/wallets', description: 'Review balances, make audited adjustments and inspect the wallet ledger.' },
  { id: 'support', label: 'Support', icon: '', title: 'Support Requests', endpoint: '/admin/support-threads', description: 'Manage support requests.' },
  { id: 'settings', label: 'Settings', icon: '', title: 'Administration Settings', description: 'Administrator preferences and platform settings will be connected here.' },
  { id: 'ledger', label: 'Trade Ledger', icon: '', title: 'Trade Ledger', endpoint: '/admin/trade-ledger', description: 'Review recorded trade-ledger entries.' },
  { id: 'audit', label: 'Audit Log', icon: '', title: 'Administrator Audit Log', endpoint: '/admin/audit-logs', description: 'Review admin activity.' }
];

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = value => Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-US',{maximumFractionDigits:8}) : '—';
const date = value => value ? esc(String(value).replace('T',' ').replace('Z',' UTC')) : '—';

function overviewMarkup(counts = {}) {
  const cards = [
    ['Saved User Profiles', counts.users],
    ['Pending Deposits', counts.pendingDeposits],
    ['Pending Withdrawals', counts.pendingWithdrawals],
    ['Pending KYC', counts.pendingKyc],
    ['Open Support', counts.openSupport],
    ['Active Trades', counts.activeTrades]
  ];
  const quick = [
    ['users','','Users'],['activity','','User Activity'],['assets','','Manage Assets'],
    ['withdrawals','','Withdrawals'],['transfers','','Transfers'],['audit','','History']
  ];
  return `<section class="bibyt-admin-quick"><div class="bibyt-admin-block-title"><div><span class="eyebrow">QUICK ACTIONS</span><h3>Quick access</h3></div></div><div class="bibyt-admin-quick-grid">${quick.map(([id,icon,label])=>`<button type="button" class="bibyt-admin-quick-button" data-admin-tab="${id}"><strong>${label}</strong></button>`).join('')}</div></section>
    <div class="admin-metric-grid">${cards.map(([label,value]) => `<article class="admin-metric"><span>${label}</span><strong>${value ?? '—'}</strong><small>Live records returned by BIBYT services</small></article>`).join('')}</div>
    <div class="admin-safe-note"><strong>Live administration connection</strong><span>Counts are read from BIBYT services. Wallet requests and balances are internal records; a displayed request or balance is not proof of on-chain funds or completed payout.</span></div>
    <section class="admin-safe-note"><strong>Service connection test</strong><span>Run a live, temporary write/read/delete check against Firestore and the private KYC document bucket. Test records and files are removed automatically.</span><button type="button" class="admin-action-button" data-admin-action="dependency-check">Run connection test</button><div id="admin-dependency-status" role="status" aria-live="polite"></div></section>`;
}

function analyticsMarkup(data = {}) {
  const cards = [
    ['Registered customers', data.users],
    ['Wallet records', data.walletRecords],
    ['Pending deposits', data.pendingDeposits],
    ['Pending withdrawals', data.pendingWithdrawals],
    ['Recorded transfers', data.completedTransfers],
    ['Recorded trades', data.trades]
  ];
  const balances = (data.balancesByAsset || []).map(item => `<tr><td><strong>${esc(item.asset)}</strong></td><td>${fmt(item.balance)}</td><td>${fmt(item.reserved)}</td><td>${fmt(item.available)}</td><td>${item.records}</td></tr>`).join('');
  const tradeRows = (data.tradeStatuses || []).map(item => `<tr><td>${esc(item.status)}</td><td>${item.count}</td></tr>`).join('');
  return `<div class="admin-metric-grid">${cards.map(([label,value]) => `<article class="admin-metric"><span>${label}</span><strong>${value ?? 0}</strong><small>Recorded platform data</small></article>`).join('')}</div>
    <h3>Recorded wallet balances by asset</h3><p class="wallet-helper">These figures show recorded wallet balances; reserve backing is not independently verified.</p>
    <div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Asset</th><th>Balance</th><th>Reserved</th><th>Available</th><th>Wallet records</th></tr></thead><tbody>${balances || '<tr><td colspan="5">No wallet records found.</td></tr>'}</tbody></table></div>
    <h3>Trade records by status</h3><div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Status</th><th>Records</th></tr></thead><tbody>${tradeRows || '<tr><td colspan="2">No trade records found.</td></tr>'}</tbody></table></div>
    <p class="admin-safe-note">Analytics summarizes the current wallet ledger. ${data.legacyWalletRecords ?? 0} older or inconsistent records are excluded. Figures do not confirm reserve backing, live exchange execution, or blockchain settlement.</p>`;
}

function assetsMarkup(items = []) {
  const rows = items.map(item => '<tr><td><strong>' + esc(item.symbol) + '</strong></td><td>' + esc(item.name) + '</td><td>' + esc((item.networks || []).join(', ') || 'No networks configured') + '</td><td>' + (item.enabled ? 'Enabled' : 'Disabled') + '</td><td>' + date(item.updatedAt) + '</td></tr>').join('');
  return '<section class="admin-notification-composer"><h3>Add or update an asset</h3><form data-admin-asset><label>Asset symbol<input name="symbol" maxlength="15" required placeholder="BTC"></label><label>Asset name<input name="name" maxlength="80" required placeholder="Bitcoin"></label><label>Supported networks<textarea name="networks" rows="2" placeholder="Bitcoin, Lightning (one per line)"></textarea></label><label><input type="checkbox" name="enabled"> Enable this asset in configuration</label><button class="admin-action-button" type="submit">Save asset</button><small>Asset configuration is separate from customer balances and shared deposit addresses. Enabling an asset does not enable blockchain deposit verification.</small></form></section><h3>Configured assets</h3>' + (items.length ? '<div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Symbol</th><th>Name</th><th>Networks</th><th>Status</th><th>Updated</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p class="wallet-helper">No assets configured yet. Add the supported coins here.</p>');
}
function tradeControlsMarkup(data = {}) {
  const controls = data.controls || {};
  const assets = Array.isArray(controls.allowedAssets) ? controls.allowedAssets.join(', ') : 'BTC, ETH, BNB, SOL, XRP, DOGE, PAXG, XAUT';
  const users = Array.isArray(data.users) ? data.users : [];
  const saved = new Map((data.userControls || []).map(item => [item.uid, item]));
  const selectedUid = users[0]?.uid || '';
  const selected = saved.get(selectedUid) || {};
  const options = users.map(user => {
    const item = saved.get(user.uid) || {};
    const label = (user.displayName || user.email || user.uid) + (user.email && user.displayName ? ' — ' + user.email : '');
    return '<option value="' + esc(user.uid) + '" data-email="' + esc(user.email || '') + '" data-enabled="' + (item.tradingEnabled === false ? 'false' : 'true') + '" data-min="' + esc(item.minOrderUsdt ?? '') + '" data-max="' + esc(item.maxOrderUsdt ?? '') + '">' + esc(label) + '</option>';
  }).join('');
  return `<section class="admin-notification-composer admin-trade-controls">
    <div class="admin-trade-controls-heading"><div><span class="eyebrow">BIBYT TRADE ENGINE</span><h3>Trade Management</h3><p>Manage market-based timed trading, customer access, order limits and settlement monitoring.</p></div><span class="admin-trade-mode is-ready">PANEL READY</span></div>
    <section class="admin-notification-composer" style="margin:0 0 18px">
      <h3>Normal Trading — Market-Based Settlement</h3>
      <p>Normal customer trades always settle from verified market prices. Admin outcome overrides do not apply to real-money trades.</p>
      <div class="admin-trade-status-grid">
        <div class="admin-trade-status-item"><span>Settlement mode</span><strong class="is-ready">Market-Based</strong></div>
        <div class="admin-trade-status-item"><span>Customer funds</span><strong class="is-ready">Normal USDT wallet</strong></div>
        <div class="admin-trade-status-item"><span>Settlement record</span><strong class="is-ready">Wallet ledger</strong></div>
      </div>
    </section>
    <section class="admin-notification-composer" style="margin:0 0 18px">
      <h3>Test Trade Outcome Control</h3>
      <p>Applies only to test trades in the existing demo wallet and demo trade ledger. Real-money USDT trades always use verified market settlement.</p>
      <div class="admin-trade-status-grid">
        <div class="admin-trade-status-item"><span>Test trading status</span><strong class="${data.demoControls?.enabled ? 'is-ready' : ''}">${data.demoControls?.enabled ? 'Enabled' : 'Not enabled'}</strong></div>
        <div class="admin-trade-status-item"><span>Current test outcome</span><strong>${esc(String(data.demoControls?.mode || 'market').toUpperCase())}</strong></div>
      </div>
      <form data-demo-trade-outcome>
        <label>Outcome for new test trades
          <select name="mode">
            <option value="market" ${(data.demoControls?.mode || 'market') === 'market' ? 'selected' : ''}>MARKET — verified market result</option>
            <option value="win" ${data.demoControls?.mode === 'win' ? 'selected' : ''}>WIN — estimated positive P/L</option>
            <option value="lose" ${data.demoControls?.mode === 'lose' ? 'selected' : ''}>LOSE — estimated negative P/L</option>
          </select>
        </label>
        <button class="admin-action-button" type="submit">Save test trade outcome</button>
      </form>
      <h4>Estimated result at the minimum stake in each tier</h4>
      <div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Stake tier</th><th>Example stake</th><th>Rate</th><th>WIN estimate</th><th>LOSE estimate</th></tr></thead><tbody>
        ${(data.durationPayoutTiers || []).map(tier => {
          const stake = Number(tier.min);
          const estimate = Math.round((stake * Number(tier.rate) / 100 + Number.EPSILON) * 100) / 100;
          return '<tr><td>' + esc(tier.label) + '</td><td>' + fmt(stake) + ' USDT</td><td>' + fmt(tier.rate) + '%</td><td>+' + fmt(estimate) + ' USDT</td><td>-' + fmt(estimate) + ' USDT</td></tr>';
        }).join('') || '<tr><td colspan="5">Payout estimates are unavailable.</td></tr>'}
      </tbody></table></div>
      <p class="wallet-helper">WIN/LOSE figures are estimated profit or loss, not the returned stake. MARKET can produce a different result from the verified exit price. The selected mode is stored on each new test trade.</p>
    </section>
    <section class="admin-notification-composer" style="margin:0 0 18px">
      <h3>Live Trade Monitoring</h3>
      <p>Read-only view of real customer timed trades and settlement records. This panel cannot alter a trade result.</p>
      <div class="admin-trade-status-grid">
        <div class="admin-trade-status-item"><span>Active timed trades</span><strong>${Number(data.monitoring?.activeTrades || 0)}</strong></div>
        <div class="admin-trade-status-item"><span>Pending review</span><strong>${Number(data.monitoring?.pendingReviewTrades || 0)}</strong></div>
        <div class="admin-trade-status-item"><span>Settlement rule</span><strong class="is-ready">Verified market price</strong></div>
      </div>
      <h4>Duration and payout schedule</h4>
      <p class="wallet-helper">Change the disclosed rate and duration for each stake tier. Stake ranges stay fixed. New settings apply only to newly accepted trades; existing trades retain their recorded terms.</p>
      <form data-trade-payout-schedule>
        <div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Stake range</th><th>Payout rate (%)</th><th>Duration (seconds)</th></tr></thead><tbody>
          ${(data.durationPayoutTiers || []).map((tier,index) => `<tr><td>${esc(tier.label)}</td><td><input aria-label="Payout rate for ${esc(tier.label)}" name="rate_${index}" type="number" min="1" max="100" step="0.01" value="${esc(tier.rate)}" required></td><td><input aria-label="Duration for ${esc(tier.label)}" name="seconds_${index}" type="number" min="10" max="3600" step="1" value="${esc(tier.seconds)}" required></td></tr>`).join('') || '<tr><td colspan="3">Schedule unavailable.</td></tr>'}
        </tbody></table></div>
        <button class="admin-action-button" type="submit">Save duration and payout schedule</button>
      </form>
      <h4>Recent market settlements</h4>
      <div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Market</th><th>Side</th><th>Result</th><th>Exit price</th><th>P/L (USDT)</th><th>Completed</th></tr></thead><tbody>
        ${(data.monitoring?.recentSettlements || []).map(item => `<tr><td>${esc(item.market || '—')}</td><td>${esc(String(item.side || '—').toUpperCase())}</td><td>${esc(String(item.result || '—').toUpperCase())}</td><td>${fmt(item.exitPrice)}</td><td>${fmt(item.pnlUSDT)}</td><td>${date(item.completedAt)}</td></tr>`).join('') || '<tr><td colspan="6">No completed timed-trade settlements found.</td></tr>'}
      </tbody></table></div>
    </section>
    <div class="admin-trade-status-grid">
      <div class="admin-trade-status-item"><span>Customer order placement</span><strong class="${controls.placementEnabled ? 'is-ready' : ''}">${controls.placementEnabled ? 'Enabled by deployment' : 'Deployment switch off'}</strong></div>
      <div class="admin-trade-status-item"><span>Customer order matching</span><strong class="${controls.matchingEnabled ? 'is-ready' : ''}">${controls.matchingEnabled ? 'Enabled by deployment' : 'Deployment switch off'}</strong></div>
      <div class="admin-trade-status-item"><span>Execution venue</span><strong class="is-ready">BIBYT customer book</strong></div>
    </div>
    <form data-trade-controls>
      <h4>Global trading controls</h4>
      <label><input type="checkbox" name="enabled" ${controls.enabled === true ? 'checked' : ''}> Trading enabled for eligible accounts</label>
      <label><input type="checkbox" name="quickTradesEnabled" ${controls.quickTradesEnabled === true ? 'checked' : ''}> Quick Trade enabled</label>
      <div class="admin-trade-limit-grid">
        <label>Default minimum order (USDT)<input name="minOrderUsdt" type="number" min="1" max="10000000" step="0.01" value="${esc(controls.minOrderUsdt ?? 100)}" required></label>
        <label>Default maximum order (USDT)<input name="maxOrderUsdt" type="number" min="1" max="100000000" step="0.01" value="${esc(controls.maxOrderUsdt ?? 100000)}" required></label>
      </div>
      <label>Allowed market symbols<input name="allowedAssets" maxlength="2000" value="${esc(assets)}" required><small>Separate symbols with commas, for example BTC, ETH, SOL, PAXG.</small></label>
      <button class="admin-action-button" type="submit">Save global trade controls</button>
    </form>
    <form data-user-trade-control>
      <h4>Registered user trade controls</h4>
      <label>Select registered user<select name="uid" required>${options}</select></label>
      <label><input type="checkbox" name="tradingEnabled" ${selected.tradingEnabled === false ? '' : 'checked'}> Trading enabled for this account</label>
      <div class="admin-trade-limit-grid">
        <label>Minimum order override (USDT)<input name="minOrderUsdt" type="number" min="1" step="0.01" placeholder="Use global default" value="${esc(selected.minOrderUsdt ?? '')}"></label>
        <label>Maximum order override (USDT)<input name="maxOrderUsdt" type="number" min="1" step="0.01" placeholder="Use global default" value="${esc(selected.maxOrderUsdt ?? '')}"></label>
      </div>
      <small>Leave either limit empty to inherit the global setting. Changes are saved to this customer account and enforced by the Worker.</small>
      <button class="admin-action-button" type="submit">Save trade controls</button>
      <p id="selectedTradeControlStatus" class="wallet-helper" role="status" aria-live="polite">Current settings loaded for ${esc(users[0]?.email || users[0]?.displayName || 'selected account')}.</p>
    </form>
    <p class="admin-safe-note"><strong>Market-based settlement</strong><span>Quick Trades use the customer's normal USDT wallet. Results are calculated by the server from recorded market prices and written to the customer wallet ledger.</span></p>
  </section>`;
}
function rowsMarkup(section, items = []) {
  if (!items.length) return '<p class="wallet-helper">No records found in this collection.</p>';
  const row = item => {
    if (section === 'users') return `<tr><td><strong>${esc(item.displayName || item.email || 'User')}</strong><small>${esc(item.id)}</small></td><td>${esc(item.email || 'Email not stored in profile')}</td><td>${esc(item.accountStatus || 'active')}</td><td><button class="admin-action-button" data-admin-action="user-detail" data-uid="${esc(item.id)}">View details</button><button class="admin-action-button" data-admin-action="user-status" data-uid="${esc(item.id)}" data-status="${item.accountStatus === 'suspended' ? 'active' : 'suspended'}">${item.accountStatus === 'suspended' ? 'Reactivate' : 'Suspend'}</button></td></tr>`;
    if (section === 'login-history') return `<tr><td><strong>${esc(item.displayName || 'Customer')}</strong><small>${esc(item.uid)}</small></td><td>${esc(item.email || '—')}</td><td>${date(item.lastLoginAt)}</td><td>${item.disabled ? 'Suspended' : 'Active'}</td><td>${item.emailVerified ? 'Verified' : 'Unverified'}</td></tr>`;
    if (section === 'activity') return `<tr><td>${date(item.createdAt)}</td><td>${esc(item.eventType || item.type || 'Activity')}</td><td><small>${esc(item.uid || '—')}</small></td><td>${esc(item.summary || item.description || 'Recorded event')}</td></tr>`;
    if (section === 'notifications') return `<tr><td>${date(item.createdAt)}</td><td>${esc(item.title || 'Notification')}</td><td><small>${esc(item.uid)}</small></td><td>${esc(item.body || item.message || '')}</td><td>${item.read ? 'Read' : 'Unread'}</td></tr>`;
    if (section === 'deposits' || section === 'withdrawals') return `<tr><td><strong>${esc(item.displayName || item.email || 'Customer')}</strong><small>${esc(item.email || item.uid || '')}</small><small>${esc(item.uid || '')}</small></td><td><strong>${fmt(item.amount)} ${esc(item.asset || 'USDT')}</strong><small>${esc(item.network || '')}</small></td><td>${item.type === 'deposit' ? `<small>TXID: ${esc(item.txid || '—')}</small><small>To: ${esc(item.depositAddress || '—')}</small><small>Chain: ${esc(item.chainStatus || '—')} · ${fmt(item.confirmations)} / ${fmt(item.requiredConfirmations)} confirmations</small>${item.receiptImage ? `<details><summary>View receipt</summary><img src="${esc(item.receiptImage)}" alt="Customer payment receipt" loading="lazy" style="display:block;max-width:220px;max-height:220px;margin-top:8px;border-radius:8px"></details>` : '<small>No receipt attached</small>'}` : `<small>Destination: ${esc(item.destinationAddress || '—')}</small>`}</td><td>${date(item.createdAt)}</td><td><strong>${item.status === 'pending' ? 'PENDING' : esc(String(item.status || '—').replaceAll('_',' ').toUpperCase())}</strong>${item.type === 'deposit' && item.addressMode === 'shared' ? '<small style="color:#d9a441;font-weight:700">SHARED ADDRESS · CUSTOMER ATTRIBUTION REQUIRED</small><small>Blockchain confirmation does not identify the sender. Match the payment to this customer before crediting.</small>' : item.type === 'deposit' && item.addressMode === 'customer_assigned' ? '<small>Customer-assigned receiving address</small>' : item.type === 'withdrawal' && item.status === 'approved' ? '<small>Funds remain reserved while payout is arranged.</small>' : item.type === 'withdrawal' && item.status === 'completed' ? (item.payoutTxid ? '<small>Payout reference: ' + esc(item.payoutTxid) + '</small>' : '<small>Legacy ledger-only completion; no external payout reference.</small>') : ''}${item.adminNote ? `<small>Note: ${esc(item.adminNote)}</small>` : ''}</td><td>${item.type === 'withdrawal' && ['pending','approved'].includes(item.status) ? `<button class="admin-action-button danger" data-admin-action="wallet-reject" data-id="${esc(item.id)}">Reject</button>${item.status === 'pending' ? `<button class="admin-action-button" data-admin-action="wallet-approve-withdrawal" data-id="${esc(item.id)}">Approve request</button>` : `<button class="admin-action-button" data-admin-action="wallet-complete-withdrawal" data-id="${esc(item.id)}">Confirm payout sent</button>`}` : item.type === 'deposit' && item.status === 'pending' ? `<button class="admin-action-button danger" data-admin-action="wallet-reject" data-id="${esc(item.id)}">Reject</button><button class="admin-action-button" data-admin-action="wallet-approve-deposit" data-id="${esc(item.id)}">Verify & credit</button>` : '—'}</td></tr>`;
    if (section === 'transfers') return `<tr><td>${date(item.createdAt)}</td><td><small>${esc(item.senderEmail || item.senderUid || '—')}</small><small>${esc(item.senderUid || '')}</small></td><td><small>${esc(item.recipientEmail || item.recipientUid || '—')}</small><small>${esc(item.recipientUid || '')}</small></td><td>${fmt(item.amount)} ${esc(item.asset || '')}</td><td>${esc(item.status || 'completed')}<small>Internal ledger transfer · no blockchain transaction</small></td><td><code>${esc(item.id || '—')}</code></td></tr>`;
    if (section === 'kyc') return `<tr><td><strong>${esc(item.legalName || 'Customer')}</strong><small>${esc(item.email || item.uid)}</small><small>${esc(item.country || '')} · ${esc(item.documentType || '')}</small></td><td>${esc(item.status)}</td><td><button class="admin-action-button" data-admin-action="kyc-open" data-id="${esc(item.id)}" data-name="${esc(item.legalName || 'Customer')}" data-email="${esc(item.email || '')}" data-country="${esc(item.country || '')}" data-document-type="${esc(item.documentType || '')}" data-submitted="${esc(item.createdAt || '')}" data-hasback="${item.hasBackDocument ? 'true' : 'false'}">Review documents</button></td><td>${date(item.createdAt)}</td><td>${item.status === 'pending' ? `<button class="admin-action-button" data-admin-action="kyc-review" data-id="${esc(item.id)}" data-status="approved">Approve</button><button class="admin-action-button danger" data-admin-action="kyc-review" data-id="${esc(item.id)}" data-status="rejected">Reject</button>` : '—'}</td></tr>`;
    if (section === 'support') return `<tr><td><strong>${esc(item.subject || 'Support request')}</strong><small>${esc(item.lastMessage || '')}</small></td><td><strong>${esc(item.customerName || 'Customer')}</strong><small>${esc(item.email || item.uid)}</small></td><td>${esc(item.status)} ${item.unreadByAdmin ? '<span class="admin-unread-tag">NEW</span>' : ''} </td><td><button class="admin-action-button" data-admin-action="support-open" data-id="${esc(item.id)}">Open conversation</button><button class="admin-action-button" data-admin-action="support-status" data-id="${esc(item.id)}" data-status="pending">Pending</button><button class="admin-action-button" data-admin-action="support-status" data-id="${esc(item.id)}" data-status="closed">Close</button></td></tr>`;
    if (section === 'wallets') return `<tr><td><small>${esc(item.uid || item.id)}</small></td><td>${esc(item.asset || item.coin || '—')}</td><td>${fmt(item.balance ?? item.available ?? item.total)}</td><td>${fmt(item.reserved)}</td><td>${date(item.updatedAt)}</td></tr>`;
    if (section === 'trades') return `<tr><td><small>${esc(item.uid)}</small></td><td>${esc(item.asset)} / USDT · ${esc(item.side)}</td><td>${fmt(item.amount)} USDT</td><td>${esc(item.status)}</td><td>${esc(item.result || 'Pending')}</td></tr>`;
    if (section === 'orders') return `<tr><td><strong>${esc(item.market || '—')}</strong><small>${esc(item.id)}</small></td><td>${esc(String(item.side || '—').toUpperCase())}</td><td>${fmt(item.limitPrice)} USDT</td><td>${fmt(item.originalQuantity)} ${esc(item.baseAsset || '')}</td><td>${fmt(item.remainingQuantity)} ${esc(item.baseAsset || '')}</td><td>${esc(item.status || '—')}</td><td>${esc(item.reservedAsset || '—')} · ${fmt(item.reservedAmount)}</td><td><small>${esc(item.uid || '—')}</small></td><td>${date(item.createdAt)}</td></tr>`;
    if (section === 'trade-fills') return `<tr><td><strong>${esc(item.market || '—')}</strong><small>${esc(item.id)}</small></td><td>${fmt(item.price)} USDT</td><td>${fmt(item.quantity)} ${esc(String(item.market || '').split('/')[0] || '')}</td><td>${fmt(item.quoteAmount)} USDT</td><td><small>Buyer: ${esc(item.buyerUid || '—')}</small><small>Seller: ${esc(item.sellerUid || '—')}</small></td><td>${esc(item.status || '—')}</td><td>${date(item.createdAt)}</td></tr>`;
    if (section === 'ledger') return `<tr><td><small>${esc(item.uid || (item.buyerUid || item.sellerUid ? 'Buyer: '+(item.buyerUid || '—')+' · Seller: '+(item.sellerUid || '—') : '—'))}</small></td><td>${esc(item.type || 'Trade entry')}</td><td>${fmt(item.amount ?? item.quoteAmount)} ${esc(item.asset || (item.market ? 'USDT' : ''))}</td><td>${esc(item.orderId || item.fillId || item.tradeId || item.id)}</td><td>${date(item.createdAt)}</td></tr>`;
    return `<tr><td>${esc(item.action)}</td><td><small>${esc(item.actorUid)}</small></td><td>${esc(item.targetId)}</td><td>${date(item.createdAt)}</td></tr>`;
  };
  const heads = {
    users: ['User','Email','Account status','Actions'],
    'login-history': ['Customer','Email','Last sign-in','Status','Email verification'],
    activity: ['Time','Event','Customer UID','Details'],
    notifications: ['Time','Title','Customer UID','Message','Read status'],
    deposits: ['Customer','Amount','Payment details','Submitted','Status','Admin action'],
    withdrawals: ['Customer','Amount','Destination details','Submitted','Status','Admin action'],
    transfers: ['Date','Sender','Recipient','Amount','Status','Reference'],
    kyc: ['Customer / document','Status','Private documents','Submitted','Review'],
    support: ['Subject','User','Status','Actions'],
    wallets: ['User UID','Asset','Balance','Reserved','Updated'],
    trades: ['User UID','Asset / side','Amount','Status','Result'],
    orders: ['Market / reference','Side','Limit price','Original quantity','Remaining','Status','Reserved asset','Customer UID','Created'],
    'trade-fills': ['Market / fill','Execution price','Quantity','Quote value','Customers','Status','Settled at'],
    ledger: ['User UID','Entry type','Amount','Reference','Created'],
    audit: ['Action','Administrator','Target','Created']
  }[section] || [];
  return `<div class="admin-table-wrap"><table class="admin-data-table"><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${items.map(row).join('')}</tbody></table></div>`;
}


function supportMessagesMarkup(thread, messages = []) {
  return messages.map(item => `<article class="admin-support-message"><div><strong>${item.senderRole === 'admin' ? 'BIBYT Support' : esc(thread.customerName || 'Customer')}</strong><small>${date(item.createdAt)}${item.edited ? ' · edited' : ''}</small></div><p>${esc(item.message)}${item.attachment?`<br><button type="button" class="admin-action-button" data-admin-preview="${esc(item.id)}" data-support-type="${esc(item.attachment.contentType||'application/octet-stream')}" data-support-filename="${esc(item.attachment.filename||'Attachment')}" data-support-size="${esc(item.attachment.size||0)}">📎 ${esc(item.attachment.filename)} · View document or photo</button><div class="admin-support-file-preview" hidden></div>`:""}</p>${item.senderRole === 'admin' ? `<button class="admin-action-button" data-admin-action="support-edit" data-id="${esc(item.id)}">Edit message</button>` : ''}</article>`).join('') || '<p class="wallet-helper">No messages yet.</p>';
}
let adminSupportPresenceTimer = null, adminSupportPollTimer = null, adminSupportTypingTimer = null, activeAdminSupportThread = null;
async function setAdminSupportPresence(id, getToken, typing = false, online = true) {
  if (!id) return;
  try {
    const token = await getToken();
    await fetch(API + `/admin/support-threads/${encodeURIComponent(id)}/presence`, {
      method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({typing:!!typing,online:!!online}), cache:'no-store'
    });
  } catch (error) { console.warn('BIBYT admin support presence update failed:',error); }
}
function stopAdminSupportLive(getToken) {
  clearInterval(adminSupportPresenceTimer); clearInterval(adminSupportPollTimer); clearTimeout(adminSupportTypingTimer);
  if (activeAdminSupportThread && getToken) void setAdminSupportPresence(activeAdminSupportThread, getToken, false, false);
  adminSupportPresenceTimer=null; adminSupportPollTimer=null; adminSupportTypingTimer=null; activeAdminSupportThread=null;
}
function startAdminSupportLive(id, getToken, panel) {
  clearInterval(adminSupportPresenceTimer); clearInterval(adminSupportPollTimer);
  activeAdminSupportThread=id;
  void setAdminSupportPresence(id,getToken,false,true);
  adminSupportPresenceTimer=setInterval(()=>setAdminSupportPresence(id,getToken,false,true),15000);
  adminSupportPollTimer=setInterval(async()=>{
    if(activeAdminSupportThread!==id || document.visibilityState!=='visible')return;
    try{
      const token=await getToken();
      const response=await fetch(API+`/admin/support-threads/${encodeURIComponent(id)}/messages`,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
      const data=await response.json();if(!response.ok||data.success!==true)return;
      const messages=panel.querySelector('.admin-support-messages');
      if(messages){
        messages.querySelectorAll('.admin-support-file-preview[data-object-url]').forEach(host=>{URL.revokeObjectURL(host.dataset.objectUrl);host.dataset.objectUrl='';});
        messages.innerHTML=supportMessagesMarkup(data.thread,data.messages||[]);
      }
      const presence=panel.querySelector('#bibyt-admin-support-presence');
      if(presence){
        const online=!!data.thread?.userLastSeen&&Date.now()-Date.parse(data.thread.userLastSeen)<45000;
        presence.innerHTML='<span class="bibyt-presence-dot '+(online?'online':'')+'"></span> Customer · '+(online?'Online':'Offline');
        presence.style.color=online?'#27b86a':'#8795a5';
      }
      const typing=panel.querySelector('#bibyt-admin-typing');
      if(typing)typing.innerHTML=(data.thread?.userTyping&&Date.now()-Date.parse(data.thread.userLastSeen)<8000)?'<span class="bibyt-typing-dots"><i></i><i></i><i></i></span> Customer is typing…':'';
    }catch(error){console.warn('BIBYT admin support live refresh failed:',error);}
  },1000);
}
const bibytSupportPresenceStyle=document.createElement('style');bibytSupportPresenceStyle.textContent='.bibyt-presence-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#718096;margin-right:4px}.bibyt-presence-dot.online{background:#35c979;box-shadow:0 0 8px #35c97999}.bibyt-typing-dots{display:inline-flex;gap:3px;margin-right:5px;vertical-align:middle}.bibyt-typing-dots i{width:5px;height:5px;border-radius:50%;background:#39c9df;animation:bibytTypingPulse 1s infinite ease-in-out}.bibyt-typing-dots i:nth-child(2){animation-delay:.15s}.bibyt-typing-dots i:nth-child(3){animation-delay:.3s}@keyframes bibytTypingPulse{0%,60%,100%{opacity:.35;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}';document.head.append(bibytSupportPresenceStyle);
function supportConversationMarkup(thread, messages = []) {
  const online=!!thread?.userLastSeen&&Date.now()-Date.parse(thread.userLastSeen)<45000;
  const status='Customer · '+(online?'Online':'Offline');
  const typing=thread?.userTyping&&Date.now()-Date.parse(thread.userLastSeen)<8000?'<span class="bibyt-typing-dots"><i></i><i></i><i></i></span> Customer is typing…':'';
  return `<section class="admin-support-conversation" data-support-thread="${esc(thread.id)}"><div class="admin-support-conversation-head"><div><span class="eyebrow">CUSTOMER CONVERSATION</span><h3>Dear ${esc(thread.customerName || 'Customer')}</h3><small>${esc(thread.email || thread.uid)} · ${esc(thread.subject || 'Support request')} · ${esc(thread.status)}</small><p id="bibyt-admin-support-presence" style="font-size:12px;color:${online?'#27b86a':'#8795a5'}"><span class="bibyt-presence-dot ${online?'online':''}"></span>${status}</p></div><button class="admin-action-button" data-admin-action="support-back">Back to requests</button></div><div class="admin-support-messages">${supportMessagesMarkup(thread,messages)}</div><form class="admin-support-reply" data-support-reply="${esc(thread.id)}"><label>Reply to customer<textarea name="message" maxlength="4000" required placeholder="Write a clear response…"></textarea></label><div class="admin-support-compose-tools"><button type="button" class="admin-action-button" data-admin-emoji-toggle>😊 Emoji</button><button type="button" class="admin-action-button admin-support-attachment" data-admin-support-attach aria-label="Attach a file">📎 Attach file</button><input type="file" data-admin-support-file accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,text/plain" hidden><div class="admin-support-emoji-picker" data-admin-emoji-picker hidden><button type="button" data-admin-emoji="😀">😀</button><button type="button" data-admin-emoji="😊">😊</button><button type="button" data-admin-emoji="😍">😍</button><button type="button" data-admin-emoji="🙏">🙏</button><button type="button" data-admin-emoji="👍">👍</button><button type="button" data-admin-emoji="❤️">❤️</button><button type="button" data-admin-emoji="🎉">🎉</button><button type="button" data-admin-emoji="🚀">🚀</button><button type="button" data-admin-emoji="✅">✅</button></div></div><button class="admin-action-button" type="submit">Send reply</button><small id="bibyt-admin-typing" style="display:block;margin-top:8px;color:#39c9df;min-height:18px">${typing}</small></form></section>`;
}
function notificationComposerMarkup(items = [], users = []) {
  return `<section class="admin-notification-composer"><h3>Send a BIBYT notification</h3><form data-admin-notification><label>Audience<select name="audience"><option value="user">One customer</option><option value="all">All active customers</option></select></label><label>Choose customer<select name="uid"><option value="">Select a customer</option>${users.map(user=>`<option value="${esc(user.uid)}">${esc(user.displayName||user.email||user.uid)} · ${esc(user.email||user.uid)}</option>`).join('')}</select></label><label>Title<input name="title" maxlength="120" required placeholder="Notification title"></label><label>Message<textarea name="message" maxlength="4000" required placeholder="Write the notification for the customer inbox"></textarea></label><button class="admin-action-button" type="submit">Send notification</button><small>Broadcast sends one inbox notification to each active account. This does not send email.</small></form></section><h3>Recent notifications</h3>${rowsMarkup('notifications',items)}`;
}
function supportDirectComposerMarkup(users = []) {
  return `<section class="admin-notification-composer"><h3>Send a private message to a user</h3><form data-support-direct><label>Choose registered user<select name="uid" required><option value="">Choose a customer</option>${users.map(user=>`<option value="${esc(user.uid)}">${esc(user.displayName||user.email||user.uid)} · ${esc(user.email||user.uid)}</option>`).join('')}</select></label><label>Subject<input name="subject" maxlength="120" required placeholder="Message subject"></label><label>Private message<textarea name="message" maxlength="4000" required placeholder="Write a message for the customer's BIBYT inbox"></textarea></label><button class="admin-action-button" type="submit">Send private message</button><small>The message is saved in the customer's BIBYT Support conversation and inbox.</small></form></section><h3>Customer conversations</h3>`;
}
function emailComposerMarkup(items = [], users = [], emailConfigured = false, sender = '') {
  const senderLine=emailConfigured?`Official BIBYT sender: bibytofficialsupport@gmail.com · connected`:`Official BIBYT sender: bibytofficialsupport@gmail.com · not connected. Connect this Gmail mailbox to enable email delivery.`;
  return `<section class="admin-notification-composer"><h3>Send from BIBYT Support</h3><p class="wallet-helper">${senderLine}</p>${emailConfigured?'':'<button class="admin-action-button" type="button" data-gmail-connect>Connect official Gmail</button>'}<form data-admin-communication><label>Recipient<select name="audience"><option value="user">One registered user</option><option value="all">All active registered users</option></select></label><label>Choose user<select name="uid"><option value="">Select a customer</option>${users.map(user=>`<option value="${esc(user.uid)}">${esc(user.displayName||user.email||user.uid)} · ${esc(user.email||user.uid)}</option>`).join('')}</select></label><label>Subject<input name="title" maxlength="120" required placeholder="Email subject"></label><label>Message<textarea name="message" maxlength="4000" required placeholder="Write your message"></textarea></label><label><input type="checkbox" name="includeInbox" checked> Also deliver to the BIBYT inbox</label><label><input type="checkbox" name="sendEmail" ${emailConfigured?'checked':'disabled'}> Send email to Gmail / registered email address</label><button class="admin-action-button" type="submit">Send once</button><small>Each selected customer receives one email and/or one private BIBYT inbox notification. Email delivery is enabled only after the sender is verified and configured.</small></form></section><h3>Recent BIBYT notifications</h3>${rowsMarkup('notifications',items)}`;
}
function userDetailMarkup(data) {
  const u=data.user||{};
  const holdings=data.wallets||[];
  const wallet=holdings.map(w=>`<tr><td>${esc(w.asset||w.coin||'—')}</td><td>${fmt(w.balance ?? w.available ?? w.total)}</td><td>${fmt(w.reserved ?? 0)}</td><td>${date(w.updatedAt)}</td></tr>`).join('');
  const usdtBalance=holdings.filter(w=>String(w.asset||w.coin||'').toUpperCase()==='USDT').reduce((sum,w)=>sum+Number(w.balance ?? w.available ?? w.total ?? 0),0);
  const section=(title,items,headers,row,empty='No records found.')=>{
    const rows=(items||[]).slice(0,100).map(row).join('');
    return `<section class="admin-user-history"><h4>${title} · ${(items||[]).length}</h4><div class="admin-table-wrap"><table class="admin-data-table"><thead><tr>${headers.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows||'<tr><td colspan="'+headers.length+'">'+empty+'</td></tr>'}</tbody></table></div></section>`;
  };
  const requests=data.walletRequests||[], walletLedger=data.walletLedger||[], conversions=data.walletConversions||[], transfers=data.walletTransfers||[];
  const trades=data.trades||[], tradeLedger=data.tradeLedger||[], notifications=data.notifications||[], activity=data.userActivity||[];
  return `<section class="admin-user-detail"><button class="admin-action-button" data-admin-action="users-back">Back to users</button><h3>${esc(u.displayName||u.email||'Customer')}</h3><p>${esc(u.email||'')} · ${esc(u.uid||u.id)}</p><p>Status: <strong>${esc(u.accountStatus||'active')}</strong> · Email: ${u.emailVerified?'Verified':'Unverified'} · Last sign-in: ${date(u.lastLoginAt)}</p><p>Phone: ${esc(u.phone||u.phoneNumber||'—')} · Registered: ${date(u.createdAt)}</p><h4>Recorded wallet holdings</h4><p>Recorded USDT balance: <strong>${fmt(usdtBalance)} USDT</strong> · ${holdings.length} wallet record(s). Other assets remain shown in their own units.</p><div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Asset</th><th>Balance</th><th>Reserved</th><th>Updated</th></tr></thead><tbody>${wallet||'<tr><td colspan="4">No wallet records are stored for this account.</td></tr>'}</tbody></table></div>
  ${section('Deposit and withdrawal requests',requests,['Type','Amount','Network / destination','Status','Submitted'],x=>`<tr><td>${esc(x.type||'—')}</td><td>${fmt(x.amount)} ${esc(x.asset||'')}</td><td>${esc(x.network||x.destinationAddress||'—')}<small>${esc(x.txid||'')}</small></td><td>${esc(x.status||'—')}</td><td>${date(x.createdAt)}</td></tr>`)}
  ${section('Wallet ledger',walletLedger,['Entry','Amount','Balance after','Reference','Date'],x=>`<tr><td>${esc(x.type||'—')} · ${esc(x.asset||'')}</td><td>${fmt(x.signedAmount??x.amount)} ${esc(x.asset||'')}</td><td>${fmt(x.balanceAfter)}</td><td>${esc(x.reason||x.txid||x.requestId||x.conversionId||x.transferId||'—')}</td><td>${date(x.createdAt)}</td></tr>`)}
  ${section('Conversions',conversions,['From','To','Rate','Status','Date'],x=>`<tr><td>${fmt(x.fromAmount)} ${esc(x.fromAsset||'')}</td><td>${fmt(x.toAmount)} ${esc(x.toAsset||'')}</td><td>${fmt(x.rate)}</td><td>${esc(x.status||'—')}${x.settlementType==='internal_ledger'?' · internal wallet ledger':''}</td><td>${date(x.createdAt)}</td></tr>`)}
  ${section('Internal transfers',transfers,['Direction','Counterparty','Amount','Status','Date'],x=>{const sent=x.senderUid===u.uid;return `<tr><td>${sent?'Sent':'Received'}</td><td>${esc(sent?(x.recipientEmail||x.recipientUid):(x.senderEmail||x.senderUid))}</td><td>${fmt(x.amount)} ${esc(x.asset||'')}</td><td>${esc(x.status||'—')}</td><td>${date(x.createdAt)}</td></tr>`;})}
  ${section('Trade activity',trades,['Market','Side','Amount','Status','Date'],x=>`<tr><td>${esc(x.asset||'—')}</td><td>${esc(x.side||'—')}</td><td>${fmt(x.amount)} USDT</td><td>${esc(x.status||'—')}</td><td>${date(x.createdAt)}</td></tr>`)}
  ${section('Trade ledger',tradeLedger,['Entry','Asset','Amount','Status','Date'],x=>`<tr><td>${esc(x.type||x.tradeId||'Trade')}</td><td>${esc(x.asset||'—')}</td><td>${fmt(x.amount??x.signedAmount)}</td><td>${esc(x.status||'—')}</td><td>${date(x.createdAt)}</td></tr>`)}
  ${section('KYC submissions',data.kycRequests||[],['Status','Submitted','Reviewed'],x=>`<tr><td>${esc(x.status||'—')}</td><td>${date(x.createdAt)}</td><td>${date(x.reviewedAt)}</td></tr>`)}
  ${section('Support conversations',data.supportThreads||[],['Subject','Status','Last message','Updated'],x=>`<tr><td>${esc(x.subject||'Support request')}</td><td>${esc(x.status||'—')}</td><td>${esc(x.lastMessage||'—')}</td><td>${date(x.updatedAt||x.createdAt)}</td></tr>`)}
  ${section('Notifications',notifications,['Title','Message','Read','Date'],x=>`<tr><td>${esc(x.title||'Notification')}</td><td>${esc(x.body||x.message||'')}</td><td>${x.read?'Read':'Unread'}</td><td>${date(x.createdAt)}</td></tr>`)}
  ${section('Account activity',activity,['Event','Details','Date'],x=>`<tr><td>${esc(x.type||'Activity')}</td><td>${esc(x.description||'')}</td><td>${date(x.createdAt)}</td></tr>`)}
  </section>`;
}
function depositAddressesMarkup(items = []) {
  const rows = items.map(item => `<tr><td>${esc(item.asset)}</td><td>${esc(item.network)}</td><td><code>${esc(item.address)}</code></td><td>${item.enabled ? '<span class="admin-status-ready">Active</span>' : '<span class="admin-status-off">Disabled</span>'}</td><td>${date(item.updatedAt)}</td><td><button class="admin-action-button" type="button" data-admin-action="deposit-address-edit" data-asset="${esc(item.asset)}" data-network="${esc(item.network)}" data-address="${esc(item.address)}" data-enabled="${item.enabled === true ? 'true' : 'false'}">Edit</button></td></tr>`).join('');
  return `<section class="admin-notification-composer"><h3>Add or edit a shared deposit address</h3><form data-deposit-address><label>Asset symbol<input name="asset" required maxlength="15" pattern="[A-Za-z0-9]{2,15}" placeholder="e.g. BTC, USDT, SOL"></label><label>Network name<input name="network" required maxlength="40" placeholder="e.g. Bitcoin, Solana, Ethereum (ERC20)"></label><label>Public wallet address<input name="address" required maxlength="200" autocomplete="off" placeholder="Paste the public deposit address"></label><label><input type="checkbox" name="enabled" checked> Enable this address for customer deposits</label><button class="admin-action-button" type="submit">Save shared address</button><button class="admin-action-button" type="reset">Clear form</button><small>Admins can change or disable an address here whenever needed. New customer requests use the currently enabled address. Existing deposit requests retain the original receiving address recorded at submission.</small></form></section><h3>Configured deposit addresses</h3><div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Asset</th><th>Network</th><th>Address</th><th>Status</th><th>Updated</th><th>Actions</th></tr></thead><tbody>${rows || '<tr><td colspan="6">Add a shared deposit address to display it here.</td></tr>'}</tbody></table></div>`;
}
function binanceTestnetMarkup(data = {}) {
  const balances = Array.isArray(data.balances) ? data.balances : [];
  const rows = balances.map(item => `<tr><td><strong>${esc(item.asset || '')}</strong></td><td>${fmt(item.free)}</td><td>${fmt(item.locked)}</td></tr>`).join('');
  return `<section class="admin-notification-composer">
    <h3>Binance Spot Testnet account</h3>
    <p><strong>Connection:</strong> ${data.canRead ? 'Connected' : 'Connection pending'} · <strong>Testnet trading permission:</strong> ${data.canTrade ? 'Enabled' : 'Permission setup pending'}</p>
    <p class="wallet-helper">Binance Spot Testnet balances are isolated from customer wallet balances.</p>
    <h3>Testnet balances</h3>
    <div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Asset</th><th>Free</th><th>Locked</th></tr></thead><tbody>${rows || '<tr><td colspan="3">Testnet balances will appear here when available.</td></tr>'}</tbody></table></div>
  </section>
  <section class="admin-notification-composer">
    <h3>Validate a Spot Testnet order</h3>
    <p class="wallet-helper">This checks a signed request against Binance's Spot Testnet order-test endpoint. It never submits an order to the matching engine and never changes customer funds.</p>
    <form data-binance-order-check>
      <label>Approved market pair<input name="pair" required maxlength="24" pattern="[A-Za-z0-9]{2,15}/USDT" placeholder="BTC/USDT"></label>
      <label>Side<select name="side"><option value="BUY">Buy</option><option value="SELL">Sell</option></select></label>
      <label>Order type<select name="type"><option value="LIMIT">Limit</option><option value="MARKET">Market</option></select></label>
      <label>Quantity<input name="quantity" required inputmode="decimal" pattern="[0-9]+(\\.[0-9]+)?" placeholder="0.001"></label>
      <label>Limit price (required for Limit)<input name="price" inputmode="decimal" pattern="[0-9]+(\\.[0-9]+)?" placeholder="Optional for Market"></label>
      <button class="admin-action-button" type="submit">Validate Testnet order</button>
      <small>Only pairs enabled in BIBYT Trade Controls are accepted. No live customer trade can be placed here.</small>
    </form>
    <pre data-binance-testnet-result class="wallet-helper" aria-live="polite">No Testnet order check has been run.</pre>
  </section>`;
}
function tradeMonitoringMarkup(data = {}) {
  const summary = data.summary || {};
  const metrics = [['Currently trading', summary.activeTrades], ['Users monitored', summary.users], ['Completed Quick Trades', summary.completedQuickTrades], ['Customer orders', summary.customerOrders], ['Trade fills', summary.tradeFills], ['Conversions', summary.conversions], ['Current coin holdings', summary.currentCoinHoldings]];
  const metricHtml = metrics.map(([label,value]) => '<article class="admin-metric"><span>' + label + '</span><strong>' + fmt(value ?? 0) + '</strong><small>Live BIBYT records</small></article>').join('');
  const customers = (data.customers || []).map(item => '<tr><td><strong>' + esc(item.displayName || 'Customer') + '</strong><small>' + esc(item.email || '—') + '</small></td><td><small>' + esc(item.uid || '—') + '</small></td><td>' + esc(item.tradeStatus || 'NOT TRADING') + '</td><td>' + fmt(item.activeTrades) + '</td><td>' + fmt(item.completedQuickTrades) + '</td></tr>').join('');
  const trades = (data.items || []).map(item => '<tr><td><strong>' + esc(item.displayName || item.email || 'Customer') + '</strong><small>' + esc(item.email || item.uid || '') + '</small></td><td>' + esc(item.asset || item.market || '—') + '</td><td>' + esc(String(item.side || '—').toUpperCase()) + '</td><td>' + fmt(item.amount ?? item.investmentAmount) + ' USDT</td><td>' + esc(item.status || '—') + '</td><td>' + esc(item.result || (item.pnlUSDT > 0 ? 'WIN' : item.pnlUSDT < 0 ? 'LOSS' : '—')) + (item.signedAmount !== undefined ? '<small>' + (Number(item.signedAmount) > 0 ? '+' : '') + fmt(item.signedAmount) + ' USDT</small>' : '') + '</td><td>' + date(item.startedAt || item.createdAt) + '</td><td>' + date(item.expiresAt || item.completedAt) + '</td></tr>').join('');
  const holdings = (data.holdings || []).map(item => '<tr><td><strong>' + esc(item.displayName || item.email || 'Customer') + '</strong><small>' + esc(item.email || '') + '</small></td><td>' + esc(item.asset || '—') + '</td><td>' + fmt(item.balance) + '</td><td>' + fmt(item.reserved) + '</td><td>' + date(item.updatedAt) + '</td></tr>').join('');
  const orderRows = (data.customerOrders || []).map(item => '<tr><td>' + esc(item.market || '—') + '</td><td>' + esc(String(item.side || '—').toUpperCase()) + '</td><td>' + fmt(item.limitPrice) + ' USDT</td><td>' + fmt(item.originalQuantity) + ' ' + esc(item.baseAsset || '') + '</td><td>' + fmt(item.remainingQuantity) + '</td><td>' + esc(item.status || '—') + '</td><td><small>' + esc(item.displayName || item.email || item.uid || '') + '</small><small>' + esc(item.email || '') + '</small></td><td>' + date(item.createdAt) + '</td></tr>').join('');
  const conversionRows = (data.conversions || []).map(item => '<tr><td>' + esc(item.displayName || item.email || item.uid || 'Customer') + '</td><td>' + fmt(item.fromAmount) + ' ' + esc(item.fromAsset || '') + '</td><td>' + fmt(item.toAmount) + ' ' + esc(item.toAsset || '') + '</td><td>' + fmt(item.rate) + '</td><td>' + esc(item.status || '—') + '</td><td>' + date(item.createdAt) + '</td></tr>').join('');
  return '<div class="admin-metric-grid">' + metricHtml + '</div>' +
    '<h3>Every registered user</h3><div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Customer</th><th>UID</th><th>Trade status</th><th>Active trades</th><th>Completed Quick Trades</th></tr></thead><tbody>' + (customers || '<tr><td colspan="5">No registered users found.</td></tr>') + '</tbody></table></div>' +
    '<h3>Trade activity</h3><div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Customer</th><th>Asset</th><th>Side</th><th>Amount</th><th>Status</th><th>Result / P&L</th><th>Started / recorded</th><th>Expiry / completed</th></tr></thead><tbody>' + (trades || '<tr><td colspan="8">No trade records found.</td></tr>') + '</tbody></table></div>' +
    '<h3>Customer order history</h3><div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Market</th><th>Side</th><th>Limit price</th><th>Original quantity</th><th>Remaining</th><th>Status</th><th>Customer</th><th>Submitted</th></tr></thead><tbody>' + (orderRows || '<tr><td colspan="8">No customer orders found.</td></tr>') + '</tbody></table></div>' +
    '<h3>Conversion history</h3><div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Customer</th><th>From</th><th>To</th><th>Rate</th><th>Status</th><th>Time</th></tr></thead><tbody>' + (conversionRows || '<tr><td colspan="6">No conversions found.</td></tr>') + '</tbody></table></div>' +
    '<h3>Current coin holdings</h3><div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Customer</th><th>Asset</th><th>Quantity</th><th>Reserved</th><th>Wallet updated</th></tr></thead><tbody>' + (holdings || '<tr><td colspan="5">No non-USDT holdings found.</td></tr>') + '</tbody></table></div>';
}
function walletManagementMarkup(items = [], users = [], ledger = []) {
  const options = users.map(user => '<option value="' + esc(user.uid) + '">' + esc(user.displayName || user.email || user.uid) + ' · ' + esc(user.email || user.uid) + '</option>').join('');
  const walletCount = new Map();
  for (const item of items) walletCount.set(item.uid, (walletCount.get(item.uid) || 0) + 1);
  const customerRows = users.map(user => '<tr><td><strong>' + esc(user.displayName || user.email || 'Customer') + '</strong><small>' + esc(user.uid) + '</small></td><td>' + esc(user.email || '—') + '</td><td>' + (walletCount.get(user.uid) || 0) + '</td><td><button class="admin-action-button" data-admin-action="user-detail" data-uid="' + esc(user.uid) + '">View account</button></td></tr>').join('');
  const rows = items.map(item => '<tr><td><small>' + esc(item.uid) + '</small></td><td>' + esc(item.displayName || '—') + '</td><td>' + esc(item.email || '—') + '</td><td><strong>' + esc(item.asset || item.coin || '—') + '</strong></td><td>' + fmt(item.balance ?? 0) + '</td><td>' + fmt(item.reserved ?? 0) + '</td><td>' + fmt(Number(item.balance || 0) - Number(item.reserved || 0)) + '</td><td>' + date(item.updatedAt) + '</td></tr>').join('');
  const history = ledger.slice(0,100).map(item => '<tr><td>' + date(item.createdAt) + '</td><td><small>' + esc(item.uid) + '</small></td><td>' + esc(item.type) + '</td><td>' + fmt(item.signedAmount ?? item.amount) + ' ' + esc(item.asset) + '</td><td>' + esc(item.reason || item.txid || item.requestId || item.conversionId || item.transferId || '—') + '</td><td>' + esc(item.createdBy || '—') + '</td></tr>').join('');
  return '<section class="admin-notification-composer"><h3>Adjust customer balance</h3><form data-wallet-adjustment>' +
    '<label>Customer<select name="uid" required><option value="">Choose customer</option>' + options + '</select></label>' +
    '<label>Asset<input name="asset" maxlength="15" pattern="[A-Za-z0-9]{2,15}" required placeholder="USDT"></label>' +
    '<label>Action<select name="operation" required><option value="credit">Credit</option><option value="debit">Debit</option></select></label>' +
    '<label>Amount<input name="amount" type="number" min="0.00000001" step="0.00000001" required placeholder="0.00"></label>' +
    '<label>Reason<input name="reason" maxlength="240" required placeholder="Reason for this adjustment"></label>' +
    '<button class="admin-action-button" type="submit">Review adjustment</button><small>Secure balance update, wallet ledger and administrator audit record. Available funds can be adjusted while reserved funds remain protected.</small></form></section>' +
    '<h3>Customer accounts</h3>' + (customerRows ? '<div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Customer</th><th>Email</th><th>Wallet records</th><th>Account</th></tr></thead><tbody>' + customerRows + '</tbody></table></div>' : '<p class="wallet-helper">Customer accounts will appear here when available.</p>') +
    '<h3>Customer balances</h3>' + (rows ? '<div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>UID</th><th>Customer</th><th>Email</th><th>Asset</th><th>Balance</th><th>Reserved</th><th>Available</th><th>Updated</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p class="wallet-helper">Select a customer above to view their wallet records. Confirm each adjustment result before submitting another.</p>') +
    '<h3>Wallet ledger · latest 100</h3>' + (history ? '<div class="admin-table-wrap"><table class="admin-data-table"><thead><tr><th>Time</th><th>Customer UID</th><th>Entry</th><th>Amount</th><th>Reason / transaction</th><th>Actor</th></tr></thead><tbody>' + history + '</tbody></table></div>' : '<p class="wallet-helper">Wallet ledger activity will appear here when available.</p>');
}

function serverWalletCreditMarkup(users = []) {
  const options = users.map(user => '<option value="' + esc(user.uid) + '">' +
    esc(user.displayName || user.email || user.uid) + ' — ' + esc(user.email || user.uid) +
    ' · ' + esc(user.uid) + '</option>').join('');
  const assets = ['USDT','BTC','ETH','BNB','SOL','XRP','USDC','DOGE','TRX','TON','ADA','AVAX','SHIB','LINK','BCH','SUI','XLM','DOT','LTC','NEAR','UNI','ETC','ICP','APT','FIL','HBAR','ARB','OP','RENDER','ATOM','VET','INJ','MKR','DAI','FDUSD','PAXG','XAUT','XAU'];
  return '<section class="admin-notification-composer"><h3>＋ Credit server wallet</h3>' +
    '<p class="wallet-helper">Select one customer and one asset. The server updates the internal BIBYT wallet and records the credit in the wallet ledger and administrator audit log.</p>' +
    '<form data-wallet-credit>' +
    '<label>User account<select name="uid" required><option value="">Select customer</option>' + options + '</select></label>' +
    '<label>Coin / asset<select name="asset" required><option value="">Select asset</option>' + assets.map(asset => '<option value="' + asset + '">' + asset + '</option>').join('') + '</select></label>' +
    '<label>Amount<input name="amount" type="number" min="0.00000001" step="0.00000001" required placeholder="0.00"></label>' +
    '<label>Admin note (optional)<input name="reason" maxlength="240" placeholder="Optional reason for this credit"></label>' +
    '<button class="admin-action-button" type="submit">＋ Add to user wallet</button>' +
    '<small>This is an internal wallet credit. It does not create a blockchain transaction or verify an external deposit.</small></form></section>';
}

function placeholderMarkup(section) {
  return `<section class="bibyt-admin-placeholder"> <span class="eyebrow">ADMIN</span><h3>${esc(section.title)}</h3><p>${esc(section.description)}</p><div class="bibyt-admin-connection-state"><span></span> Connection setup in progress</div><p class="bibyt-admin-placeholder-note">Customer records and account actions will appear here once the connection is active.</p></section>`;
}

export function renderAdminView(user, active = 'overview') {
  const selected = sections.find(s => s.id === active) || sections[0];
  const email = esc(user?.email || 'Authorized administrator');
  const nav = sections.map(s => `<button type="button" class="admin-nav-item ${s.id === selected.id ? 'active' : ''}" data-admin-tab="${s.id}" aria-current="${s.id === selected.id ? 'page' : 'false'}">${s.label}${s.id === 'support' ? '<span class="admin-nav-unread" data-admin-support-unread hidden></span>' : ''}</button>`).join('');
  const initial = selected.id === 'overview'
    ? '<div id="adminDataPanel"><p class="wallet-helper">Loading live administrator summary…</p></div>'
    : '<div id="adminDataPanel"><p class="wallet-helper">Loading protected records…</p></div>';
  return `
    <section class="admin-console bibyt-admin-console">
      <header class="admin-header"><div><span class="eyebrow">BIBYT ADMIN CONTROL CENTER</span><h1>Dashboard</h1><p>Manage BIBYT platform operations from one protected workspace.</p></div><div class="admin-identity"><span class="admin-avatar">B</span><span><strong>Administrator</strong><small>${email}</small></span><span class="admin-access-pill">AUTHORIZED</span></div></header>
      <div class="admin-layout bibyt-admin-layout">
        <aside class="admin-sidebar bibyt-admin-sidebar"><div class="admin-sidebar-label">ADMINISTRATION</div>${nav}<div class="admin-sidebar-foot"><span class="admin-secure-dot"></span> Verified admin session</div></aside>
        <div class="admin-main"><div class="admin-section-heading"><div><span class="eyebrow">CONTROL PANEL</span><h2>${selected.title}</h2><p>${esc(selected.description || 'Live protected data from BIBYT services.')}</p></div><button type="button" class="admin-action-button" id="adminRefresh">↻ Refresh</button></div>${initial}</div>
      </div>
      <p class="admin-footer-note">Administrative actions are verified and authorized. Deposit credits require verified payment attribution. Withdrawal decisions are recorded in the BIBYT wallet ledger.</p>
    </section>`;
}

export function bindAdminEvents(root, onTab, getToken, notify = () => {}) {
  if (!root) return;
  root.addEventListener('click', event => {
    const tabButton = event.target.closest('[data-admin-tab]');
    if (tabButton && root.contains(tabButton)) onTab(tabButton.dataset.adminTab);
  });
  const panel = root.querySelector('#adminDataPanel');
  const refresh = root.querySelector('#adminRefresh');
  const section = sections.find(s => s.id === (root.querySelector('.admin-nav-item.active')?.dataset.adminTab || 'overview')) || sections[0];
  const load = async () => {
    if (!panel) return;
    if (!section.endpoint) {
      panel.innerHTML = placeholderMarkup(section);
      if (refresh) refresh.disabled = true;
      return;
    }
    refresh && (refresh.disabled = true);
    panel.innerHTML = '<p class="wallet-helper">Loading protected Firebase records…</p>';
    try {
      const token = await getToken();
      const response = await fetch(API + section.endpoint, {
        headers: { Authorization: 'Bearer ' + token }, cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Admin data request failed');
      if (section.id === 'overview') panel.innerHTML = overviewMarkup(result.counts);
      else if (section.id === 'trade-controls') panel.innerHTML = tradeControlsMarkup(result);
      else if (section.id === 'analytics') panel.innerHTML = analyticsMarkup(result);
      else if (section.id === 'assets') panel.innerHTML = assetsMarkup(result.items || []);
      else if (section.id === 'notifications') panel.innerHTML = notificationComposerMarkup(result.items || [], result.users || []);
      else if (section.id === 'email') panel.innerHTML = emailComposerMarkup(result.items || [], result.users || [], result.emailConfigured === true, result.sender || '');
      else if (section.id === 'support') panel.innerHTML = supportDirectComposerMarkup(result.users || []) + rowsMarkup('support', result.items || []);
      else if (section.id === 'addresses') panel.innerHTML = depositAddressesMarkup(result.items || []);
      else if (section.id === 'binance-testnet') panel.innerHTML = binanceTestnetMarkup(result);
      else if (section.id === 'wallets') panel.innerHTML = walletManagementMarkup(result.items || [], result.users || [], result.ledger || []);
      else if (section.id === 'deposits') panel.innerHTML = rowsMarkup('deposits', (result.items || []).filter(item => item.type === 'deposit')) + serverWalletCreditMarkup(result.users || []);
      else if (section.id === 'trades') panel.innerHTML = tradeMonitoringMarkup(result);
      else {
        let items = result.items || [];
        if (section.requestType) items = items.filter(item => item.type === section.requestType);
        panel.innerHTML = rowsMarkup(section.id, items);
      }
    } catch (error) {
      panel.innerHTML = `<p class="auth-error">${esc(error.message || 'Could not load administrator data.')}</p>`;
    } finally { refresh && (refresh.disabled = false); }
  };
  refresh?.addEventListener('click', load);
  const refreshAdminSupportUnread = async () => {
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/support-threads', { headers:{Authorization:'Bearer '+token}, cache:'no-store' });
      const result = await response.json();
      if (!response.ok || result.success !== true) return;
      const count = (result.items || []).filter(item => item.unreadByAdmin === true).length;
      const badge = root.querySelector('[data-admin-support-unread]');
      if (badge) { badge.textContent = count > 99 ? '99+' : String(count); badge.hidden = count === 0; }
    } catch (error) { console.warn('BIBYT admin unread support refresh failed:', error); }
  };
  if (window.__bibytAdminUnreadTimer) window.clearInterval(window.__bibytAdminUnreadTimer);
  void refreshAdminSupportUnread();
  window.__bibytAdminUnreadTimer = window.setInterval(() => {
    if (root.isConnected) void refreshAdminSupportUnread();
    else window.clearInterval(window.__bibytAdminUnreadTimer);
  }, 10000);
  panel?.addEventListener('click',async event=>{
    const trigger=event.target.closest('[data-admin-preview]');
    if(trigger){const host=trigger.closest('.admin-support-message')?.querySelector('.admin-support-file-preview');if(!host)return;
      if(!host.hidden){const previous=host.dataset.objectUrl;if(previous)URL.revokeObjectURL(previous);host.hidden=true;host.replaceChildren();host.dataset.objectUrl='';return;}
      host.hidden=false;host.textContent='Loading attachment…';
      try{
        if(!activeAdminSupportThread)throw new Error('Open a support conversation first.');
        const token=await getToken();
        const response=await fetch(API+'/admin/support-threads/'+encodeURIComponent(activeAdminSupportThread)+'/attachments/'+encodeURIComponent(trigger.dataset.adminPreview),{headers:{Authorization:'Bearer '+token},cache:'no-store'});
        if(!response.ok)throw new Error('Could not open this attachment. Please refresh the conversation and try again.');
        const blob=await response.blob(),url=URL.createObjectURL(blob),type=(trigger.dataset.supportType||blob.type||'').toLowerCase();
        host.replaceChildren();host.dataset.objectUrl=url;
        const details=document.createElement('div');details.style.cssText='display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0;color:#aebdca;font-size:12px';
        const filename=document.createElement('strong');filename.textContent=trigger.dataset.supportFilename||'Customer attachment';
        const size=document.createElement('span');const bytes=Number(trigger.dataset.supportSize||blob.size);size.textContent=(bytes/1024/1024).toFixed(2)+' MB';
        const mime=document.createElement('span');mime.textContent=type||'Unknown file type';
        const download=document.createElement('a');download.href=url;download.download=trigger.dataset.supportFilename||'customer-attachment';download.textContent='Download original';download.className='admin-action-button';
        details.append(filename,size,mime,download);host.append(details);
        if(type.startsWith('image/')){
          const img=document.createElement('img');img.src=url;img.alt=trigger.dataset.supportFilename||'Customer uploaded image';
          img.style.cssText='display:block;width:auto;max-width:100%;max-height:70vh;object-fit:contain;border-radius:10px;background:#111;cursor:zoom-in;margin:8px auto';
          img.addEventListener('click',()=>{const zoomed=img.dataset.zoomed==='true';img.dataset.zoomed=String(!zoomed);img.style.maxHeight=zoomed?'70vh':'none';img.style.cursor=zoomed?'zoom-in':'zoom-out';});
          host.append(img);
        }else if(type==='application/pdf'){
          const frame=document.createElement('iframe');frame.src=url;frame.title='PDF document: '+(trigger.dataset.supportFilename||'customer attachment');
          frame.style.cssText='display:block;width:100%;height:min(76vh,760px);min-height:520px;border:1px solid #344454;border-radius:10px;background:#fff';host.append(frame);
        }else if(type==='text/plain'){
          const pre=document.createElement('pre');pre.textContent=await blob.text();pre.style.cssText='white-space:pre-wrap;overflow:auto;max-height:60vh;padding:14px;border-radius:10px;background:#101923;color:#e8eef5';host.append(pre);
        }else{
          const note=document.createElement('p');note.textContent='This file type cannot be displayed here. Download the original file.';host.append(note);
        }
      }catch(error){host.textContent=error.message||'Could not open attachment.';}return;
    }
    if(event.target.closest('[data-admin-support-attach]'))panel.querySelector('[data-admin-support-file]')?.click();
  });
  panel?.addEventListener('change',async event=>{
    const picker=event.target.closest('[data-admin-support-file]');if(!picker)return;const file=picker.files?.[0];if(!file)return;
    const form=picker.closest('[data-support-reply]');const id=form?.dataset.supportReply;if(!id){notify('Open a support conversation first.');picker.value='';return;}
    if(file.size>10*1024*1024){notify('Files must be 10 MB or smaller.');picker.value='';return;}
    try{const token=await getToken();const body=new FormData();body.append('file',file);
      const response=await fetch(API+'/admin/support-threads/'+encodeURIComponent(id)+'/attachments',{method:'POST',headers:{Authorization:'Bearer '+token},body,cache:'no-store'});
      const result=await response.json();if(!response.ok||result.success!==true)throw new Error(result.error||'File upload failed');
      const refreshed=await fetch(API+'/admin/support-threads/'+encodeURIComponent(id)+'/messages',{headers:{Authorization:'Bearer '+token},cache:'no-store'});const data=await refreshed.json();
      if(!refreshed.ok||data.success!==true)throw new Error(data.error||'Could not refresh conversation');panel.innerHTML=supportConversationMarkup(data.thread,data.messages||[]);notify('File attached and sent to the customer.');
    }catch(error){notify(error.message||'File upload failed.');}finally{picker.value='';}
  });
  panel?.addEventListener("click",event=>{const toggle=event.target.closest("[data-admin-emoji-toggle]");if(toggle){const p=panel.querySelector("[data-admin-emoji-picker]");if(p)p.hidden=!p.hidden;return;}const choice=event.target.closest("[data-admin-emoji]");if(choice){const p=choice.closest("[data-admin-emoji-picker]"),area=panel.querySelector("[data-support-reply] textarea[name=message]");if(area){const start=area.selectionStart??area.value.length,end=area.selectionEnd??area.value.length;area.setRangeText(choice.dataset.adminEmoji,start,end,"end");area.focus();area.dispatchEvent(new Event("input",{bubbles:true}));}if(p)p.hidden=true;}});
  panel?.addEventListener("input", event => {
    const form = event.target.closest("[data-wallet-adjustment]");
    if (form) delete form.dataset.adjustmentId;
  });
  panel?.addEventListener('input', event => {
    const area=event.target.closest('[data-support-reply] textarea[name="message"]');
    if(!area)return;
    const id=area.closest('[data-support-reply]')?.dataset.supportReply;
    if(!id)return;
    void setAdminSupportPresence(id,getToken,true,true);
    clearTimeout(adminSupportTypingTimer);
    adminSupportTypingTimer=setTimeout(()=>setAdminSupportPresence(id,getToken,false,true),2500);
  });
  panel?.addEventListener('focusout', event => {
    if(event.target.matches('[data-support-reply] textarea[name="message"]')){
      clearTimeout(adminSupportTypingTimer);
      if(activeAdminSupportThread)void setAdminSupportPresence(activeAdminSupportThread,getToken,false,true);
    }
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-binance-order-check]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    const payload = {
      pair: String(data.get('pair') || '').trim().toUpperCase(),
      side: String(data.get('side') || '').trim().toUpperCase(),
      type: String(data.get('type') || '').trim().toUpperCase(),
      quantity: String(data.get('quantity') || '').trim(),
      price: String(data.get('price') || '').trim()
    };
    const button = form.querySelector('button[type="submit"]');
    const output = panel.querySelector('[data-binance-testnet-result]');
    if (button) button.disabled = true;
    if (output) output.textContent = 'Checking the signed request against Binance Spot Testnet…';
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/binance-testnet/order-check', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true || result.matchingEngineSubmission !== false) {
        throw new Error(result.error || 'Testnet order validation failed');
      }
      if (output) output.textContent = 'VALIDATED — Testnet only; no matching-engine submission.\\n' + JSON.stringify(result.result || {}, null, 2);
      notify('Binance Spot Testnet order validation succeeded. No trade was executed.');
    } catch (error) {
      if (output) output.textContent = 'NOT VALIDATED — ' + (error.message || 'Testnet request failed');
      notify(error.message || 'Testnet order validation failed.');
    } finally {
      if (button) button.disabled = false;
    }
  });
  panel?.addEventListener('input', event => {
    const form = event.target.closest('[data-wallet-credit]');
    if (form) delete form.dataset.adjustmentId;
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-wallet-credit]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    form.dataset.adjustmentId ||= crypto.randomUUID().replace(/-/g, '');
    const payload = {
      uid: String(data.get('uid') || '').trim(),
      asset: String(data.get('asset') || '').trim().toUpperCase(),
      operation: 'credit',
      amount: String(data.get('amount') || ''),
      reason: String(data.get('reason') || '').trim() || 'Admin server wallet credit',
      adjustmentId: form.dataset.adjustmentId
    };
    if (!window.confirm('Add ' + payload.amount + ' ' + payload.asset + ' to the selected customer BIBYT wallet? This records an internal wallet credit.')) return;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/wallet-adjustments', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Wallet credit failed');
      delete form.dataset.adjustmentId;
      notify(result.alreadyProcessed
        ? 'This wallet credit was already recorded. Balance: ' + result.balanceAfter + ' ' + payload.asset + '.'
        : 'Wallet credited successfully. New balance: ' + result.balanceAfter + ' ' + payload.asset + '.');
      await load();
    } catch (error) {
      notify(error.message || 'Wallet credit failed.');
      button.disabled = false;
    }
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-wallet-adjustment]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    form.dataset.adjustmentId ||= crypto.randomUUID().replace(/-/g, '');
    const payload = { uid:String(data.get('uid')||''), asset:String(data.get('asset')||'').trim().toUpperCase(), operation:String(data.get('operation')||''), amount:String(data.get('amount')||''), reason:String(data.get('reason')||'').trim(), adjustmentId:form.dataset.adjustmentId };
    if (!window.confirm('Confirm ' + payload.operation + ' of ' + payload.amount + ' ' + payload.asset + ' for customer ' + payload.uid + '? This changes the recorded customer wallet balance.')) return;
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/wallet-adjustments', { method:'POST', headers:{ Authorization:'Bearer '+token, 'Content-Type':'application/json' }, body:JSON.stringify(payload), cache:'no-store' });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Wallet adjustment failed');
      delete form.dataset.adjustmentId;
      notify(result.alreadyProcessed
        ? 'This adjustment was already recorded. Current recorded balance: ' + result.balanceAfter + ' ' + payload.asset + '.'
        : 'Wallet updated. New balance: ' + result.balanceAfter + ' ' + payload.asset + '.');
      await load();
    } catch (error) { notify(error.message || 'Wallet adjustment failed.'); button.disabled = false; }
  });
  panel?.addEventListener('change', event => {
    const select = event.target.closest('[data-user-trade-control] select[name="uid"]');
    if (!select) return;
    const option = select.selectedOptions[0];
    const form = select.closest('[data-user-trade-control]');
    const checkbox = form?.querySelector('input[name="tradingEnabled"]');
    const min = form?.querySelector('input[name="minOrderUsdt"]');
    const max = form?.querySelector('input[name="maxOrderUsdt"]');
    if (checkbox) checkbox.checked = option?.dataset.enabled !== 'false';
    if (min) min.value = option?.dataset.min || '';
    if (max) max.value = option?.dataset.max || '';
    const status = form?.querySelector('#selectedTradeControlStatus');
    if (status) status.textContent = 'Current settings loaded for ' + (option?.dataset.email || option?.textContent || 'selected account') + '.';
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-demo-trade-outcome]');
    if (!form) return;
    event.preventDefault();
    const mode = String(new FormData(form).get('mode') || '').toLowerCase();
    if (!['market', 'win', 'lose'].includes(mode)) { notify('Choose MARKET, WIN or LOSE.'); return; }
    if (!window.confirm('Apply this outcome mode to new test trades only? Real-money trades will remain market-settled.')) return;
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/demo-trade-controls', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
        cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not save test trade outcome.');
      notify('Test trade outcome saved: ' + mode.toUpperCase() + '. Real-money trades are unchanged.');
      await load();
    } catch (error) {
      notify(error.message || 'Could not save test trade outcome.');
      if (button) button.disabled = false;
    }
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-user-trade-control]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    const uid = String(data.get('uid') || '').trim();
    if (!uid) return;
    const payload = {
      tradingEnabled: data.get('tradingEnabled') === 'on',
      minOrderUsdt: String(data.get('minOrderUsdt') || '').trim() || null,
      maxOrderUsdt: String(data.get('maxOrderUsdt') || '').trim() || null,
    };
    if (!window.confirm('Save this BIBYT customer trading permission?')) return;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/trade-controls/users/' + encodeURIComponent(uid), {
        method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify(payload), cache:'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not save customer controls');
      notify('Customer trade controls saved.');
      await load();
    } catch (error) {
      notify(error.message || 'Could not save customer controls.');
      button.disabled = false;
    }
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-trade-controls]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    const payload = {
      enabled: data.get('enabled') === 'on',
      quickTradesEnabled: data.get('quickTradesEnabled') === 'on',
      minOrderUsdt: String(data.get('minOrderUsdt') || ''),
      maxOrderUsdt: String(data.get('maxOrderUsdt') || ''),
      allowedAssets: String(data.get('allowedAssets') || '').split(',').map(value => value.trim().toUpperCase()).filter(Boolean),
    };
    if (!window.confirm('Save BIBYT trade access, market limits and allowed markets? Trade outcomes follow recorded market prices.')) return;
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/trade-controls', {
        method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify(payload), cache:'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not save trade controls');
      notify('BIBYT order limits and markets saved. Customer orders remain open.');
      await load();
    } catch (error) {
      notify(error.message || 'Could not save trade controls.');
      if (button) button.disabled = false;
    }
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-trade-payout-schedule]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    const durationPayoutTiers = Array.from({length:6}, (_,index) => ({
      rate: String(data.get('rate_' + index) || ''),
      seconds: String(data.get('seconds_' + index) || '')
    }));
    if (!window.confirm('Save the duration and payout terms for new BIBYT trades? Existing accepted trades keep their original terms.')) return;
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/trade-controls/payout-schedule', {
        method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({durationPayoutTiers}), cache:'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not save the payout schedule');
      notify('BIBYT duration and payout schedule saved. New terms apply to future trades only.');
      await load();
    } catch (error) {
      notify(error.message || 'Could not save the payout schedule.');
      if (button) button.disabled = false;
    }
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-admin-asset]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    const payload = {
      symbol: String(data.get('symbol') || '').trim().toUpperCase(),
      name: String(data.get('name') || '').trim(),
      networks: String(data.get('networks') || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean),
      enabled: data.get('enabled') === 'on'
    };
    if (!window.confirm('Save this asset configuration? This will not create or change customer balances.')) return;
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/assets', { method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}, body:JSON.stringify(payload), cache:'no-store' });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not save asset');
      notify('Asset configuration saved.');
      await load();
    } catch(error) { notify(error.message || 'Could not save asset.'); button.disabled = false; }
  });
  panel?.addEventListener('reset', event => {
    if (!event.target.matches('[data-deposit-address]')) return;
    event.target.elements.asset.readOnly = false;
    event.target.elements.network.readOnly = false;
    const submit = event.target.querySelector('button[type="submit"]');
    if (submit) submit.textContent = 'Save shared address';
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-deposit-address]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    const payload = { asset:String(data.get('asset')||''), network:String(data.get('network')||''), address:String(data.get('address')||'').trim(), enabled:data.get('enabled') === 'on' };
    if (!window.confirm('Save this shared deposit address? Customers selecting this asset and network will see it.')) return;
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const token = await getToken();
      const response = await fetch(API + '/admin/deposit-addresses', { method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}, body:JSON.stringify(payload), cache:'no-store' });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not save deposit address');
      notify('Shared deposit address saved.');
      await load();
    } catch(error) { notify(error.message || 'Could not save deposit address.'); button.disabled = false; }
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-support-direct]');
    if (!form) return;
    event.preventDefault();
    const data=new FormData(form);
    const payload={uid:String(data.get('uid')||'').trim(),subject:String(data.get('subject')||'').trim(),message:String(data.get('message')||'').trim()};
    const button=form.querySelector('button[type="submit"]');button.disabled=true;
    try{
      const token=await getToken();
      const response=await fetch(API+'/admin/support-threads/direct',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
      const result=await response.json();
      if(!response.ok||result.success!==true)throw new Error(result.error||'Private message could not be sent');
      notify('Private message sent to the customer BIBYT inbox.');
      await load();
    }catch(error){notify(error.message||'Private message could not be sent.');button.disabled=false;}
  });
  panel?.addEventListener('submit', async event => {
    const form=event.target.closest('[data-admin-communication]');
    if(!form)return;
    event.preventDefault();
    const data=new FormData(form),audience=String(data.get('audience')||'user');
    const payload={audience,uid:String(data.get('uid')||'').trim(),title:String(data.get('title')||'').trim(),message:String(data.get('message')||'').trim(),includeInbox:data.get('includeInbox')==='on',sendEmail:data.get('sendEmail')==='on'};
    if(audience==='all'&&!window.confirm('Send this message once to every active registered customer?'))return;
    if(!payload.includeInbox&&!payload.sendEmail){notify('Choose at least one delivery method.');return;}
    const button=form.querySelector('button[type="submit"]');button.disabled=true;
    try{
      const token=await getToken();
      const response=await fetch(API+'/admin/communications',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
      const result=await response.json();
      if(!response.ok||result.success!==true)throw new Error(result.error||'Message could not be sent');
      let summary=result.inboxSent+' inbox message(s) sent';
      if(payload.sendEmail)summary+=' · '+result.emailSent+' email(s) sent';
      if(result.emailFailed)summary+=' · '+result.emailFailed+' email(s) failed';
      if(result.emailSkipped)summary+=' · '+result.emailSkipped+' email(s) skipped';
      if(payload.sendEmail&&!result.emailConfigured)summary+=' · email service not configured; inbox delivery completed';
      notify(summary+'.');
      await load();
    }catch(error){notify(error.message||'Message could not be sent.');button.disabled=false;}
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-admin-notification]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form), audience = String(data.get('audience') || 'user');
    const payload = { audience, uid:String(data.get('uid')||'').trim(), title:String(data.get('title')||'').trim(), message:String(data.get('message')||'').trim() };
    if (audience === 'all' && !window.confirm('Send this notification to every active customer?')) return;
    const button=form.querySelector('button[type="submit"]'); button.disabled=true;
    try {
      const token=await getToken();
      const response=await fetch(API+'/admin/notifications',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
      const result=await response.json();
      if(!response.ok||result.success!==true) throw new Error(result.error||'Notification could not be sent');
      notify('Notification delivered to '+result.recipientCount+' customer account(s).');
      await load();
    } catch(error){notify(error.message||'Notification could not be sent.');button.disabled=false;}
  });
  panel?.addEventListener('submit', async event => {
    const form = event.target.closest('[data-support-reply]');
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const message = String(new FormData(form).get('message') || '').trim();
    if (!message) return;
    button.disabled = true;
    try {
      const token = await getToken();
      const id = form.dataset.supportReply;
      const response = await fetch(API + `/admin/support-threads/${encodeURIComponent(id)}/messages`, {
        method:'POST', headers:{ Authorization:'Bearer '+token, 'Content-Type':'application/json' },
        body:JSON.stringify({message}), cache:'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not send support reply');
      const refreshed = await fetch(API + `/admin/support-threads/${encodeURIComponent(id)}/messages`, { headers:{Authorization:'Bearer '+token}, cache:'no-store' });
      const data = await refreshed.json();
      panel.innerHTML = supportConversationMarkup(data.thread, data.messages || []);
      if(activeAdminSupportThread)void setAdminSupportPresence(activeAdminSupportThread,getToken,false,true);
      notify('Reply sent to the customer.');
    } catch (error) { notify(error.message || 'Could not send reply.'); button.disabled = false; }
  });

  panel?.addEventListener('click', async event => {
    const gmailButton = event.target.closest('[data-gmail-connect]');
    if (gmailButton) {
      gmailButton.disabled = true;
      gmailButton.textContent = 'Connecting…';
      try {
        const token = await getToken();
        const response = await fetch(API + '/admin/gmail/connect', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.success !== true || !result.authorizationUrl) throw new Error(result.error || 'Could not start Gmail authorization.');
        window.location.href = result.authorizationUrl;
      } catch (error) {
        notify(error.message || 'Could not connect the BIBYT support mailbox.');
        gmailButton.disabled = false;
        gmailButton.textContent = 'Connect official Gmail';
      }
      return;
    }
    const button = event.target.closest('[data-admin-action]');
    if (!button) return;
    const action = button.dataset.adminAction;
    if (action === 'dependency-check') {
      const status = panel.querySelector('#admin-dependency-status');
      button.disabled = true;
      button.textContent = 'Checking connections…';
      if (status) status.textContent = 'Testing Firestore and private R2 access…';
      try {
        const token = await getToken();
        const response = await fetch(API + '/admin/health/dependencies', {
          method: 'POST', headers: { Authorization: 'Bearer ' + token }, cache: 'no-store'
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.success !== true) throw new Error(result.error || 'The dependency check could not be completed.');
        const checks = [
          ['Firestore', result.firestore, ['write', 'read', 'cleanup']],
          ['Private Cloudflare R2', result.r2, ['binding', 'write', 'read', 'delete']]
        ];
        const labels = { binding: 'Binding', write: 'Write', read: 'Read', cleanup: 'Cleanup', delete: 'Delete' };
        if (status) status.innerHTML = checks.map(([name, values, keys]) =>
          '<p><strong>' + esc(name) + '</strong>: ' + keys.map(key =>
            esc(labels[key]) + ' ' + (values?.[key] === true ? '✓' : '✕')
          ).join(' · ') + (values?.error ? '<small> ' + esc(values.error) + '</small>' : '') + '</p>'
        ).join('') + '<strong>' + (result.ready ? 'All tested connections are working.' : 'One or more connections need attention.') + '</strong>';
        notify(result.ready ? 'Firestore and private R2 checks passed.' : 'Connection check finished. Review the results on the dashboard.');
      } catch (error) {
        if (status) status.textContent = error.message || 'Connection test failed.';
        notify(error.message || 'Connection test failed.');
      } finally {
        button.disabled = false;
        button.textContent = 'Run connection test';
      }
      return;
    }
    if (action === 'deposit-address-edit') {
      const form = panel.querySelector('[data-deposit-address]');
      if (!form) return;
      form.elements.asset.value = button.dataset.asset || '';
      form.elements.network.value = button.dataset.network || '';
      form.elements.asset.readOnly = true;
      form.elements.network.readOnly = true;
      form.elements.address.value = button.dataset.address || '';
      form.elements.enabled.checked = button.dataset.enabled === 'true';
      const submit = form.querySelector('button[type="submit"]');
      if (submit) submit.textContent = 'Update deposit address';
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (action === 'kyc-open') {
      clearKycPreviewUrls();
      panel.querySelector('.admin-kyc-review')?.remove();
      button.disabled = true;
      try {
        const token = await getToken();
        const [front, back] = await Promise.all([
          getKycPreviewUrl(button.dataset.id, 'front', token),
          button.dataset.hasback === 'true' ? getKycPreviewUrl(button.dataset.id, 'back', token) : Promise.resolve('')
        ]);
        const renderDocument = (url, label) => !url ? '<p class="wallet-helper">No file was submitted for this side.</p>' : `<iframe class="admin-kyc-pdf" title="${label}" src="${esc(url)}"></iframe>`;
        panel.insertAdjacentHTML('beforeend', `<section class="admin-kyc-review"><div class="admin-kyc-review-head"><div><span class="eyebrow">PRIVATE IDENTITY DOCUMENTS</span><h3>${esc(button.dataset.name || 'Customer')}</h3><p>${esc(button.dataset.email || '')} · ${esc(button.dataset.country || '')} · ${esc(button.dataset.documentType || '')}</p><small>Submitted: ${date(button.dataset.submitted)}</small></div><button type="button" class="admin-action-button" data-admin-action="kyc-close">Close review</button></div><div class="admin-kyc-documents"><article><h4>Front document</h4>${renderDocument(front,'Front identity document')}</article><article><h4>Back document</h4>${renderDocument(back,'Back identity document')}</article></div><p class="wallet-helper">Documents are streamed from private Cloudflare R2 through the authenticated BIBYT Worker and are not public.</p></section>`);
        panel.querySelector('.admin-kyc-review')?.scrollIntoView({behavior:'smooth',block:'start'});
      } catch (error) {
        notify(error.message || 'Could not open private identity documents. Check administrator access.');
      } finally { button.disabled = false; }
      return;
    }
    if (action === 'kyc-close') { panel.querySelector('.admin-kyc-review')?.remove(); clearKycPreviewUrls(); return; }
    // These withdrawal requests are internal ledger records; no blockchain payout or transaction ID is created.
      if (action === 'user-detail') {
        const token=await getToken();
        const response=await fetch(API+'/admin/users/'+encodeURIComponent(button.dataset.uid),{headers:{Authorization:'Bearer '+token},cache:'no-store'});
        const result=await response.json();
        if(!response.ok||result.success!==true) throw new Error(result.error||'Could not load customer details');
        panel.innerHTML=userDetailMarkup(result); return;
      }
      if (action === 'users-back') { await load(); return; }
      if (action === 'support-open') {
        const token = await getToken();
        const response = await fetch(API + `/admin/support-threads/${encodeURIComponent(button.dataset.id)}/messages`, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
        const result = await response.json();
        if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not open support conversation');
        await fetch(API + `/admin/support-threads/${encodeURIComponent(button.dataset.id)}/read`, {method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',cache:'no-store'});
        panel.innerHTML = supportConversationMarkup(result.thread, result.messages || []);
        startAdminSupportLive(button.dataset.id,getToken,panel);
        return;
      }
      if (action === 'support-back') { stopAdminSupportLive(getToken); await load(); return; }
      if (action === 'support-edit') {
        const token = await getToken();
        const response = await fetch(API + '/admin/support-threads/' + encodeURIComponent(panel.querySelector('[data-support-thread]')?.dataset.supportThread) + '/messages', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
        const result = await response.json();
        const item = (result.messages || []).find(message => message.id === button.dataset.id);
        if (!item) throw new Error('Message not found');
        const revised = window.prompt('Edit the support message:', item.message);
        if (revised === null || !revised.trim()) return;
        const save = await fetch(API + '/admin/support-messages/' + encodeURIComponent(item.id) + '/edit', { method:'POST', headers:{ Authorization:'Bearer '+token, 'Content-Type':'application/json' }, body:JSON.stringify({message:revised}), cache:'no-store' });
        const saved = await save.json();
        if (!save.ok || saved.success !== true) throw new Error(saved.error || 'Could not edit message');
        notify('Support message updated.'); 
        const refreshed = await fetch(API + '/admin/support-threads/' + encodeURIComponent(item.threadId) + '/messages', { headers:{ Authorization:'Bearer '+token }, cache:'no-store' });
        const data = await refreshed.json(); panel.innerHTML = supportConversationMarkup(data.thread, data.messages || []);
        return;
      }
    if (action === 'support-status') {
      // Status updates do not need a confirmation dialog.
    }
    const confirmText = action === 'wallet-approve-withdrawal' ? 'Approve this withdrawal request? Funds stay reserved until an external payout is sent and its transaction ID is recorded.' : action === 'wallet-complete-withdrawal' ? 'Confirm that you have already sent the external payout. You must enter its network transaction ID to complete the wallet ledger entry.' : action === 'wallet-approve-deposit' ? 'Only continue after independently matching this transaction to this customer. Blockchain confirmation proves payment to the shared BIBYT address, not who sent it. You will be asked to record your evidence.' : action === 'user-status'
      ? `Confirm ${button.dataset.status} for this user?`
      : action === 'wallet-reject' ? 'Reject this wallet request? No balance will be changed.'
      : action === 'kyc-review' ? `Confirm KYC ${button.dataset.status}?`
      : `Change support status to ${button.dataset.status}?`;
    if (!window.confirm(confirmText)) return;
    button.disabled = true;
    try {
      const token = await getToken();
      let endpoint, body;
      if (action === 'user-status') { endpoint = `/admin/users/${encodeURIComponent(button.dataset.uid)}/status`; body = { status: button.dataset.status }; }
      else if (action === 'wallet-reject') { endpoint = `/admin/wallet-requests/${encodeURIComponent(button.dataset.id)}/review`; body = { status: 'rejected' }; }
      else if (action === 'wallet-approve-withdrawal') { endpoint = `/admin/wallet-requests/${encodeURIComponent(button.dataset.id)}/review`; body = { status: 'approved', adminNote: 'Approved by BIBYT administration. Funds remain reserved until payout confirmation.' }; }
      else if (action === 'wallet-complete-withdrawal') {
        const payoutTxid = window.prompt('Enter the transaction ID for the external payout you have already sent:');
        if (payoutTxid === null) { button.disabled = false; return; }
        if (!/^[A-Za-z0-9:_-]{20,180}$/.test(payoutTxid.trim())) { notify('Enter a valid network transaction ID.'); button.disabled = false; return; }
        endpoint = `/admin/wallet-requests/${encodeURIComponent(button.dataset.id)}/review`;
        body = { status: 'completed', payoutTxid: payoutTxid.trim(), adminNote: 'Administrator confirms external payout was sent; transaction reference recorded.' };
      }
      else if (action === 'wallet-approve-deposit') {
        const evidenceNote = window.prompt('Record how you independently confirmed this shared-address payment belongs to the customer (minimum 8 characters). Do not approve based on the transaction ID alone:', '');
        if (evidenceNote === null) { button.disabled = false; return; }
        if (evidenceNote.trim().length < 8) { notify('Enter an audit note of at least 8 characters.'); button.disabled = false; return; }
        endpoint = `/admin/wallet-requests/${encodeURIComponent(button.dataset.id)}/review`;
        body = { status: 'approved', sharedAddressAttributionConfirmed: true, adminNote: evidenceNote.trim() };
      }
      else if (action === 'kyc-review') { endpoint = `/admin/kyc-requests/${encodeURIComponent(button.dataset.id)}/review`; body = { status: button.dataset.status }; }
      else { endpoint = `/admin/support-threads/${encodeURIComponent(button.dataset.id)}/status`; body = { status: button.dataset.status }; }
      const response = await fetch(API + endpoint, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Admin action failed');
      notify('Administrator action saved.');
      await load();
    } catch (error) {
      notify(error.message || 'Administrator action failed.');
      button.disabled = false;
    }
  });
  load();
}
