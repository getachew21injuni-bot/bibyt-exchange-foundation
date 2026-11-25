const money = (value) => new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value)

export function renderWalletView() {
  return `
    <div class="wallet-dashboard">
      <div class="wallet-overview">
        <div><span class="eyebrow">TOTAL PORTFOLIO VALUE</span><div class="wallet-total">$0.00 <small>USDT</small></div><p>Account balance preview · No real funds are enabled</p></div>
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
          <div class="wallet-panel-heading"><div><span class="eyebrow">WALLET SERVICES</span><h2 id="walletActionTitle">Deposit</h2></div><span class="wallet-preview-label">PREVIEW</span></div>
          <div id="walletActionContent">
            <p class="wallet-helper">Choose a supported asset and network. A real deposit address will only appear after secure wallet infrastructure is connected.</p>
            <label class="wallet-field-label" for="depositAsset">Asset</label><select class="wallet-field" id="depositAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select>
            <label class="wallet-field-label" for="depositNetwork">Network</label><select class="wallet-field" id="depositNetwork"><option value="TRON">TRON (TRC20)</option><option value="ETHEREUM">Ethereum (ERC20)</option><option value="BSC">BNB Smart Chain (BEP20)</option></select><label class="wallet-field-label" for="depositAmount">Expected amount</label><input class="wallet-field" id="depositAmount" type="number" min="0" step="any" placeholder="0.00">
            <div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong>Not available yet</strong><small>Address generation is not connected. Do not send funds to this platform.</small></div>
            <button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Deposit service unavailable</button>
          </div>
          <p class="wallet-security-note">For your safety, this preview does not generate addresses, accept deposits or initiate transfers.</p>
        </section>
        <section class="wallet-panel">
          <div class="wallet-panel-heading"><div><span class="eyebrow">ASSET HOLDINGS</span><h2>Your assets</h2></div><span class="wallet-asset-count">0 assets</span></div>
          <div class="wallet-holding-row"><span class="wallet-coin usdt">₮</span><span><strong>Tether</strong><small>USDT · Stablecoin</small></span><strong>0.00 USDT</strong></div>
          <div class="wallet-holding-row"><span class="wallet-coin bitcoin">₿</span><span><strong>Bitcoin</strong><small>BTC · Cryptocurrency</small></span><strong>0.000000 BTC</strong></div>
          <div class="wallet-holding-row"><span class="wallet-coin ethereum">◆</span><span><strong>Ethereum</strong><small>ETH · Cryptocurrency</small></span><strong>0.000000 ETH</strong></div>
          <div class="wallet-empty-history"><span>▤</span><strong>No transactions yet</strong><small>Your confirmed wallet activity will appear here when the secure wallet service is available.</small></div>
        </section>
      </div>
      <section class="wallet-panel wallet-history-panel"><div class="wallet-panel-heading"><div><span class="eyebrow">ACCOUNT ACTIVITY</span><h2>Recent transactions</h2></div><span class="wallet-asset-count">0 records</span></div><div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div><div class="wallet-history-empty">No transaction records to display.</div></section>
      <div class="wallet-notice"><strong>Wallet services are not live yet.</strong> Deposit, withdrawal, conversion and sending interfaces are being prepared. BIBYT will only enable real-money operations after secure backend processing, identity checks, transaction monitoring and network integrations are implemented and tested.</div>
    </div>`
}

export function bindWalletEvents(root, notify) {
  const title = root.querySelector('#walletActionTitle')
  const content = root.querySelector('#walletActionContent')
  const actions = {
    deposit: ['Deposit', `<p class="wallet-helper">Choose a supported asset and network. A real deposit address will only appear after secure wallet infrastructure is connected.</p><label class="wallet-field-label" for="depositAsset">Asset</label><select class="wallet-field" id="depositAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="depositNetwork">Network</label><select class="wallet-field" id="depositNetwork"><option>TRON (TRC20)</option><option>Ethereum (ERC20)</option><option>BNB Smart Chain (BEP20)</option></select><label class="wallet-field-label" for="depositExpectedAmount">Expected amount</label><input class="wallet-field" id="depositExpectedAmount" type="number" min="0" step="any" placeholder="0.00"><div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong>Not available yet</strong><small>Do not send funds to this platform.</small></div><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Deposit service unavailable</button>`],
    withdraw: ['Withdraw', `<p class="wallet-helper">A withdrawal requires an available balance, verified destination and secure approval.</p><label class="wallet-field-label" for="withdrawAsset">Asset</label><select class="wallet-field" id="withdrawAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="withdrawNetwork">Network</label><select class="wallet-field" id="withdrawNetwork"><option>TRON (TRC20)</option><option>Ethereum (ERC20)</option><option>BNB Smart Chain (BEP20)</option></select><label class="wallet-field-label" for="withdrawAddress">Destination address</label><input class="wallet-field" id="withdrawAddress" placeholder="Enter destination address"><label class="wallet-field-label" for="withdrawAmount">Amount</label><input class="wallet-field" id="withdrawAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Withdrawal service unavailable</button>`],
    convert: ['Convert', `<p class="wallet-helper">Review an asset conversion interface. Live conversion quotes and execution are not connected.</p><label class="wallet-field-label" for="convertFrom">From</label><select class="wallet-field" id="convertFrom"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="convertTo">To</label><select class="wallet-field" id="convertTo"><option>BTC</option><option>ETH</option><option>USDT</option></select><label class="wallet-field-label" for="convertAmount">Amount</label><input class="wallet-field" id="convertAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Conversion service unavailable</button>`],
    send: ['Send', `<p class="wallet-helper">Sending requires an authenticated transfer service, available funds and destination verification.</p><label class="wallet-field-label" for="sendAsset">Asset</label><select class="wallet-field" id="sendAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="sendRecipient">Recipient BIBYT account or address</label><input class="wallet-field" id="sendRecipient" placeholder="Recipient"><label class="wallet-field-label" for="sendAmount">Amount</label><input class="wallet-field" id="sendAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Send service unavailable</button>`]
  }
  root.querySelectorAll('[data-wallet-action]').forEach(button => button.addEventListener('click', () => {
    root.querySelectorAll('[data-wallet-action]').forEach(item => item.classList.toggle('active', item === button))
    const [label, markup] = actions[button.dataset.walletAction]
    title.textContent = label
    content.innerHTML = markup
  }))
  root.addEventListener('click', event => { if (event.target.closest('[data-wallet-disabled]')) notify('This wallet service is not active. No funds have been moved.') })
}
