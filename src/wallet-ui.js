const money = (value) => new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:8}).format(Number(value)||0)
const safeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const dateText = value => value ? safeText(String(value).replace('T',' ').replace('Z',' UTC')) : '—'

export function renderWalletView(walletData = null) {
  const holdings = Array.isArray(walletData?.holdings) ? walletData.holdings : []
  const transactions = Array.isArray(walletData?.transactions) ? walletData.transactions : []
  const usdt = holdings.find(item => String(item.asset).toUpperCase() === 'USDT')
  const usdtBalance = Number(usdt?.balance || 0)
  const holdingsMarkup = holdings.length ? holdings.map(item => {
    const asset = safeText(String(item.asset || '').toUpperCase())
    return `<div class="wallet-holding-row"><span class="wallet-coin">${asset.slice(0,1)}</span><span><strong>${asset}</strong><small>Recorded BIBYT wallet balance</small></span><strong>${money(item.balance)} ${asset}</strong></div>`
  }).join('') : '<div class="wallet-empty-history"><strong>No recorded wallet balances yet</strong><small>When an administrator records an internal balance adjustment, the asset will appear here.</small></div>'
  const historyMarkup = transactions.length ? transactions.map(item => `<div class="wallet-history-row"><span>${safeText(String(item.entryType || 'wallet').replaceAll('_',' '))}</span><span>${safeText(item.asset || '—')}</span><span>${money(item.amount)} ${safeText(item.asset || '')}</span><span>${safeText(item.status || 'posted')}</span><span>${dateText(item.createdAt)}</span></div>`).join('') : '<div class="wallet-history-empty">No wallet transaction records to display.</div>'
  return `
    <div class="wallet-dashboard">
      <div class="wallet-overview">
        <div><span class="eyebrow">RECORDED USDT BALANCE</span><div class="wallet-total">${money(usdtBalance)} <small>USDT</small></div><p>Internal account balance recorded by BIBYT.</p></div>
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
          <div class="wallet-panel-heading"><div><span class="eyebrow">WALLET SERVICES</span><h2 id="walletActionTitle">Deposit</h2></div><span class="wallet-preview-label">NOT CONNECTED</span></div>
          <div id="walletActionContent">
            <p class="wallet-helper">Choose a supported asset and network. Deposit addresses will appear here after blockchain wallet infrastructure is connected.</p>
            <label class="wallet-field-label" for="depositAsset">Asset</label><select class="wallet-field" id="depositAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select>
            <label class="wallet-field-label" for="depositNetwork">Network</label><select class="wallet-field" id="depositNetwork"><option value="TRON">TRON (TRC20)</option><option value="ETHEREUM">Ethereum (ERC20)</option><option value="BSC">BNB Smart Chain (BEP20)</option></select><label class="wallet-field-label" for="depositAmount">Expected amount</label><input class="wallet-field" id="depositAmount" type="number" min="0" step="any" placeholder="0.00">
            <div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong>Not connected</strong><small>Do not send funds until an official deposit address is provided.</small></div>
            <button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Deposit service unavailable</button>
          </div>
          <p class="wallet-security-note">Displayed balances are internal account records. This screen does not generate addresses or move blockchain funds.</p>
        </section>
        <section class="wallet-panel">
          <div class="wallet-panel-heading"><div><span class="eyebrow">ASSET HOLDINGS</span><h2>Your assets</h2></div><span class="wallet-asset-count">${holdings.length} assets</span></div>
          ${holdingsMarkup}
        </section>
      </div>
      <section class="wallet-panel wallet-history-panel"><div class="wallet-panel-heading"><div><span class="eyebrow">ACCOUNT ACTIVITY</span><h2>Recent transactions</h2></div><span class="wallet-asset-count">${transactions.length} records</span></div><div class="wallet-history-head"><span>TYPE</span><span>ASSET</span><span>AMOUNT</span><span>STATUS</span><span>DATE</span></div>${historyMarkup}</section>
      <div class="wallet-notice"><strong>Wallet services status.</strong> Internal balances and recorded adjustments are displayed here. Blockchain deposits, withdrawals, conversion and sending remain unavailable until their secure network integrations are connected and tested.</div>
    </div>`
}

export function bindWalletEvents(root, notify) {
  const title = root.querySelector('#walletActionTitle')
  const content = root.querySelector('#walletActionContent')
  const actions = {
    deposit: ['Deposit', `<p class="wallet-helper">Choose a supported asset and network. A deposit address will appear after blockchain wallet infrastructure is connected.</p><label class="wallet-field-label" for="depositAsset">Asset</label><select class="wallet-field" id="depositAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="depositNetwork">Network</label><select class="wallet-field" id="depositNetwork"><option>TRON (TRC20)</option><option>Ethereum (ERC20)</option><option>BNB Smart Chain (BEP20)</option></select><label class="wallet-field-label" for="depositExpectedAmount">Expected amount</label><input class="wallet-field" id="depositExpectedAmount" type="number" min="0" step="any" placeholder="0.00"><div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong>Not connected</strong><small>Do not send funds until an official deposit address is provided.</small></div><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Deposit service unavailable</button>`],
    withdraw: ['Withdraw', `<p class="wallet-helper">A withdrawal requires an available balance, verified destination and secure payout integration.</p><label class="wallet-field-label" for="withdrawAsset">Asset</label><select class="wallet-field" id="withdrawAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="withdrawNetwork">Network</label><select class="wallet-field" id="withdrawNetwork"><option>TRON (TRC20)</option><option>Ethereum (ERC20)</option><option>BNB Smart Chain (BEP20)</option></select><label class="wallet-field-label" for="withdrawAddress">Destination address</label><input class="wallet-field" id="withdrawAddress" placeholder="Enter destination address"><label class="wallet-field-label" for="withdrawAmount">Amount</label><input class="wallet-field" id="withdrawAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Withdrawal service unavailable</button>`],
    convert: ['Convert', `<p class="wallet-helper">Live conversion quotes and execution are not connected.</p><label class="wallet-field-label" for="convertFrom">From</label><select class="wallet-field" id="convertFrom"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="convertTo">To</label><select class="wallet-field" id="convertTo"><option>BTC</option><option>ETH</option><option>USDT</option></select><label class="wallet-field-label" for="convertAmount">Amount</label><input class="wallet-field" id="convertAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Conversion service unavailable</button>`],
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
