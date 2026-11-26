const sections = [
  { id: 'overview', label: 'Overview', icon: '◫', title: 'Admin overview', endpoint: '/admin/overview' },
  { id: 'users', label: 'Users', icon: '♙', title: 'User accounts', endpoint: '/admin/users' },
  { id: 'wallets', label: 'Wallets', icon: '▣', title: 'Wallet balances', endpoint: '/admin/wallets' },
  { id: 'deposits', label: 'Deposits & withdrawals', icon: '↓', title: 'Wallet requests', endpoint: '/admin/wallet-requests' },
  { id: 'kyc', label: 'KYC approvals', icon: '◇', title: 'KYC requests', endpoint: '/admin/kyc-requests' },
  { id: 'support', label: 'Support', icon: '✉', title: 'Support threads', endpoint: '/admin/support-threads' },
  { id: 'trades', label: 'Trades', icon: '⌁', title: 'Trade preview review', endpoint: '/admin/trade-previews' },
  { id: 'ledger', label: 'Trade ledger', icon: '▤', title: 'Trade ledger', endpoint: '/admin/trade-ledger' },
  { id: 'audit', label: 'Audit log', icon: '◷', title: 'Admin audit log', endpoint: '/admin/audit-logs' }
];
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = value => Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-US',{maximumFractionDigits:8}) : '—';
const date = value => value ? esc(String(value).replace('T',' ').replace('Z',' UTC')) : '—';

function overviewMarkup(counts = {}) {
  const cards = [
    ['Registered users', counts.users],
    ['Pending deposits', counts.pendingDeposits],
    ['Pending withdrawals', counts.pendingWithdrawals],
    ['Pending KYC', counts.pendingKyc],
    ['Open support threads', counts.openSupport],
    ['Active trades', counts.activeTrades]
  ];
  return `<div class="admin-metric-grid">${cards.map(([label,value]) => `<article class="admin-metric"><span>${label}</span><strong>${value ?? '—'}</strong><small>Live Firestore records (first 100 per collection)</small></article>`).join('')}</div>
    <div class="admin-safe-note"><strong>Protected administrator workspace</strong><span>All requests are authenticated by Firebase and re-authorized by the Cloudflare server against the enabled admins/{uid} document. Sensitive wallet approvals remain locked until verification and settlement services are connected.</span></div>`;
}
function rowsMarkup(section, items = []) {
  if (!items.length) return '<p class="wallet-helper">No records found in this collection.</p>';
  const row = item => {
    if (section === 'users') return `<tr><td><strong>${esc(item.displayName || item.email || 'User')}</strong><small>${esc(item.id)}</small></td><td>${esc(item.email || 'Email not stored in profile')}</td><td>${esc(item.accountStatus || 'active')}</td><td><button class="admin-action-button" data-admin-action="user-status" data-uid="${esc(item.id)}" data-status="${item.accountStatus === 'suspended' ? 'active' : 'suspended'}">${item.accountStatus === 'suspended' ? 'Reactivate' : 'Suspend'}</button></td></tr>`;
    if (section === 'deposits') return `<tr><td>${esc(item.type)}</td><td>${fmt(item.amount)} ${esc(item.asset || 'USDT')}</td><td><small>${esc(item.uid)}</small><small>${esc(item.network || '')}</small></td><td>${esc(item.status)}</td><td>${item.status === 'pending' ? `<button class="admin-action-button danger" data-admin-action="wallet-reject" data-id="${esc(item.id)}">Reject</button><button class="admin-action-button" disabled title="Requires verified chain deposit or payout integration">Approve locked</button>` : '—'}</td></tr>`;
    if (section === 'kyc') return `<tr><td><small>${esc(item.uid)}</small></td><td>${esc(item.status)}</td><td>${date(item.createdAt)}</td><td>${item.status === 'pending' ? `<button class="admin-action-button" data-admin-action="kyc-review" data-id="${esc(item.id)}" data-status="approved">Approve</button><button class="admin-action-button danger" data-admin-action="kyc-review" data-id="${esc(item.id)}" data-status="rejected">Reject</button>` : '—'}</td></tr>`;
    if (section === 'support') return `<tr><td>${esc(item.subject || 'Support request')}</td><td><small>${esc(item.uid)}</small></td><td>${esc(item.status)}</td><td><button class="admin-action-button" data-admin-action="support-status" data-id="${esc(item.id)}" data-status="pending">Pending</button><button class="admin-action-button" data-admin-action="support-status" data-id="${esc(item.id)}" data-status="closed">Close</button></td></tr>`;
    if (section === 'wallets') return `<tr><td><small>${esc(item.uid || item.id)}</small></td><td>${fmt(item.balance)} USDT</td><td>${fmt(item.reserved)} USDT</td><td>${date(item.updatedAt)}</td></tr>`;
    if (section === 'trades') return `<tr><td><small>${esc(item.uid)}</small></td><td>${esc(item.base || item.asset)} / USDT · ${esc(item.side)}</td><td>${fmt(item.amount)} USDT</td><td>${esc(item.status)}</td><td>${item.status === 'awaiting_admin_result' ? `<button class="admin-action-button" data-admin-action="trade-result" data-id="${esc(item.id)}" data-result="WIN">Mark WIN</button><button class="admin-action-button danger" data-admin-action="trade-result" data-id="${esc(item.id)}" data-result="LOSS">Mark LOSS</button>` : esc(item.result || '—')}</td></tr>`;
    if (section === 'ledger') return `<tr><td><small>${esc(item.uid)}</small></td><td>${esc(item.type)}</td><td>${fmt(item.amount)} ${esc(item.asset || 'USDT')}</td><td>${esc(item.tradeId || item.id)}</td><td>${date(item.createdAt)}</td></tr>`;
    return `<tr><td>${esc(item.action)}</td><td><small>${esc(item.actorUid)}</small></td><td>${esc(item.targetId)}</td><td>${date(item.createdAt)}</td></tr>`;
  };
  const heads = {
    users: ['User','Email','Account status','Actions'],
    deposits: ['Type','Amount','User / network','Status','Review'],
    kyc: ['User','Status','Submitted','Review'],
    support: ['Subject','User','Status','Actions'],
    wallets: ['User UID','Balance','Reserved','Updated'],
    trades: ['User UID','Asset / side','Amount','Status','Result'],
    ledger: ['User UID','Entry type','Amount','Reference','Created'],
    audit: ['Action','Administrator','Target','Created']
  }[section] || [];
  return `<div class="admin-table-wrap"><table class="admin-data-table"><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${items.map(row).join('')}</tbody></table></div>`;
}

export function renderAdminView(user, active = 'overview') {
  const selected = sections.find(s => s.id === active) || sections[0];
  const email = esc(user?.email || 'Authorized administrator');
  const nav = sections.map(s => `<button type="button" class="admin-nav-item ${s.id === selected.id ? 'active' : ''}" data-admin-tab="${s.id}"><span>${s.icon}</span>${s.label}</button>`).join('');
  const initial = selected.id === 'overview'
    ? '<div id="adminDataPanel"><p class="wallet-helper">Loading live administrator summary…</p></div>'
    : '<div id="adminDataPanel"><p class="wallet-helper">Loading protected records…</p></div>';
  return `
    <section class="admin-console">
      <header class="admin-header"><div><span class="eyebrow">BIBYT CONTROL CENTER</span><h1>Administration</h1><p>Manage platform operations from one protected workspace.</p></div><div class="admin-identity"><span class="admin-avatar">A</span><span><strong>Administrator</strong><small>${email}</small></span><span class="admin-access-pill">AUTHORIZED</span></div></header>
      <div class="admin-layout">
        <aside class="admin-sidebar"><div class="admin-sidebar-label">WORKSPACE</div>${nav}<div class="admin-sidebar-foot"><span class="admin-secure-dot"></span> Server-verified admin session</div></aside>
        <div class="admin-main"><div class="admin-section-heading"><div><span class="eyebrow">CONTROL PANEL</span><h2>${selected.title}</h2><p>Live protected data from BIBYT Firebase.</p></div><button type="button" class="admin-action-button" id="adminRefresh">Refresh</button></div>${initial}</div>
      </div>
      <p class="admin-footer-note">Every administrative operation is authenticated and recorded. Deposit approval and withdrawal payout remain disabled until chain verification and secure signing are connected.</p>
    </section>`;
}

export function bindAdminEvents(root, onTab, getToken, notify = () => {}) {
  if (!root) return;
  root.querySelectorAll('[data-admin-tab]').forEach(button => button.addEventListener('click', () => onTab(button.dataset.adminTab)));
  const panel = root.querySelector('#adminDataPanel');
  const refresh = root.querySelector('#adminRefresh');
  const section = sections.find(s => s.id === (root.querySelector('[data-admin-tab].active')?.dataset.adminTab || 'overview')) || sections[0];
  const load = async () => {
    if (!panel) return;
    refresh && (refresh.disabled = true);
    panel.innerHTML = '<p class="wallet-helper">Loading protected Firebase records…</p>';
    try {
      const token = await getToken();
      const response = await fetch('https://bibyt-admin-api.getachew21-inj-uni.workers.dev' + section.endpoint, {
        headers: { Authorization: 'Bearer ' + token }, cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Admin data request failed');
      panel.innerHTML = section.id === 'overview' ? overviewMarkup(result.counts) : rowsMarkup(section.id, result.items || []);
    } catch (error) {
      panel.innerHTML = `<p class="auth-error">${esc(error.message || 'Could not load administrator data.')}</p>`;
    } finally { refresh && (refresh.disabled = false); }
  };
  refresh?.addEventListener('click', load);
  panel?.addEventListener('click', async event => {
    const button = event.target.closest('[data-admin-action]');
    if (!button) return;
    const action = button.dataset.adminAction;
    const confirmText = action === 'user-status'
      ? `Confirm ${button.dataset.status} for this user?`
      : action === 'wallet-reject' ? 'Reject this wallet request? No balance will be changed.'
      : action === 'kyc-review' ? `Confirm KYC ${button.dataset.status}?`
      : action === 'trade-result' ? `Record this preview as ${button.dataset.result}? This changes no wallet balance and makes no payout.`
      : `Change support status to ${button.dataset.status}?`;
    if (!window.confirm(confirmText)) return;
    button.disabled = true;
    try {
      const token = await getToken();
      let endpoint, body;
      if (action === 'user-status') { endpoint = `/admin/users/${encodeURIComponent(button.dataset.uid)}/status`; body = { status: button.dataset.status }; }
      else if (action === 'wallet-reject') { endpoint = `/admin/wallet-requests/${encodeURIComponent(button.dataset.id)}/review`; body = { status: 'rejected' }; }
      else if (action === 'kyc-review') { endpoint = `/admin/kyc-requests/${encodeURIComponent(button.dataset.id)}/review`; body = { status: button.dataset.status }; }
      else if (action === 'trade-result') { endpoint = `/admin/trade-previews/${encodeURIComponent(button.dataset.id)}/result`; body = { result: button.dataset.result }; }
      else { endpoint = `/admin/support-threads/${encodeURIComponent(button.dataset.id)}/status`; body = { status: button.dataset.status }; }
      const response = await fetch('https://bibyt-admin-api.getachew21-inj-uni.workers.dev' + endpoint, {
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
