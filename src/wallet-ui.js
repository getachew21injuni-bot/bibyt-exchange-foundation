export const walletNetworkMap={
 USDT:[['TRON','TRON (TRC20)'],['ETHEREUM','Ethereum (ERC20)'],['BSC','BNB Smart Chain (BEP20)'],['POLYGON','Polygon'],['ARBITRUM','Arbitrum One'],['OPTIMISM','Optimism'],['SOLANA','Solana']],
 USDC:[['ETHEREUM','Ethereum (ERC20)'],['SOLANA','Solana'],['BSC','BNB Smart Chain (BEP20)'],['POLYGON','Polygon'],['ARBITRUM','Arbitrum One'],['OPTIMISM','Optimism'],['BASE','Base']],
 BTC:[['BITCOIN','Bitcoin network']],ETH:[['ETHEREUM','Ethereum (ERC20)'],['ARBITRUM','Arbitrum One'],['OPTIMISM','Optimism'],['BASE','Base']],BNB:[['BSC','BNB Smart Chain (BEP20)']],SOL:[['SOLANA','Solana']],XRP:[['XRP_LEDGER','XRP Ledger']],ADA:[['CARDANO','Cardano']],DOGE:[['DOGECOIN','Dogecoin']],TRX:[['TRON','TRON (TRC20)']],LTC:[['LITECOIN','Litecoin']],BCH:[['BITCOIN_CASH','Bitcoin Cash']],AVAX:[['AVALANCHE','Avalanche C-Chain']],DOT:[['POLKADOT','Polkadot']],TON:[['TON','TON']],LINK:[['ETHEREUM','Ethereum (ERC20)']],PAXG:[['ETHEREUM','Ethereum (ERC20)']],XAUT:[['ETHEREUM','Ethereum (ERC20)']],SHIB:[['ETHEREUM','Ethereum (ERC20)']],UNI:[['ETHEREUM','Ethereum (ERC20)']],AAVE:[['ETHEREUM','Ethereum (ERC20)']],ARB:[['ARBITRUM','Arbitrum One']],OP:[['OPTIMISM','Optimism']],NEAR:[['NEAR','NEAR Protocol']],ATOM:[['COSMOS','Cosmos Hub']],SUI:[['SUI','Sui']],APT:[['APTOS','Aptos']],FIL:[['FILECOIN','Filecoin']],XLM:[['STELLAR','Stellar']],HBAR:[['HEDERA','Hedera']],ALGO:[['ALGORAND','Algorand']],ETC:[['ETC','Ethereum Classic']],XMR:[['MONERO','Monero']],ZEC:[['ZCASH','Zcash']],DASH:[['DASH','Dash']],KAS:[['KASPA','Kaspa']],ICP:[['INTERNET_COMPUTER','Internet Computer']],EGLD:[['MULTIVERSX','MultiversX']],RUNE:[['THORCHAIN','THORChain']]
};
export const walletAssetPicker=(id,assets,selected='USDT')=>{
 const current=assets.find(([s])=>s===selected)||assets[0]||['USDT','Tether'];
 const options=assets.map(([s,n])=>'<option value="'+s+' — '+String(n).replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'"></option>').join('');
 return '<input class="wallet-field" id="'+id+'" list="'+id+'Options" data-wallet-asset-picker autocomplete="off" placeholder="Search coin name or symbol" value="'+current[0]+' — '+current[1]+'"><datalist id="'+id+'Options">'+options+'</datalist>';
};
export const walletNetworkSelect=(id,symbol)=>{
 const ns=walletNetworkMap[symbol]||[];
 return '<select class="wallet-field" id="'+id+'" data-wallet-network-select>'+(ns.length?ns.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join(''):'<option value="" selected>Network not verified for this asset</option>')+'</select>';
};
export function bindWalletAssetNetworkPickers(root,assets){
 if(!root)return;
 root.querySelectorAll('[data-wallet-asset-picker]').forEach(input=>{
  const update=()=>{
   const raw=input.value.trim().toLowerCase();
   const found=assets.find(([s,n])=>s.toLowerCase()===raw||n.toLowerCase()===raw||(s+' — '+n).toLowerCase()===raw);
   const net=root.querySelector('#'+input.id.replace('Asset','Network'));
   if(!found){if(net)net.innerHTML='<option value="">Choose a listed asset first</option>';return;}
   input.value=found[0]+' — '+found[1];
   if(net)net.innerHTML=walletNetworkSelect(net.id,found[0]).replace(/^<select[^>]*>|<\/select>$/g,'');
  };
  input.addEventListener('change',update);
  input.addEventListener('input',()=>{if(assets.some(([s,n])=>s.toLowerCase()===input.value.trim().toLowerCase()||n.toLowerCase()===input.value.trim().toLowerCase()))update()});
  update();
 });
}

const money = (value) => new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value)


export function renderWalletView(assets=[], networkMap=walletNetworkMap) {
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
            <label class="wallet-field-label" for="depositAsset">Asset</label>${walletAssetPicker('depositAsset',assets)}
            <label class="wallet-field-label" for="depositNetwork">Network</label>${walletNetworkSelect('depositNetwork','USDT')}<label class="wallet-field-label" for="depositAmount">Expected amount</label><input class="wallet-field" id="depositAmount" type="number" min="0" step="any" placeholder="0.00">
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

export function bindWalletEvents(root, notify, assets=[], networkMap=walletNetworkMap) {
  const title = root.querySelector('#walletActionTitle')
  const content = root.querySelector('#walletActionContent')
  const actions = {
    deposit: ['Deposit', `<p class="wallet-helper">Search the full asset list and select a compatible network.</p><label class="wallet-field-label" for="depositAsset">Asset</label>${walletAssetPicker('depositAsset',assets)}<label class="wallet-field-label" for="depositNetwork">Network</label>${walletNetworkSelect('depositNetwork','USDT')}<label class="wallet-field-label" for="depositExpectedAmount">Expected amount</label><input class="wallet-field" id="depositExpectedAmount" type="number" min="0" step="any" placeholder="0.00"><div class="wallet-address-placeholder"><span>DEPOSIT ADDRESS</span><strong>Not available yet</strong><small>Do not send funds to this platform.</small></div><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Deposit service unavailable</button>`],
    withdraw: ['Withdraw', `<p class="wallet-helper">Search the asset and choose its compatible destination network.</p><label class="wallet-field-label" for="withdrawAsset">Asset</label>${walletAssetPicker('withdrawAsset',assets)}<label class="wallet-field-label" for="withdrawNetwork">Network</label>${walletNetworkSelect('withdrawNetwork','USDT')}<label class="wallet-field-label" for="withdrawAddress">Destination address</label><input class="wallet-field" id="withdrawAddress" placeholder="Enter destination address"><label class="wallet-field-label" for="withdrawAmount">Amount</label><input class="wallet-field" id="withdrawAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Withdrawal service unavailable</button>`],
    convert: ['Convert', `<p class="wallet-helper">Review an asset conversion interface. Live conversion quotes and execution are not connected.</p><label class="wallet-field-label" for="convertFrom">From</label><select class="wallet-field" id="convertFrom"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="convertTo">To</label><select class="wallet-field" id="convertTo"><option>BTC</option><option>ETH</option><option>USDT</option></select><label class="wallet-field-label" for="convertAmount">Amount</label><input class="wallet-field" id="convertAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Conversion service unavailable</button>`],
    send: ['Send', `<p class="wallet-helper">Sending requires an authenticated transfer service, available funds and destination verification.</p><label class="wallet-field-label" for="sendAsset">Asset</label><select class="wallet-field" id="sendAsset"><option>USDT</option><option>BTC</option><option>ETH</option></select><label class="wallet-field-label" for="sendRecipient">Recipient BIBYT account or address</label><input class="wallet-field" id="sendRecipient" placeholder="Recipient"><label class="wallet-field-label" for="sendAmount">Amount</label><input class="wallet-field" id="sendAmount" type="number" min="0" step="any" placeholder="0.00"><button class="button button-primary wallet-submit" type="button" data-wallet-disabled>Send service unavailable</button>`]
  }
  root.querySelectorAll('[data-wallet-action]').forEach(button => button.addEventListener('click', () => {
    root.querySelectorAll('[data-wallet-action]').forEach(item => item.classList.toggle('active', item === button))
    const [label, markup] = actions[button.dataset.walletAction]
    title.textContent = label
    content.innerHTML = markup
  }))
  root.addEventListener('change',event=>{const input=event.target.closest('[data-wallet-asset-picker]');if(!input)return;const found=assets.find(([s,n])=>s.toLowerCase()===input.value.trim().toLowerCase()||n.toLowerCase()===input.value.trim().toLowerCase()||(s+' — '+n).toLowerCase()===input.value.trim().toLowerCase());const net=root.querySelector('#'+input.id.replace('Asset','Network'));if(!found){if(net)net.innerHTML='<option value="">Choose a listed asset first</option>';return;}input.value=found[0]+' — '+found[1];if(net)net.innerHTML=walletNetworkSelect(net.id,found[0]).slice(walletNetworkSelect(net.id,found[0]).indexOf('>')+1,walletNetworkSelect(net.id,found[0]).lastIndexOf('</select>'));});
  root.addEventListener('click', event => { if (event.target.closest('[data-wallet-disabled]')) notify('This wallet service is not active. No funds have been moved.') })
}
