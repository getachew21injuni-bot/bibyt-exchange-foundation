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
  if (!addressNode) return;
  let addresses = [];
  try {
    const response = await fetch('https://bibyt-admin-api.getachew21-inj-uni.workers.dev/wallet/deposit-addresses', { cache:'no-store' });
    const result = await response.json();
    if (!response.ok || result.success !== true) throw new Error(result.error || 'Address service unavailable');
    addresses = result.items || [];
  } catch {
    addressNode.textContent = 'Address service unavailable';
    if (noteNode) noteNode.textContent = 'Please try again later. Do not send funds until an address is displayed.';
    return;
  }
  const update = () => {
    const asset = content.querySelector('#depositAsset')?.value || 'USDT';
    const network = content.querySelector('#depositNetwork')?.value || 'TRON (TRC20)';
    const match = addresses.find(item => item.asset === asset && item.network === network);
    addressNode.textContent = match?.address || 'No address configured';
    if (noteNode) noteNode.textContent = match
      ? 'Shared BIBYT address · Verify the asset and network before sending. Deposits require administrator verification.'
      : 'The administrator has not configured an address for this asset and network. Do not send funds.';
  };
  content.querySelector('#depositAsset')?.addEventListener('change', update);
  content.querySelector('#depositNetwork')?.addEventListener('change', update);
  update();
}

export function bindWalletEvents(root, notify) {
  const title = root.querySelector('#walletActionTitle')
  const content = root.querySelector('#walletActionContent')
  const actions = {
    deposit: ['Deposit', `<p class="wallet-helper">Select an asset and network. Deposit addresses are unavailable.</p><label class="wallet-field-label" for="depositAsset">Asset</label><select class="wallet-field" id="depositAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="depositNetwork">Network</label><select class="wallet-field" id="depositNetwork"><option>TRON (TRC20)</option><option>Ethereum (ERC20)</option><option>BNB Smart Chain (BEP20)</option><option>Bitcoin</option></select><label class="wallet-field-label" for="depositExpectedAmount">Expected amount</label><input class="wallet-field" id="depositExpectedAmount" type="number" min="0" step="any" placeholder="0.00"><div class="wallet-address-placeholder"><span>SHARED DEPOSIT ADDRESS</span><strong id="sharedDepositAddress">Loading available address…</strong><small id="sharedDepositAddressNote">Select an asset and network. Only send the selected asset on the matching network.</small></div><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Deposit service unavailable</button>`],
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
  root.addEventListener('click', event => { if (event.target.closest('[data-wallet-disabled]')) notify('Service unavailable. No funds moved.') })
}
