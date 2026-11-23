import {
  createWalletRequest, listMyWalletRequests, createKycRequest, listMyKycRequests,
  listMySupportThreads, createSupportThread, sendSupportMessage, listSupportMessages,
  listMyNotifications, markNotificationRead, listAdminWalletRequests, reviewWalletRequest,
  listAdminKycRequests, reviewKycRequest, listAdminSupportThreads, setSupportThreadStatus,
  createNotification
} from './firestore.js'

let activeThreadId = null
let activeUserUid = null

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]))

const dateText = value => {
  try {
    const date = value?.toDate ? value.toDate() : value ? new Date(value) : null
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : 'Just now'
  } catch { return 'Just now' }
}

const statusPill = status => `<span class="account-status status-${esc(status || 'pending')}">${esc(status || 'pending')}</span>`

export function renderWalletWorkspace(data = {}) {
  const { user, wallet, walletRequests = [], kycRequests = [], supportThreads = [], notifications = [] } = data
  if (!user) return '<div class="workspace-panel"><h2>Sign in to access your wallet</h2><p>Your wallet and account records are private.</p></div>'
  const balance = wallet && Number.isFinite(Number(wallet.balanceUSDT))
    ? `$${Number(wallet.balanceUSDT).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : 'Not configured'
  return `
    <div class="account-summary-grid">
      <article class="account-panel account-balance"><span class="eyebrow">WALLET BALANCE</span><strong>${balance}</strong><p>${wallet ? 'Balance information from your wallet record.' : 'A wallet record has not been provisioned yet. No balance has been invented.'}</p></article>
      <article class="account-panel"><span class="eyebrow">WALLET ACTIVITY</span><strong>${walletRequests.length}</strong><p>Deposit and withdrawal requests</p></article>
      <article class="account-panel"><span class="eyebrow">ACCOUNT NOTIFICATIONS</span><strong>${notifications.filter(n => !n.read).length}</strong><p>Unread notifications</p></article>
    </div>
    <div class="account-columns">
      <section class="account-panel">
        <div class="account-panel-heading"><div><span class="eyebrow">WALLET SERVICES</span><h2>Deposit / withdrawal request</h2></div></div>
        <form id="walletRequestForm" class="account-form">
          <label>Request type<select name="type" class="trade-input"><option value="deposit">Deposit</option><option value="withdrawal">Withdrawal</option></select></label>
          <label>Amount (USDT)<input class="trade-input" name="amount" type="number" min="0.01" max="1000000" step="0.01" required placeholder="100.00"></label>
          <label>Asset<input class="trade-input" name="asset" value="USDT" maxlength="20"></label>
          <label>Network<input class="trade-input" name="network" maxlength="40" placeholder="e.g. TRC20 (optional)"></label>
          <label>Destination address (withdrawal)<input class="trade-input" name="destination" maxlength="256" placeholder="Optional; never enter a private key"></label>
          <label>Reference / transaction ID<input class="trade-input" name="reference" maxlength="256" placeholder="Optional reference"></label>
          <button class="button button-primary" type="submit">Submit request</button>
          <p class="account-note">Requests are recorded as pending for review. Submitting or approving a request does not transfer funds or change your balance.</p>
          <p class="account-feedback" id="walletRequestFeedback" role="status"></p>
        </form>
      </section>
      <section class="account-panel">
        <div class="account-panel-heading"><div><span class="eyebrow">REQUEST HISTORY</span><h2>Your wallet requests</h2></div></div>
        ${walletRequests.length ? `<div class="account-list">${walletRequests.map(item => `<article class="account-list-row"><div><strong>${esc(item.type)} · ${esc(item.asset || 'USDT')}</strong><small>${dateText(item.createdAt)} · ${esc(item.network || 'Network not specified')}</small></div><div class="account-list-end"><strong>${Number(item.amount || 0).toLocaleString()} USDT</strong>${statusPill(item.status)}</div></article>`).join('')}</div>` : '<p class="account-empty">No deposit or withdrawal requests yet.</p>'}
      </section>
    </div>
    <div class="account-columns">
      <section class="account-panel">
        <div class="account-panel-heading"><div><span class="eyebrow">IDENTITY CHECK</span><h2>KYC request status</h2></div><button class="button button-outline" id="createKycRequest" type="button">Start verification request</button></div>
        <p class="account-note">This records a verification request only. Do not upload identity documents or sensitive personal information to this basic workflow.</p>
        ${kycRequests.length ? `<div class="account-list">${kycRequests.map(item => `<article class="account-list-row"><div><strong>Verification request</strong><small>${dateText(item.createdAt)}</small></div>${statusPill(item.status)}</article>`).join('')}</div>` : '<p class="account-empty">No verification requests yet.</p>'}
        <p class="account-feedback" id="kycFeedback" role="status"></p>
      </section>
      <section class="account-panel">
        <div class="account-panel-heading"><div><span class="eyebrow">INBOX</span><h2>Notifications</h2></div></div>
        ${notifications.length ? `<div class="account-list">${notifications.map(item => `<article class="account-list-row"><div><strong>${esc(item.title)}</strong><small>${esc(item.body)} · ${dateText(item.createdAt)}</small></div>${item.read ? statusPill('read') : `<button class="button button-outline" data-mark-notification="${esc(item.id)}" type="button">Mark read</button>`}</article>`).join('')}</div>` : '<p class="account-empty">No notifications yet.</p>'}
      </section>
    </div>
    <section class="account-panel account-support-history">
      <div class="account-panel-heading"><div><span class="eyebrow">CUSTOMER SUPPORT</span><h2>Your conversations</h2></div><button class="button button-outline" id="newSupportConversation" type="button">New conversation</button></div>
      ${supportThreads.length ? `<div class="account-list">${supportThreads.map(item => `<article class="account-list-row"><div><strong>${esc(item.subject || 'Customer support')}</strong><small>${dateText(item.updatedAt || item.createdAt)}</small></div><div class="account-list-end">${statusPill(item.status)}<button class="button button-outline" data-open-support-thread="${esc(item.id)}" type="button">Open</button></div></article>`).join('')}</div>` : '<p class="account-empty">No support conversations yet. Use the support button to contact the team.</p>'}
    </section>`
}

export function renderAdminWorkspace(data = {}) {
  const { walletRequests = [], kycRequests = [], supportThreads = [] } = data
  const walletRows = walletRequests.map(item => `<article class="account-list-row"><div><strong>${esc(item.type)} · ${Number(item.amount || 0).toLocaleString()} ${esc(item.asset || 'USDT')}</strong><small>UID: ${esc(item.uid)} · ${dateText(item.createdAt)}</small><small>${esc(item.network || '')} ${esc(item.destination || '')}</small></div><div class="account-list-end">${statusPill(item.status)}${item.status === 'pending' ? `<button class="button button-primary" data-review-wallet="${esc(item.id)}" data-review-status="approved">Approve request</button><button class="button button-outline" data-review-wallet="${esc(item.id)}" data-review-status="rejected">Reject</button>` : ''}</div></article>`).join('')
  const kycRows = kycRequests.map(item => `<article class="account-list-row"><div><strong>KYC request</strong><small>UID: ${esc(item.uid)} · ${dateText(item.createdAt)}</small></div><div class="account-list-end">${statusPill(item.status)}${item.status === 'pending' ? `<button class="button button-primary" data-review-kyc="${esc(item.id)}" data-review-status="approved">Approve</button><button class="button button-outline" data-review-kyc="${esc(item.id)}" data-review-status="rejected">Reject</button>` : ''}</div></article>`).join('')
  const supportRows = supportThreads.map(item => `<article class="account-list-row"><div><strong>${esc(item.subject || 'Customer support')}</strong><small>UID: ${esc(item.uid)} · ${dateText(item.updatedAt || item.createdAt)}</small></div><div class="account-list-end">${statusPill(item.status)}<button class="button button-outline" data-admin-open-thread="${esc(item.id)}">Open conversation</button>${item.status !== 'closed' ? `<button class="button button-outline" data-close-thread="${esc(item.id)}">Close</button>` : ''}</div></article>`).join('')
  return `
    <div class="account-summary-grid">
      <article class="account-panel"><span class="eyebrow">WALLET REQUESTS</span><strong>${walletRequests.filter(x => x.status === 'pending').length}</strong><p>Pending review</p></article>
      <article class="account-panel"><span class="eyebrow">KYC REQUESTS</span><strong>${kycRequests.filter(x => x.status === 'pending').length}</strong><p>Pending review</p></article>
      <article class="account-panel"><span class="eyebrow">SUPPORT THREADS</span><strong>${supportThreads.filter(x => x.status !== 'closed').length}</strong><p>Open conversations</p></article>
    </div>
    <section class="account-panel"><div class="account-panel-heading"><div><span class="eyebrow">ADMINISTRATION</span><h2>Deposit and withdrawal requests</h2></div></div>${walletRows ? `<div class="account-list">${walletRows}</div>` : '<p class="account-empty">No wallet requests yet.</p>'}</section>
    <section class="account-panel"><div class="account-panel-heading"><div><span class="eyebrow">IDENTITY WORKFLOW</span><h2>KYC request metadata</h2></div></div><p class="account-note">This screen handles request statuses only; it does not collect or store identity documents.</p>${kycRows ? `<div class="account-list">${kycRows}</div>` : '<p class="account-empty">No KYC requests yet.</p>'}</section>
    <section class="account-panel"><div class="account-panel-heading"><div><span class="eyebrow">CUSTOMER CARE</span><h2>Support conversations</h2></div></div>${supportRows ? `<div class="account-list">${supportRows}</div>` : '<p class="account-empty">No support conversations yet.</p>'}</section>
    <section class="account-panel"><div class="account-panel-heading"><div><span class="eyebrow">CUSTOMER MESSAGING</span><h2>Send a notification</h2></div></div><form id="adminNotificationForm" class="account-form"><label>Recipient Firebase UID<input class="trade-input" name="uid" required placeholder="User UID"></label><label>Title<input class="trade-input" name="title" maxlength="120" required></label><label>Message<textarea class="trade-input" name="body" maxlength="2000" required rows="3"></textarea></label><button class="button button-primary">Send notification</button><p class="account-feedback" id="adminNotificationFeedback" role="status"></p></form></section>
    <p class="account-feedback" id="adminFeedback" role="status"></p>`
}

export function bindAccountWorkspace({ user, walletRequests = [], kycRequests = [], onRefresh = () => {}, toast = () => {} } = {}) {
  if (user && activeUserUid !== user.uid) { activeUserUid = user.uid; activeThreadId = null }
  document.querySelector('#walletRequestForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const feedback = document.querySelector('#walletRequestFeedback')
    const button = form.querySelector('button[type="submit"]')
    button.disabled = true
    try {
      await createWalletRequest({
        type: data.get('type'), amount: data.get('amount'), asset: data.get('asset'),
        network: data.get('network'), destination: data.get('destination'), reference: data.get('reference')
      })
      form.reset()
      feedback.textContent = 'Your request was submitted and is pending review.'
      await onRefresh()
    } catch (error) { feedback.textContent = error.message || 'Could not submit the request.' }
    finally { button.disabled = false }
  })
  document.querySelector('#createKycRequest')?.addEventListener('click', async event => {
    const button = event.currentTarget
    const feedback = document.querySelector('#kycFeedback')
    button.disabled = true
    try { await createKycRequest(); feedback.textContent = 'Your verification request was created.'; await onRefresh() }
    catch (error) { feedback.textContent = error.message || 'Could not create the request.' }
    finally { button.disabled = false }
  })
  document.querySelectorAll('[data-mark-notification]').forEach(button => button.addEventListener('click', async () => {
    try { await markNotificationRead(button.dataset.markNotification); await onRefresh() }
    catch (error) { toast(error.message || 'Could not update notification.') }
  }))
  document.querySelector('#newSupportConversation')?.addEventListener('click', async () => {
    try {
      activeThreadId = await createSupportThread('Customer support')
      await onRefresh()
      await openSupportThread(activeThreadId, toast, user?.uid)
    } catch (error) { toast(error.message || 'Could not create support conversation.') }
  })
  document.querySelectorAll('[data-open-support-thread]').forEach(button => button.addEventListener('click', () => openSupportThread(button.dataset.openSupportThread, toast, user?.uid)))
  document.querySelectorAll('[data-review-wallet]').forEach(button => button.addEventListener('click', async () => {
    button.disabled = true
    const id = button.dataset.reviewWallet, status = button.dataset.reviewStatus
    try {
      await reviewWalletRequest(id, status)
      const request = walletRequests.find(item => item.id === id)
      if (request?.uid) await createNotification({ uid: request.uid, title: 'Wallet request reviewed', body: `Your ${request.type} request has been ${status}.` })
      toast(`Wallet request ${status}.`)
      await onRefresh()
    } catch (error) { toast(error.message || 'Could not review wallet request.') }
    finally { button.disabled = false }
  }))
  document.querySelectorAll('[data-review-kyc]').forEach(button => button.addEventListener('click', async () => {
    button.disabled = true
    const id = button.dataset.reviewKyc, status = button.dataset.reviewStatus
    try {
      await reviewKycRequest(id, status)
      const request = kycRequests.find(item => item.id === id)
      if (request?.uid) await createNotification({ uid: request.uid, title: 'KYC request reviewed', body: `Your verification request has been ${status}.` })
      toast(`KYC request ${status}.`)
      await onRefresh()
    } catch (error) { toast(error.message || 'Could not review KYC request.') }
    finally { button.disabled = false }
  }))
  document.querySelectorAll('[data-close-thread]').forEach(button => button.addEventListener('click', async () => {
    button.disabled = true
    try { await setSupportThreadStatus(button.dataset.closeThread, 'closed'); toast('Support conversation closed.'); await onRefresh() }
    catch (error) { toast(error.message || 'Could not close conversation.') }
    finally { button.disabled = false }
  }))
  document.querySelectorAll('[data-admin-open-thread]').forEach(button => button.addEventListener('click', () => openSupportThread(button.dataset.adminOpenThread, toast, user?.uid)))
  document.querySelector('#adminNotificationForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form)
    const feedback = document.querySelector('#adminNotificationFeedback')
    const button = form.querySelector('button')
    button.disabled = true
    try {
      await createNotification({ uid: data.get('uid'), title: data.get('title'), body: data.get('body') })
      form.reset()
      feedback.textContent = 'Notification sent.'
    } catch (error) { feedback.textContent = error.message || 'Could not send notification.' }
    finally { button.disabled = false }
  })
  document.querySelector('#supportForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const input = document.querySelector('#supportInput')
    const message = input?.value.trim()
    if (!message) return
    if (!user) { toast('Please sign in to send a private support message.'); return }
    const chat = document.querySelector('#supportChat')
    try {
      if (!activeThreadId) activeThreadId = await createSupportThread('Customer support')
      await sendSupportMessage(activeThreadId, message)
      input.value = ''
      await appendSupportMessage(chat, message, true)
      const note = document.createElement('p')
      note.className = 'bot-message'
      note.textContent = 'Your message has been saved to your support conversation. A support agent can reply there.'
      chat?.append(note)
      if (chat) chat.scrollTop = chat.scrollHeight
      await onRefresh()
    } catch (error) { toast(error.message || 'Could not send support message.') }
  })
}

export function bindSupportPanel({ user, toast = () => {} } = {}) {
  if (!user) { activeThreadId = null; activeUserUid = null }
  else if (activeUserUid !== user.uid) { activeUserUid = user.uid; activeThreadId = null }
}

async function appendSupportMessage(chat, text, own = false) {
  if (!chat) return
  const node = document.createElement('p')
  node.className = own ? 'bot-message account-own-message' : 'bot-message'
  node.textContent = text
  chat.append(node)
  chat.scrollTop = chat.scrollHeight
}

async function openSupportThread(threadId, toast = () => {}, currentUid = '') {
  try {
    activeThreadId = threadId
    const messages = await listSupportMessages(threadId)
    const chat = document.querySelector('#supportChat')
    if (chat) {
      chat.innerHTML = '<p class="bot-message">Conversation history</p>'
      for (const message of messages) await appendSupportMessage(chat, message.text, message.uid === currentUid)
    }
    document.querySelector('#supportPanel')?.classList.add('open')
  } catch (error) { toast(error.message || 'Could not open support conversation.') }
}
