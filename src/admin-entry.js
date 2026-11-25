import './style.css'
import { readyAuth, watchAuth, loginWithEmail, logoutUser } from './auth.js'
import { renderAdminView, bindAdminEvents } from './admin-ui.js'

const root = document.querySelector('#admin-root')
const API = 'https://bibyt-admin-api.getachew21-inj-uni.workers.dev'
let activeUser = null
let viewVersion = 0
let toastTimer

function notify(message) {
  let toast = document.querySelector('#adminToast')
  if (!toast) {
    toast = document.createElement('div')
    toast.id = 'adminToast'
    toast.className = 'admin-standalone-toast'
    root.append(toast)
  }
  toast.textContent = message
  toast.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200)
}

function renderLogin(message = '') {
  root.innerHTML = `
    <main class="admin-login-shell">
      <section class="admin-login-card">
        <div class="admin-login-mark">B</div>
        <span class="eyebrow">PRIVATE ADMINISTRATOR ACCESS</span>
        <h1>BIBYT Administration</h1>
        <p>Sign in with the authorized administrator account. Customer accounts cannot access this workspace.</p>
        <form id="adminLoginForm">
          <label for="adminEmail">Administrator email</label>
          <input id="adminEmail" type="email" autocomplete="username" required placeholder="Administrator email" />
          <label for="adminPassword">Password</label>
          <input id="adminPassword" type="password" autocomplete="current-password" required placeholder="Password" />
          <p class="admin-login-error" id="adminLoginError" role="alert">${message}</p>
          <button class="button button-primary admin-login-submit" id="adminLoginSubmit" type="submit">Sign in securely</button>
        </form>
        <a class="admin-return-link" href="/">← Return to BIBYT</a>
        <small>Administrator permissions are verified by the BIBYT server after Firebase sign-in.</small>
      </section>
    </main>`
  root.querySelector('#adminLoginForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const email = root.querySelector('#adminEmail').value.trim()
    const password = root.querySelector('#adminPassword').value
    const button = root.querySelector('#adminLoginSubmit')
    const error = root.querySelector('#adminLoginError')
    button.disabled = true
    button.textContent = 'Checking account…'
    error.textContent = ''
    try {
      await readyAuth
      await loginWithEmail(email, password)
    } catch (err) {
      error.textContent = authMessage(err)
    } finally {
      if (button.isConnected) {
        button.disabled = false
        button.textContent = 'Sign in securely'
      }
    }
  })
}

function authMessage(error) {
  const code = error?.code || ''
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) return 'Email or password is incorrect.'
  if (code.includes('too-many-requests')) return 'Too many attempts. Wait a moment and try again.'
  if (code.includes('network-request-failed')) return 'Could not reach Firebase Authentication. Check your connection and retry.'
  return error?.message || 'Sign-in failed. Please try again.'
}

async function verifyAdmin(user) {
  const token = await user.getIdToken(true)
  const response = await fetch(API + '/admin/me', {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store'
  })
  let result = {}
  try { result = await response.json() } catch {}
  if (!response.ok || result.success !== true || result.admin !== true || result.uid !== user.uid) {
    throw new Error(result.error || 'Administrator access denied. This account is not authorized.')
  }
  if (result.claimUpdated) await user.getIdToken(true)
}

function renderDashboard(user, tab = 'overview') {
  root.innerHTML = `
    <div class="admin-standalone-shell">
      <header class="admin-standalone-topbar">
        <a href="/" class="admin-standalone-brand"><span class="brand-mark">B</span><span>BIBYT <small>ADMIN</small></span></a>
        <div class="admin-standalone-account"><span>${user.email || 'Authorized administrator'}</span><button type="button" class="button button-quiet" id="adminLogout">Log out</button></div>
      </header>
      <main class="admin-standalone-main" id="adminWorkspace">${renderAdminView(user, tab)}</main>
    </div>`
  const workspace = root.querySelector('#adminWorkspace')
  bindAdminEvents(workspace, nextTab => renderDashboard(user, nextTab), () => user.getIdToken(true), notify)
  root.querySelector('#adminLogout')?.addEventListener('click', async () => {
    await logoutUser()
    renderLogin()
  })
}

readyAuth.then(() => watchAuth(async user => {
  const version = ++viewVersion
  activeUser = user
  if (!user) {
    renderLogin()
    return
  }
  root.innerHTML = '<div class="admin-standalone-loading">Verifying administrator permissions…</div>'
  try {
    await verifyAdmin(user)
    if (version !== viewVersion || activeUser?.uid !== user.uid) return
    renderDashboard(user)
  } catch (error) {
    if (version !== viewVersion || activeUser?.uid !== user.uid) return
    const message = String(error.message || 'This account is not authorized for the administrator workspace.')
      .replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
    root.innerHTML = `
      <main class="admin-login-shell">
        <section class="admin-login-card">
          <div class="admin-login-mark">B</div>
          <span class="eyebrow">ACCESS RESTRICTED</span>
          <h1>Administrator access denied</h1>
          <p>${message}</p>
          <button class="button button-primary admin-login-submit" id="adminSignOut" type="button">Sign out</button>
          <a class="admin-return-link" href="/">Return to BIBYT</a>
        </section>
      </main>`
    root.querySelector('#adminSignOut')?.addEventListener('click', async () => {
      await logoutUser()
      renderLogin()
    })
  }
})).catch(() => renderLogin('Firebase Authentication is unavailable. Reload this page and try again.'))
