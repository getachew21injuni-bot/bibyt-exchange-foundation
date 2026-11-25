import { updateMyProfile, updateMyPreferences } from './firestore.js'
import { changeMyPassword } from './auth.js'

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const defaults = { notifications: { admin: true, wallet: true, market: false }, privacy: { showProfile: false }, general: { currency: 'USD', language: 'en' }, financial: { defaultAsset: 'USDT' } }

export function renderProfileWorkspace({ user, profile = {} } = {}) {
  if (!user) return '<section class="account-panel"><h2>Sign in to manage your profile</h2></section>'
  const p = { ...defaults, ...(profile.preferences || {}) }
  for (const key of Object.keys(defaults)) p[key] = { ...defaults[key], ...(profile.preferences?.[key] || {}) }
  const checked = value => value ? 'checked' : ''
  return `
  <div class="profile-layout">
    <section class="account-panel profile-identity">
      <div class="account-panel-heading"><div><span class="eyebrow">YOUR ACCOUNT</span><h2>Personal information</h2></div></div>
      <form id="profileDetailsForm" class="account-form">
        <label>Display name<input class="trade-input" name="displayName" maxlength="80" required value="${esc(profile.displayName || user.displayName || '')}"></label>
        <label>Profile picture URL<input class="trade-input" name="photoURL" type="url" maxlength="1000" placeholder="https://..." value="${esc(profile.photoURL || user.photoURL || '')}"></label>
        <label>Phone number (optional)<input class="trade-input" name="phone" type="tel" maxlength="30" value="${esc(profile.phone || '')}"></label>
        <label>Email address<input class="trade-input" value="${esc(user.email || '')}" disabled></label>
        <button class="button button-primary" type="submit">Save personal information</button>
        <p class="account-feedback" id="profileDetailsFeedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">PRIVACY</span><h2>Privacy preferences</h2></div></div>
      <form id="profilePreferencesForm" class="account-form">
        <label class="profile-toggle"><span>Show my profile publicly</span><input type="checkbox" name="showProfile" ${checked(p.privacy.showProfile)}></label>
        <div class="account-note">This preference is saved to your account. Public profile pages are not enabled yet.</div>
        <div class="account-panel-heading"><div><span class="eyebrow">NOTIFICATIONS</span><h2>Notification preferences</h2></div></div>
        <label class="profile-toggle"><span>Admin announcements</span><input type="checkbox" name="notifyAdmin" ${checked(p.notifications.admin)}></label>
        <label class="profile-toggle"><span>Deposit and withdrawal updates</span><input type="checkbox" name="notifyWallet" ${checked(p.notifications.wallet)}></label>
        <label class="profile-toggle"><span>Market movement alerts</span><input type="checkbox" name="notifyMarket" ${checked(p.notifications.market)}></label>
        <div class="account-note">Preferences control future notification delivery; market alerts are not generated until a verified alert feed is configured.</div>
        <div class="account-panel-heading"><div><span class="eyebrow">GENERAL SETTINGS</span><h2>Display preferences</h2></div></div>
        <label>Preferred currency<select class="trade-input" name="currency"><option value="USD" ${p.general.currency==='USD'?'selected':''}>USD</option><option value="EUR" ${p.general.currency==='EUR'?'selected':''}>EUR</option><option value="GBP" ${p.general.currency==='GBP'?'selected':''}>GBP</option></select></label>
        <label>Language<select class="trade-input" name="language"><option value="en" ${p.general.language==='en'?'selected':''}>English</option></select></label>
        <div class="account-panel-heading"><div><span class="eyebrow">FINANCIAL SETTINGS</span><h2>Preferred asset</h2></div></div>
        <label>Default asset<select class="trade-input" name="defaultAsset"><option value="USDT" ${p.financial.defaultAsset==='USDT'?'selected':''}>USDT</option><option value="BTC" ${p.financial.defaultAsset==='BTC'?'selected':''}>BTC</option><option value="ETH" ${p.financial.defaultAsset==='ETH'?'selected':''}>ETH</option><option value="BNB" ${p.financial.defaultAsset==='BNB'?'selected':''}>BNB</option><option value="XAU" ${p.financial.defaultAsset==='XAU'?'selected':''}>XAU</option></select></label>
        <button class="button button-primary" type="submit">Save preferences</button>
        <p class="account-feedback" id="profilePreferencesFeedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">SECURITY</span><h2>Change password</h2></div></div>
      <form id="profilePasswordForm" class="account-form">
        <label>Current password<input class="trade-input" name="currentPassword" type="password" autocomplete="current-password" required></label>
        <label>New password<input class="trade-input" name="newPassword" type="password" minlength="8" autocomplete="new-password" required></label>
        <label>Confirm new password<input class="trade-input" name="confirmPassword" type="password" minlength="8" autocomplete="new-password" required></label>
        <button class="button button-primary" type="submit">Update password</button>
        <p class="account-note">For account safety, Firebase will verify your current password before changing it.</p>
        <p class="account-feedback" id="profilePasswordFeedback" role="status"></p>
      </form>
    </section>
  </div>`
}

export function bindProfileWorkspace({ onSaved = () => {} } = {}) {
  document.querySelector('#profileDetailsForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form), feedback = document.querySelector('#profileDetailsFeedback')
    const button = form.querySelector('button[type="submit"]'); button.disabled = true
    try {
      await updateMyProfile({ displayName: data.get('displayName'), photoURL: data.get('photoURL'), phone: data.get('phone') })
      feedback.textContent = 'Personal information saved.'; await onSaved()
    } catch (error) { feedback.textContent = error.message || 'Could not save profile.' }
    finally { button.disabled = false }
  })
  document.querySelector('#profilePreferencesForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form), feedback = document.querySelector('#profilePreferencesFeedback')
    const button = form.querySelector('button[type="submit"]'); button.disabled = true
    try {
      await updateMyPreferences({
        privacy: { showProfile: data.has('showProfile') },
        notifications: { admin: data.has('notifyAdmin'), wallet: data.has('notifyWallet'), market: data.has('notifyMarket') },
        general: { currency: data.get('currency'), language: data.get('language') },
        financial: { defaultAsset: data.get('defaultAsset') }
      })
      feedback.textContent = 'Preferences saved.'; await onSaved()
    } catch (error) { feedback.textContent = error.message || 'Could not save preferences.' }
    finally { button.disabled = false }
  })
  document.querySelector('#profilePasswordForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form), feedback = document.querySelector('#profilePasswordFeedback')
    const button = form.querySelector('button[type="submit"]'); button.disabled = true
    try {
      if (data.get('newPassword') !== data.get('confirmPassword')) throw new Error('The new passwords do not match.')
      await changeMyPassword(data.get('currentPassword'), data.get('newPassword'))
      form.reset(); feedback.textContent = 'Password updated successfully.'
    } catch (error) { feedback.textContent = error.message || 'Could not update password.' }
    finally { button.disabled = false }
  })
}
