import { renderAdminTradePanel, bindAdminTradePanel } from './trade-engine-ui.js'

const sections = [
  { id: 'overview', label: 'Overview', icon: '◫', title: 'Admin overview', description: 'A secure control center for BIBYT operations.' },
  { id: 'users', label: 'Users', icon: '♙', title: 'User accounts', description: 'Account search and user status will appear after the protected admin data service is connected.' },
  { id: 'wallets', label: 'Wallet connections', icon: '▣', title: 'Wallet infrastructure', description: 'Connect your independently managed wallet infrastructure through a protected server-side integration.' },
  { id: 'deposits', label: 'Deposits', icon: '↓', title: 'Deposit review', description: 'Verified on-chain deposits and confirmation status will appear here.' },
  { id: 'withdrawals', label: 'Withdrawals', icon: '↑', title: 'Withdrawal review', description: 'Withdrawal requests, approvals and confirmed payout references will appear here.' },
  { id: 'trades', label: 'Live trades', icon: '⌁', title: 'Trade activity', description: 'Open orders, executions and settled trade records will appear here.' },
  { id: 'markets', label: 'Market settings', icon: '⌗', title: 'Market connections', description: 'Market feeds and supported trading pairs will be monitored here.' },
  { id: 'security', label: 'Admin security', icon: '◇', title: 'Administrator security', description: 'Administrative access is controlled by Firebase custom claims and server-side authorization.' }
];

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function renderAdminView(user, active = 'overview') {
  const selected = sections.find(s => s.id === active) || sections[0];
  const email = escape(user?.email || 'Authorized administrator');
  const nav = sections.map(s => `<button type="button" class="admin-nav-item ${s.id === selected.id ? 'active' : ''}" data-admin-tab="${s.id}"><span>${s.icon}</span>${s.label}</button>`).join('');
  const overview = selected.id === 'overview' ? `
    <div class="admin-metric-grid">
      <article class="admin-metric"><span>Registered users</span><strong>—</strong><small>Secure data connection pending</small></article>
      <article class="admin-metric"><span>Wallet balance</span><strong>— USDT</strong><small>Server ledger not connected</small></article>
      <article class="admin-metric"><span>Pending deposits</span><strong>—</strong><small>Verification service pending</small></article>
      <article class="admin-metric"><span>Open trades</span><strong>—</strong><small>Execution engine not connected</small></article>
    </div>
    <div class="admin-connection-grid">
      <article class="admin-connection-card"><div class="admin-card-icon">▣</div><div><strong>Wallet signing infrastructure</strong><p>TRON TRC20 · Ethereum ERC20 · BNB Smart Chain BEP20</p><span class="admin-state pending">Not connected</span></div></article>
      <article class="admin-connection-card"><div class="admin-card-icon">⌁</div><div><strong>Trade execution service</strong><p>Order validation, execution and settlement ledger</p><span class="admin-state pending">Not connected</span></div></article>
      <article class="admin-connection-card"><div class="admin-card-icon">◈</div><div><strong>On-chain deposit monitor</strong><p>Contract verification, confirmations and duplicate protection</p><span class="admin-state pending">Not connected</span></div></article>
      <article class="admin-connection-card"><div class="admin-card-icon">◇</div><div><strong>Admin authorization</strong><p>Firebase authenticated session and administrator claim</p><span class="admin-state connected">Access verified</span></div></article>
    </div>` : `
    <div class="admin-placeholder">
      <div class="admin-placeholder-icon">${selected.icon}</div>
      <h3>${selected.title}</h3>
      <p>${selected.description}</p>
      <div class="admin-safe-note"><strong>Protected setup required</strong><span>This section is a layout placeholder. No user balances, deposits, withdrawals, trades or wallet connections are being changed or represented as live.</span></div>
    </div>` : selected.id === 'trades' ? `${renderAdminTradePanel()}` : `
    <div class="admin-placeholder"><div class="admin-placeholder-icon">${selected.icon}</div><h3>${selected.title}</h3><p>${selected.description}</p><div class="admin-safe-note"><strong>Protected setup required</strong><span>This section is a layout placeholder. No user balances or wallet operations are changed here.</span></div></div>`;
  return `
    <section class="admin-console">
      <header class="admin-header"><div><span class="eyebrow">BIBYT CONTROL CENTER</span><h1>Administration</h1><p>Manage platform operations from one protected workspace.</p></div><div class="admin-identity"><span class="admin-avatar">A</span><span><strong>Administrator</strong><small>${email}</small></span><span class="admin-access-pill">AUTHORIZED</span></div></header>
      <div class="admin-layout">
        <aside class="admin-sidebar"><div class="admin-sidebar-label">WORKSPACE</div>${nav}<div class="admin-sidebar-foot"><span class="admin-secure-dot"></span> Protected admin session</div></aside>
        <div class="admin-main"><div class="admin-section-heading"><div><span class="eyebrow">CONTROL PANEL</span><h2>${selected.title}</h2><p>${selected.description}</p></div><span class="admin-readonly-pill">SETUP STAGE</span></div>${overview}</div>
      </div>
      <p class="admin-footer-note">Sensitive operations remain disabled until their server-side services, audit logging and authorization checks are configured and tested.</p>
    </section>`;
}

export function bindAdminEvents(root, onTab) {
  root?.querySelectorAll('[data-admin-tab]').forEach(button => button.addEventListener('click', () => onTab(button.dataset.adminTab)));
  bindAdminTradePanel(root);
}
