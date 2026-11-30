const API_BASE = 'https://bibyt-admin-api.getachew21-inj-uni.workers.dev';
const money = value => new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:6}).format(Number(value)||0);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));


export function renderDepositView(visible = false) {
  return `
    <section class="page-section ${visible ? 'visible' : ''}" id="page-deposit" data-deposit-standalone="true">
      <div class="page-heading">
        <div><div class="eyebrow">PRIVATE ACCOUNT AREA</div><h1>Deposit</h1><p>Choose your asset and network, scan the receiving QR code or copy the address, then submit your transaction for verification.</p></div>
        <button class="button button-quiet" type="button" data-page="wallet">Back to Wallet</button>
      </div>
      <div class="wallet-dashboard">
        <div class="wallet-content-grid">
          <section class="wallet-panel wallet-action-panel">
            <div class="wallet-panel-heading"><div><span class="eyebrow">FUND YOUR ACCOUNT</span><h2 id="walletActionTitle">Deposit</h2></div></div>
            <div id="walletActionContent"></div>
            <p class="wallet-security-note">BIBYT balances shown here are internal simulated ledger balances, not cash or independently verified crypto reserves.</p>
          </section>
        </div>
      </div>
    </section>`;
}

export function renderWithdrawView(visible = false) {
  return `
    <section class="page-section ${visible ? 'visible' : ''}" id="page-withdraw" data-withdraw-standalone="true">
      <div class="page-heading">
        <div><div class="eyebrow">PRIVATE ACCOUNT AREA</div><h1>Withdraw</h1><p>Submit a withdrawal request. Funds are reserved until administration reviews the request and confirms the external payout.</p></div>
        <button class="button button-quiet" type="button" data-page="wallet">Back to Wallet</button>
      </div>
      <div class="wallet-dashboard">
        <div class="wallet-content-grid">
          <section class="wallet-panel wallet-action-panel">
            <div class="wallet-panel-heading"><div><span class="eyebrow">WITHDRAW FUNDS</span><h2 id="walletActionTitle">Withdraw</h2></div></div>
            <div id="walletActionContent"></div>
            <p class="wallet-security-note">BIBYT simulated balance only. Admin approval updates the internal ledger; no real-world payout is made.</p>
          </section>
        </div>
      </div>
    </section>`;
}

export function renderWalletView() {
  return `
    <div class="wallet-dashboard">
      <div class="wallet-overview">
        <div><span class="eyebrow">USDT WALLET BALANCE</span><div class="wallet-total" id="walletTotal">— <small>USDT</small></div><p>Server-saved account balance</p></div>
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
          <p class="wallet-security-note">Deposits are checked against the blockchain and require administrator approval before wallet credit.</p>
        </section>
        <section class="wallet-panel">
          <div class="wallet-panel-heading"><div><span class="eyebrow">ASSET HOLDINGS</span><h2>Your assets</h2></div><span class="wallet-asset-count" id="walletAssetCount">—</span></div>
          <div id="walletHoldings"><p class="wallet-helper">Loading your secure wallet…</p></div>
        </section>
      </div>
      <section class="wallet-panel wallet-history-panel">
        <div class="wallet-panel-heading"><div><span class="eyebrow">ACCOUNT ACTIVITY</span><h2>Recent transactions</h2></div><span class="wallet-asset-count" id="walletHistoryCount">—</span></div>
        <div id="walletHistory"><p class="wallet-helper">Loading account activity…</p></div>
      </section>
      <p class="wallet-notice" id="walletNotice" role="status">Wallet balances and transaction history are loaded from your secure BIBYT account.</p>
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

async function loadWalletAccount(root, getUser) {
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
    const usdt = wallets.filter(w => String(w.asset || w.coin || '').toUpperCase() === 'USDT')
      .reduce((sum,w) => sum + (Number(w.balance ?? w.available ?? w.total) || 0), 0);
    if (total) total.innerHTML = money(usdt) + ' <small>USDT</small>';
    if (holdings) {
      root.querySelector('#walletAssetCount').textContent = wallets.length + ' assets';
      holdings.innerHTML = wallets.length ? wallets.map(w => {
        const asset = String(w.asset || w.coin || 'Asset').toUpperCase();
        const totalBalance = Number(w.balance ?? w.available ?? w.total ?? 0) || 0;
        const balance = money(Math.max(0, totalBalance - (Number(w.reserved) || 0)));
        return '<div class="wallet-holding-row"><span class="wallet-coin">' + escapeHtml(asset.slice(0,3)) + '</span><span><strong>' + escapeHtml(asset) + '</strong><small>Available balance</small></span><strong>' + balance + ' ' + escapeHtml(asset) + '</strong></div>';
      }).join('') : '<div class="wallet-empty-history"><strong>No asset balances yet</strong><small>Verified wallet balances will appear here.</small></div>';
    }
    const pending = requests.filter(r => !['approved','completed'].includes(r.status) || !ledger.some(l => l.requestId === r.id));
    const activity = [
      ...ledger.map(item => ({...item, displayStatus: item.status || 'completed'})),
      ...pending.map(item => ({...item, displayStatus: item.status || 'pending'}))
    ].sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0,50);
    if (history) {
      root.querySelector('#walletHistoryCount').textContent = activity.length + ' records';
      history.innerHTML = activity.length ? '<div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div>' + activity.map(item => {
        const date = item.createdAt ? new Date(item.createdAt).toLocaleString() : '—';
        const details = [
          ['Reference', item.id || item.requestId || item.transferId || '—'],
          ['Network', item.network || '—'],
          ['Recipient address', item.destinationAddress || '—'],
          ['Recipient', item.counterpartyEmail || item.recipientEmail || '—'],
          ['Recipient account', item.counterpartyUid || item.recipientUid || '—'],
          ['Reviewed', item.reviewedAt ? new Date(item.reviewedAt).toLocaleString() : '—'],
          ['Admin reviewer', item.reviewedBy || item.createdBy || '—'],
          ['Admin note', item.adminNote || '—'],
          ['Execution', item.simulationOnly ? 'Internal BIBYT simulation · no real payout or blockchain transfer' : 'Internal account record']
        ];
        const detailMarkup = details.filter(([,value]) => value !== '—').map(([label,value]) => '<div><small>' + escapeHtml(label) + '</small><strong>' + escapeHtml(value) + '</strong></div>').join('');
        return '<div class="wallet-history-row"><span>' + escapeHtml(item.type || 'wallet') + '</span><span>' + escapeHtml(item.asset || '—') + '</span><span>' + money(item.amount) + '</span><span><strong>' + escapeHtml(item.displayStatus) + '</strong><details class="wallet-status-details"><summary>View status</summary>' + detailMarkup + '</details></span><span>' + escapeHtml(date) + '</span></div>';
      }).join('') : '<div class="wallet-history-empty">No transaction records to display.</div>';
    }
    if (notice) notice.textContent = 'Your wallet information is loaded from the BIBYT server account.';
  } catch (error) {
    if (holdings) holdings.innerHTML = '<p class="wallet-helper">' + escapeHtml(error.message) + '</p>';
    if (history) history.innerHTML = '<p class="wallet-helper">Account activity could not be loaded.</p>';
    if (notice) notice.textContent = 'Wallet data could not be refreshed. No funds were moved.';
  }
}

async function loadSharedDepositAddress(content) {
  const addressNode = content.querySelector('#sharedDepositAddress');
  const noteNode = content.querySelector('#sharedDepositAddressNote');
  const assetSelect = content.querySelector('#depositAsset');
  const networkSelect = content.querySelector('#depositNetwork');
  if (!addressNode || !assetSelect || !networkSelect) return;
  try {
    const response = await fetch(API_BASE + '/wallet/deposit-addresses', { cache:'no-store' });
    const result = await response.json();
    if (!response.ok || result.success !== true) throw new Error(result.error || 'Address service unavailable');
    const addresses = (result.items || []).filter(item => item.asset && item.network && item.address);
    const assets = [...new Set(addresses.map(item => String(item.asset).toUpperCase()))].sort();
    assetSelect.innerHTML = assets.length ? assets.map(asset => '<option value="' + escapeHtml(asset) + '">' + escapeHtml(asset) + '</option>').join('') : '<option value="">No deposit assets available</option>';
    const updateAddress = () => {
      const match = addresses.find(item => String(item.asset).toUpperCase() === assetSelect.value && item.network === networkSelect.value);
      addressNode.textContent = match?.address || 'No address configured';
      const qrImage = content.querySelector('#depositQrImage');
      const qrPanel = content.querySelector('#depositQrPanel');
      const copyButton = content.querySelector('#copyDepositAddress');
      if (qrImage && qrPanel) {
        const canShowQr = Boolean(match?.address);
        qrPanel.hidden = !canShowQr;
        qrImage.removeAttribute('src');
        if (canShowQr) {
          // The address is a public receiving address; no account credentials or private data are sent.
          qrImage.src = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data=' + encodeURIComponent(match.address);
          qrImage.alt = 'QR code for ' + assetSelect.value + ' on ' + networkSelect.value;
        }
      }
      if (copyButton) copyButton.disabled = !match?.address;
      const submitButton = content.querySelector('#depositSubmitButton');
      if (submitButton) {
        submitButton.disabled = !match?.verificationAvailable || match?.creditApprovalEnabled !== true;
        submitButton.textContent = match?.creditApprovalEnabled === true ? 'Submit deposit for verification' : 'Deposits not yet available';
      }
      if (noteNode) noteNode.textContent = match ? (match.creditApprovalEnabled === true ? 'Deposit verification and wallet-credit approval are enabled. Follow the instructions and wait for confirmation.' : 'DO NOT SEND FUNDS. This is a shared address and customer-specific attribution or wallet-credit approval is not ready. Deposits may not be credited or recoverable.') : 'No address is configured for this asset and network. Do not send funds.';
    };
    const updateNetworks = () => {
      const networks = [...new Set(addresses.filter(item => String(item.asset).toUpperCase() === assetSelect.value).map(item => item.network))].sort();
      networkSelect.innerHTML = networks.length ? networks.map(network => '<option value="' + escapeHtml(network) + '">' + escapeHtml(network) + '</option>').join('') : '<option value="">No networks available</option>';
      updateAddress();
    };
    assetSelect.addEventListener('change', updateNetworks);
    networkSelect.addEventListener('change', updateAddress);
    updateNetworks();
  } catch (error) {
    addressNode.textContent = 'Address service unavailable';
    if (noteNode) noteNode.textContent = error.message + ' Do not send funds until an address is displayed.';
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
      amount: Math.max(0, Number(w.balance ?? w.available ?? w.total ?? 0) - Number(w.reserved || 0))
    })).filter(w => /^[A-Z0-9]{2,15}$/.test(w.asset) && w.amount > 0);
    from.innerHTML = available.length
      ? available.map(w => '<option value="' + escapeHtml(w.asset) + '">' + escapeHtml(w.asset) + ' · available ' + money(w.amount) + '</option>').join('')
      : '<option value="">No available asset balance</option>';
    const common = ['USDT','BTC','ETH','BNB','SOL','XRP','DOGE','ADA','TRX','LTC','LINK','AVAX','DOT','ATOM','ETC','NEAR','UNI','PAXG','XAUT'];
    const destinations = [...new Set([...common, ...wallets.map(w => String(w.asset || w.coin || '').toUpperCase())])].filter(a => /^[A-Z0-9]{2,15}$/.test(a));
    to.innerHTML = destinations.map(a => '<option value="' + escapeHtml(a) + '">' + escapeHtml(a) + '</option>').join('');
    if (from.value === to.value) to.value = destinations.find(a => a !== from.value) || '';
    const preview = content.querySelector('[data-wallet-quote]');
    if (preview) preview.disabled = !available.length;
  } catch (error) {
    from.innerHTML = '<option value="">Wallet unavailable</option>';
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

export function bindWalletEvents(root, notify, getUser) {
  if (!root) return;
  const title = root.querySelector('#walletActionTitle');
  const content = root.querySelector('#walletActionContent');
  const actions = {
    deposit: ['Deposit', `<div class="wallet-deposit-warning" role="alert" aria-live="polite"><strong>Deposit notice — please read before sending</strong><p>Blockchain verification may be available, but customer-specific deposit attribution and wallet-credit approval are not yet fully enabled. Do not send cryptocurrency to this shared address. A transaction may not be credited to your account or recoverable.</p></div><p class="wallet-helper">Choose an asset and network to check availability. Do not transfer funds until BIBYT confirms that deposits are ready for your account.</p><label class="wallet-field-label" for="depositAsset">Asset</label><select class="wallet-field" id="depositAsset"><option value="">Loading available assets…</option></select><label class="wallet-field-label" for="depositNetwork">Network</label><select class="wallet-field" id="depositNetwork"><option value="">Loading available networks…</option></select><div class="wallet-deposit-qr" id="depositQrPanel" hidden><span>SCAN TO DEPOSIT</span><img id="depositQrImage" alt="Deposit address QR code" width="200" height="200" loading="lazy"><small>Check the asset and network before sending.</small></div><div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong id="sharedDepositAddress" style="overflow-wrap:anywhere">Loading available address…</strong><button class="button button-quiet wallet-copy-address" type="button" id="copyDepositAddress" disabled>Copy address</button><small id="sharedDepositAddressNote">Use the matching asset and network.</small></div><label class="wallet-field-label" for="depositAmount">Amount sent</label><input class="wallet-field" id="depositAmount" type="number" min="0.000001" step="0.000001" placeholder="0.00"><label class="wallet-field-label" for="depositTxid">Blockchain transaction ID</label><input class="wallet-field" id="depositTxid" type="text" maxlength="128" autocomplete="off" placeholder="Paste transaction ID"><button class="button button-primary wallet-submit wallet-submit-deposit" type="button" data-wallet-submit="deposit" id="depositSubmitButton" disabled>Loading network status…</button><p id="depositSubmitMessage" class="wallet-helper" role="status"></p>`],
    withdraw: ['Withdraw', '<p class="wallet-helper">Submit a simulated withdrawal for administrator review. Approval completes the request inside the BIBYT demo ledger only; no cryptocurrency or cash is sent.</p><label class="wallet-field-label" for="withdrawAsset">Asset</label><input class="wallet-field" id="withdrawAsset" maxlength="15" placeholder="USDT" autocomplete="off"><label class="wallet-field-label" for="withdrawAmount">Amount</label><input class="wallet-field" id="withdrawAmount" class="wallet-field" type="number" min="0.00000001" step="0.00000001" placeholder="0.00"><label class="wallet-field-label" for="withdrawNetwork">Network</label><input class="wallet-field" id="withdrawNetwork" maxlength="40" placeholder="e.g. TRON TRC20"><label class="wallet-field-label" for="withdrawAddress">Destination address</label><input class="wallet-field" id="withdrawAddress" maxlength="200" autocomplete="off" placeholder="Paste your receiving wallet address"><button class="button button-primary wallet-submit" type="button" data-wallet-submit="withdrawal">Submit withdrawal request</button><p id="withdrawSubmitMessage" class="wallet-helper" role="status"></p>'],
    convert: ['Convert', '<p class="wallet-helper">Convert between supported BIBYT wallet assets using a live public market quote. This updates internal simulated balances only.</p><label class="wallet-field-label" for="convertFromAsset">From</label><select class="wallet-field" id="convertFromAsset"><option value="">Loading balances…</option></select><label class="wallet-field-label" for="convertToAsset">To</label><select class="wallet-field" id="convertToAsset"><option value="USDT">USDT</option></select><label class="wallet-field-label" for="convertAmount">Amount</label><input class="wallet-field" id="convertAmount" type="number" min="0.00000001" step="0.00000001" placeholder="0.00"><button class="button button-quiet wallet-submit" type="button" data-wallet-quote>Preview conversion</button><div class="wallet-address-placeholder" id="convertQuote" aria-live="polite"><small>Choose assets and an amount, then preview the live quote.</small></div><button class="button button-primary wallet-submit" type="button" data-wallet-submit="convert" disabled>Confirm conversion</button><p id="convertSubmitMessage" class="wallet-helper" role="status"></p>'],
    send: ['Send', '<p class="wallet-helper">Send funds to another BIBYT customer by email or account ID. External wallet transfers belong under Withdraw.</p><label class="wallet-field-label" for="sendRecipient">Recipient email or account ID</label><input class="wallet-field" id="sendRecipient" maxlength="254" autocomplete="off" placeholder="Email or account ID"><label class="wallet-field-label" for="sendAsset">Asset</label><input class="wallet-field" id="sendAsset" maxlength="15" autocomplete="off" placeholder="USDT"><label class="wallet-field-label" for="sendAmount">Amount</label><input class="wallet-field" id="sendAmount" type="number" min="0.00000001" step="0.00000001" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-submit="send">Send</button><p id="sendSubmitMessage" class="wallet-helper" role="status"></p>']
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
      if (button.dataset.walletAction === 'send') {
        const sendFormButton = content.querySelector('[data-wallet-submit="send"]');
        if (sendFormButton) sendFormButton.dataset.transferId = crypto.randomUUID().replace(/-/g, '');
      }
      if (button.dataset.walletAction === 'deposit') loadSharedDepositAddress(content);
    });
  });
  root.addEventListener('click', async event => {
    const copyButton = event.target.closest('#copyDepositAddress');
    if (copyButton) {
      const address = content.querySelector('#sharedDepositAddress')?.textContent || '';
      if (!address || address === 'No address configured' || address === 'Address service unavailable') return;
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
        if (message) message.textContent = "Withdrawal request submitted. Status: pending admin approval. This is an internal BIBYT simulation; no real payout will be sent.";
        notify("Withdrawal request sent to BIBYT administration.");
        await loadWalletAccount(root, getUser);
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
      if (!window.confirm('Confirm this internal BIBYT conversion using a fresh market quote? This changes simulated wallet balances only.')) return;
      convertButton.disabled = true;
      if (message) message.textContent = 'Getting a fresh market quote and updating your wallet…';
      try {
        const conversionId = crypto.randomUUID().replace(/-/g, '');
        const result = await walletApi('/wallet/conversions', getUser?.(), {
          method: 'POST', body: JSON.stringify({ fromAsset, toAsset, amount, conversionId })
        });
        if (message) message.textContent = 'Conversion completed: ' + money(result.conversion?.fromAmount) + ' ' + fromAsset + ' → ' + money(result.conversion?.toAmount) + ' ' + toAsset + '. Internal BIBYT simulation only. Reference: ' + (result.conversion?.id || conversionId);
        notify('BIBYT conversion completed.');
        await loadWalletAccount(root, getUser);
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
      if (!window.confirm('Confirm this internal BIBYT transfer? The transfer cannot be reversed after completion.')) return;
      sendButton.disabled = true;
      if (message) message.textContent = 'Verifying recipient and available balance…';
      try {
        const transferId = sendButton.dataset.transferId || crypto.randomUUID().replace(/-/g, '');
        sendButton.dataset.transferId = transferId;
        const result = await walletApi('/wallet/internal-transfers', getUser?.(), {
          method: 'POST', body: JSON.stringify({ recipient, asset, amount, transferId })
        });
        if (message) message.textContent = 'Successfully sent within BIBYT simulated balances. No blockchain transfer occurred. Reference: ' + (result.transfer?.id || transferId);
        notify('BIBYT transfer completed.');
        sendButton.dataset.transferId = crypto.randomUUID().replace(/-/g, '');
        await loadWalletAccount(root, getUser);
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
    const message = content.querySelector('#depositSubmitMessage');
    if (!asset || !network || !(Number(amount) > 0) || !txid) {
      if (message) message.textContent = 'Choose the asset and network, then enter the amount and transaction ID.';
      return;
    }
    button.disabled = true;
    if (message) message.textContent = 'Checking the transaction on the blockchain…';
    try {
      const result = await walletApi('/wallet/deposit-requests', getUser?.(), {
        method: 'POST', body: JSON.stringify({ asset, network, amount, txid })
      });
      if (message) message.textContent = 'Transaction submitted. Status: ' + (result.request?.chainStatus || result.request?.status || 'pending') + '. Wallet credit requires administrator approval.';
      notify('Deposit transaction submitted for verification.');
      await loadWalletAccount(root, getUser);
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
    if (content) { content.innerHTML = markup; loadSharedDepositAddress(content); }
  }
  if (standaloneWithdraw && root.classList.contains('visible')) {
    const [label, markup] = actions.withdraw;
    if (title) title.textContent = label;
    if (content) content.innerHTML = markup;
  }
  if (root.classList.contains('visible') && !standaloneDeposit && !standaloneWithdraw) loadWalletAccount(root, getUser);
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
    if (!response.ok || result.success !== true) throw new Error(result.error || 'Address service unavailable');
    const addresses = (result.items || []).filter(item => item.asset && item.network && item.address);
    const assets = [...new Set(addresses.map(item => String(item.asset).toUpperCase()))].sort();
    assetSelect.innerHTML = assets.length ? assets.map(asset => '<option value="' + escapeHtml(asset) + '">' + escapeHtml(asset) + '</option>').join('') : '<option value="">No deposit assets available</option>';
    const updateAddress = () => {
      const match = addresses.find(item => String(item.asset).toUpperCase() === assetSelect.value && item.network === networkSelect.value);
      addressNode.textContent = match?.address || 'No address configured';
      const canShowQr = Boolean(match?.address && match?.verificationAvailable);
      qrPanel.hidden = !canShowQr;
      qrImage.removeAttribute('src');
      if (canShowQr) {
        qrImage.src = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data=' + encodeURIComponent(match.address);
        qrImage.alt = 'QR code for ' + assetSelect.value + ' on ' + networkSelect.value;
      }
      if (copyButton) copyButton.disabled = !match?.address;
      if (noteNode) noteNode.textContent = match ? (match.verificationAvailable ? 'Verified address. Blockchain checks and admin approval are required.' : 'Blockchain verification is unavailable. Do not send funds.') : 'No address is configured for this asset and network. Do not send funds.';
    };
    const updateNetworks = () => {
      const networks = [...new Set(addresses.filter(item => String(item.asset).toUpperCase() === assetSelect.value).map(item => item.network))].sort();
      networkSelect.innerHTML = networks.length ? networks.map(network => '<option value="' + escapeHtml(network) + '">' + escapeHtml(network) + '</option>').join('') : '<option value="">No networks available</option>';
      updateAddress();
    };
    assetSelect.addEventListener('change', updateNetworks);
    networkSelect.addEventListener('change', updateAddress);
    copyButton?.addEventListener('click', async () => {
      const address = addressNode.textContent;
      if (!address || address === 'No address configured') return;
      try { await navigator.clipboard.writeText(address); notify('Deposit address copied.'); }
      catch { notify('Copy is unavailable. Please select and copy the address.'); }
    });
    updateNetworks();
  } catch (error) {
    addressNode.textContent = 'Address service unavailable';
    qrPanel.hidden = true;
    if (noteNode) noteNode.textContent = error.message + ' Do not send funds until a verified address is displayed.';
  }
}
