const money = (value) => new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value)

export function renderWalletView() {
  return `
    <div class="wallet-dashboard">
      <div class="wallet-overview">
        <div><span class="eyebrow">TOTAL PORTFOLIO VALUE</span><div class="wallet-total">$0.00 <small>USDT</small></div><p>Account balance</p></div>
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
          <div class="wallet-panel-heading"><div><span class="eyebrow">WALLET SERVICES</span><h2 id="walletActionTitle">Wallet services</h2></div></div>
          <div id="walletActionContent" class="wallet-service-empty"><p class="wallet-helper">Choose an action above.</p></div>
          <p class="wallet-security-note">Wallet services unavailable. Deposits, withdrawals, conversions and transfers are disabled.</p>
        </section>
        <section class="wallet-panel">
          <div class="wallet-panel-heading"><div><span class="eyebrow">ASSET HOLDINGS</span><h2>Your assets</h2></div><span class="wallet-asset-count">0 assets</span></div>
          <div class="wallet-holding-row"><span class="wallet-coin usdt">₮</span><span><strong>Tether</strong><small>USDT · Stablecoin</small></span><strong>0.00 USDT</strong></div>
          <div class="wallet-holding-row"><span class="wallet-coin bitcoin">₿</span><span><strong>Bitcoin</strong><small>BTC · Cryptocurrency</small></span><strong>0.000000 BTC</strong></div>
          <div class="wallet-holding-row"><span class="wallet-coin ethereum">◆</span><span><strong>Ethereum</strong><small>ETH · Cryptocurrency</small></span><strong>0.000000 ETH</strong></div>
          <div class="wallet-empty-history"><span>▤</span><strong>No transactions yet</strong><small>Confirmed activity will appear here.</small></div>
        </section>
      </div>
      <section class="wallet-panel wallet-history-panel"><div class="wallet-panel-heading"><div><span class="eyebrow">ACCOUNT ACTIVITY</span><h2>Recent transactions</h2></div><span class="wallet-asset-count">0 records</span></div><div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div><div class="wallet-history-empty">No transaction records to display.</div></section>
      <div class="wallet-notice"><strong>Wallet services unavailable.</strong> Real-money operations require secure processing, identity checks and network verification.</div>
    </div>`
}

async function loadSharedDepositAddress(content) {
  const addressNode = content.querySelector('#sharedDepositAddress');
  const noteNode = content.querySelector('#sharedDepositAddressNote');
  const assetSelect = content.querySelector('#depositAsset');
  const networkSelect = content.querySelector('#depositNetwork');
  const qrImage = content.querySelector('#sharedDepositQr');
  const copyButton = content.querySelector('[data-copy-deposit-address]');
  if (!addressNode || !assetSelect || !networkSelect) return;
  let addresses = [];
  try {
    const response = await fetch('https://bibyt-admin-api.getachew21-inj-uni.workers.dev/wallet/deposit-addresses', { cache:'no-store' });
    const result = await response.json();
    if (!response.ok || result.success !== true) throw new Error(result.error || 'Address service unavailable');
    addresses = (result.items || []).filter(item => item.asset && item.network && item.address);
  } catch {
    addressNode.textContent = 'Address service unavailable';
    if (noteNode) noteNode.textContent = 'Please try again later. Do not send funds until an address is displayed.';
    if (qrImage) qrImage.hidden = true;
    if (copyButton) copyButton.disabled = true;
    return;
  }
  const assets = [...new Set(addresses.map(item => String(item.asset).toUpperCase()))].sort();
  assetSelect.innerHTML = assets.length
    ? assets.map(asset => `<option value="${asset}">${asset}</option>`).join('')
    : '<option value="">No deposit assets available</option>';
  const updateNetworks = () => {
    const asset = assetSelect.value;
    const networks = [...new Set(addresses.filter(item => String(item.asset).toUpperCase() === asset).map(item => item.network))].sort();
    networkSelect.innerHTML = networks.length
      ? networks.map(network => `<option value="${network.replace(/&/g,'&amp;').replace(/"/g,'&quot;')}">${network.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</option>`).join('')
      : '<option value="">No networks available</option>';
    updateAddress();
  };
  const updateAddress = () => {
    const match = addresses.find(item => String(item.asset).toUpperCase() === assetSelect.value && item.network === networkSelect.value);
    const address = match?.address || '';
    addressNode.textContent = address || 'No address configured';
    if (noteNode) noteNode.textContent = match
      ? `Deposit ${match.asset} only on ${match.network}. Check the asset and network carefully. Deposits are not automatically credited.`
      : 'The administrator has not configured an address for this asset and network. Do not send funds.';
    if (qrImage) {
      if (address) {
        qrImage.src = 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=12&data=' + encodeURIComponent(address);
        qrImage.alt = `QR code for ${match.asset} deposit address on ${match.network}`;
        qrImage.hidden = false;
      } else {
        qrImage.removeAttribute('src');
        qrImage.hidden = true;
      }
    }
    if (copyButton) {
      copyButton.disabled = !address;
      copyButton.dataset.address = address;
      copyButton.textContent = 'Copy address';
    }
  };
  assetSelect.addEventListener('change', updateNetworks);
  networkSelect.addEventListener('change', updateAddress);
  updateNetworks();
}

export async function bindSharedDepositAddress(content) { return loadSharedDepositAddress(content); }

export function bindWalletEvents(root, notify) {
  const title = root.querySelector('#walletActionTitle')
  const content = root.querySelector('#walletActionContent')
  const actions = {
    deposit: ['Deposit', `<p class="wallet-helper">Select an asset and network. Deposit addresses are unavailable.</p><label class="wallet-field-label" for="depositAsset">Asset</label><select class="wallet-field" id="depositAsset"><option value="">Loading available assets…</option></select><label class="wallet-field-label" for="depositNetwork">Network</label><select class="wallet-field" id="depositNetwork"><option value="">Loading available networks…</option></select><label class="wallet-field-label" for="depositExpectedAmount">Expected amount</label><input class="wallet-field" id="depositExpectedAmount" type="number" min="0" step="any" placeholder="0.00"><div class="wallet-address-placeholder"><span>SHARED DEPOSIT ADDRESS</span><strong id="sharedDepositAddress" style="overflow-wrap:anywhere">Loading available address…</strong><button class="button button-secondary" type="button" data-copy-deposit-address disabled>Copy address</button><div class="wallet-deposit-qr"><img id="sharedDepositQr" alt="Deposit address QR code" width="220" height="220" hidden loading="lazy"><small>Scan with a wallet that supports the selected asset and network.</small></div><small id="sharedDepositAddressNote">Select an asset and network. Only send the selected asset on the matching network.</small></div><p class="wallet-helper">After sending, wait for network confirmations. Deposits are not automatically credited yet.</p>`],
    withdraw: ['Withdraw', `<p class="wallet-helper">Withdrawals require available funds and a verified destination.</p><label class="wallet-field-label" for="withdrawAsset">Asset</label><select class="wallet-field" id="withdrawAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="withdrawNetwork">Network</label><select class="wallet-field" id="withdrawNetwork"><option>TRON (TRC20)</option><option>Ethereum (ERC20)</option><option>BNB Smart Chain (BEP20)</option></select><label class="wallet-field-label" for="withdrawAddress">Destination address</label><input class="wallet-field" id="withdrawAddress" placeholder="Enter destination address"><label class="wallet-field-label" for="withdrawAmount">Amount</label><input class="wallet-field" id="withdrawAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Withdrawal service unavailable</button>`],
    convert: ['Convert', `<p class="wallet-helper">Live conversion is unavailable.</p><label class="wallet-field-label" for="convertFrom">From</label><select class="wallet-field" id="convertFrom"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="convertTo">To</label><select class="wallet-field" id="convertTo"><option>BTC</option><option>ETH</option><option>USDT</option></select><label class="wallet-field-label" for="convertAmount">Amount</label><input class="wallet-field" id="convertAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Conversion service unavailable</button>`],
    send: ['Send', `<p class="wallet-helper">Transfers require available funds and a verified destination.</p><label class="wallet-field-label" for="sendAsset">Asset</label><select class="wallet-field" id="sendAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="sendRecipient">Recipient BIBYT account or address</label><input class="wallet-field" id="sendRecipient" placeholder="Recipient"><label class="wallet-field-label" for="sendAmount">Amount</label><input class="wallet-field" id="sendAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Send service unavailable</button>`]
  }
  root.querySelectorAll('[data-wallet-action]').forEach(button => {
    button.setAttribute('aria-expanded', 'false')
    button.addEventListener('click', () => {
      const isOpen = button.classList.contains('active')
      root.querySelectorAll('[data-wallet-action]').forEach(item => {
        item.classList.remove('active')
        item.setAttribute('aria-expanded', 'false')
      })
      if (isOpen) {
        title.textContent = 'Choose a service'
        content.className = 'wallet-service-empty'
        content.innerHTML = '<p class="wallet-helper">Choose an action above.</p>'
        return
      }
      button.classList.add('active')
      button.setAttribute('aria-expanded', 'true')
      const [label, markup] = actions[button.dataset.walletAction]
      title.textContent = label
      content.className = ''
      content.innerHTML = markup
      if (button.dataset.walletAction === 'deposit') loadSharedDepositAddress(content)
    })
  })
  root.addEventListener('click', async event => {
    const copyButton = event.target.closest('[data-copy-deposit-address]');
    if (copyButton) {
      const address = copyButton.dataset.address || '';
      if (!address) return;
      try {
        if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(address);
        else {
          const field = document.createElement('textarea');
          field.value = address;
          field.setAttribute('readonly', '');
          field.style.position = 'fixed';
          field.style.opacity = '0';
          document.body.appendChild(field);
          field.select();
          const copied = document.execCommand('copy');
          field.remove();
          if (!copied) throw new Error('Copy not available');
        }
        copyButton.textContent = 'Copied!';
        notify('Deposit address copied.');
        setTimeout(() => { if (copyButton.isConnected) copyButton.textContent = 'Copy address' }, 1800);
      } catch {
        notify('Copy failed. Please select and copy the address manually.');
      }
    }
    if (event.target.closest('[data-wallet-disabled]')) notify('Service unavailable. No funds moved.');
  })
}
