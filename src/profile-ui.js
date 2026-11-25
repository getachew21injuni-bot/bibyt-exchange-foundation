import { updateMyProfile, updateMyPreferences } from './firestore.js'
import { changeMyPassword } from './auth.js'
import { getApp } from 'firebase/app'
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage'

const storage = getStorage(getApp())
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const defaults = {
  notifications: { admin: true, walletDeposit: true, walletWithdraw: true, marketBullish: false, marketBearish: false, security: true },
  privacy: { showProfile: false, hideBalances: true, showActivity: false },
  general: { currency: 'USD', language: 'en' },
  financial: { defaultAsset: 'USDT' }
}

export function renderProfileWorkspace({ user, profile = {} } = {}) {
  if (!user) return '<section class="account-panel"><h2>Sign in to manage your profile</h2></section>'
  const p = { ...defaults, ...(profile.preferences || {}) }
  for (const key of Object.keys(defaults)) p[key] = { ...defaults[key], ...(profile.preferences?.[key] || {}) }
  const checked = value => value ? 'checked' : ''
  const photo = profile.photoURL || user.photoURL || ''
  return `
  <div class="profile-layout profile-layout-full">
    <section class="account-panel profile-identity">
      <div class="account-panel-heading"><div><span class="eyebrow">YOUR ACCOUNT</span><h2>Personal information</h2></div></div>
      <div class="profile-photo-editor">
        <img id="profilePhotoPreview" src="${esc(photo)}" alt="Profile picture" ${photo ? '' : 'hidden'}>
        <div id="profilePhotoFallback" class="profile-photo-fallback" ${photo ? 'hidden' : ''}>${esc((profile.displayName || user.displayName || user.email || 'B').slice(0,1).toUpperCase())}</div>
        <div class="profile-photo-actions"><strong>Profile picture</strong><small>Choose a JPG, PNG or WebP image up to 5 MB.</small><label class="button button-outline profile-upload-button" for="profilePhotoFile">Upload photo</label><input id="profilePhotoFile" type="file" accept="image/png,image/jpeg,image/webp" hidden><button id="removeProfilePhoto" class="text-link" type="button">Remove photo</button><p class="account-feedback" id="profilePhotoFeedback" role="status"></p></div>
      </div>
      <form id="profileDetailsForm" class="account-form">
        <label>Display name<input class="trade-input" name="displayName" maxlength="80" required value="${esc(profile.displayName || user.displayName || '')}"></label>
        <label>Phone number (optional)<input class="trade-input" name="phone" type="tel" maxlength="30" value="${esc(profile.phone || '')}"></label>
        <label>Email address<input class="trade-input" value="${esc(user.email || '')}" disabled></label>
        <button class="button button-primary" type="submit">Save personal information</button>
        <p class="account-feedback" id="profileDetailsFeedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">PRIVACY & VISIBILITY</span><h2>Privacy controls</h2></div></div>
      <form id="profilePreferencesForm" class="account-form">
        <label class="profile-toggle"><span><strong>Public profile visibility</strong><small>Keep this off to keep profile details private. Public profile pages are not enabled.</small></span><input type="checkbox" name="showProfile" ${checked(p.privacy.showProfile)}></label>
        <label class="profile-toggle"><span><strong>Keep wallet balances private</strong><small>Recommended. Do not display balances on public-facing profile areas.</small></span><input type="checkbox" name="hideBalances" ${checked(p.privacy.hideBalances)}></label>
        <label class="profile-toggle"><span><strong>Hide personal activity</strong><small>Keep account activity private from public profile views.</small></span><input type="checkbox" name="showActivity" ${checked(p.privacy.showActivity)}></label>
        <div class="account-panel-heading"><div><span class="eyebrow">NOTIFICATION CENTRE</span><h2>Choose what reaches you</h2></div></div>
        <label class="profile-toggle"><span><strong>Admin announcements</strong><small>Important notices and messages from BIBYT administrators.</small></span><input type="checkbox" name="notifyAdmin" ${checked(p.notifications.admin)}></label>
        <label class="profile-toggle"><span><strong>Deposit updates</strong><small>When a deposit request changes status.</small></span><input type="checkbox" name="notifyDeposit" ${checked(p.notifications.walletDeposit)}></label>
        <label class="profile-toggle"><span><strong>Withdrawal updates</strong><small>When a withdrawal request changes status.</small></span><input type="checkbox" name="notifyWithdraw" ${checked(p.notifications.walletWithdraw)}></label>
        <label class="profile-toggle"><span><strong>Bullish market alerts</strong><small>Positive market-movement alerts when a verified alert feed is connected.</small></span><input type="checkbox" name="notifyBullish" ${checked(p.notifications.marketBullish)}></label>
        <label class="profile-toggle"><span><strong>Bearish market alerts</strong><small>Negative market-movement alerts when a verified alert feed is connected.</small></span><input type="checkbox" name="notifyBearish" ${checked(p.notifications.marketBearish)}></label>
        <label class="profile-toggle"><span><strong>Account security notices</strong><small>Important sign-in and security notices.</small></span><input type="checkbox" name="notifySecurity" ${checked(p.notifications.security)}></label>
        <div class="account-panel-heading"><div><span class="eyebrow">GENERAL SETTINGS</span><h2>App preferences</h2></div></div>
        <label>Preferred display currency<select class="trade-input" name="currency"><option value="USD" ${p.general.currency==='USD'?'selected':''}>USD</option><option value="EUR" ${p.general.currency==='EUR'?'selected':''}>EUR</option><option value="GBP" ${p.general.currency==='GBP'?'selected':''}>GBP</option></select></label>
        <label>Language<select class="trade-input" name="language"><option value="en" ${p.general.language==='en'?'selected':''}>English</option></select></label>
        <div class="account-panel-heading"><div><span class="eyebrow">FINANCIAL PREFERENCES</span><h2>Default asset</h2></div></div>
        <label>Preferred account asset<select class="trade-input" name="defaultAsset"><option value="USDT" ${p.financial.defaultAsset==='USDT'?'selected':''}>USDT</option><option value="BTC" ${p.financial.defaultAsset==='BTC'?'selected':''}>BTC</option><option value="ETH" ${p.financial.defaultAsset==='ETH'?'selected':''}>ETH</option><option value="BNB" ${p.financial.defaultAsset==='BNB'?'selected':''}>BNB</option><option value="XAU" ${p.financial.defaultAsset==='XAU'?'selected':''}>Gold (XAU)</option></select></label>
        <button class="button button-primary" type="submit">Save privacy and preferences</button>
        <p class="account-feedback" id="profilePreferencesFeedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">PASSWORD & SIGN-IN</span><h2>Change password</h2></div></div>
      <form id="profilePasswordForm" class="account-form">
        <label>Current password<input class="trade-input" name="currentPassword" type="password" autocomplete="current-password" required></label>
        <label>New password<input class="trade-input" name="newPassword" type="password" minlength="8" autocomplete="new-password" required></label>
        <label>Confirm new password<input class="trade-input" name="confirmPassword" type="password" minlength="8" autocomplete="new-password" required></label>
        <button class="button button-primary" type="submit">Update password</button>
        <p class="account-note">Your current password is re-verified before the change is accepted.</p>
        <p class="account-feedback" id="profilePasswordFeedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">DEVICE SECURITY</span><h2>Passkeys & biometrics</h2></div><span class="account-status status-pending">Not connected</span></div>
      <div class="profile-security-info"><strong>Use your device's fingerprint, face or screen lock</strong><p>Passkeys can make sign-in easier without storing biometric data in BIBYT. Secure passkey enrollment needs server-side challenge verification and is not enabled in this version.</p><button id="checkBiometricSupport" class="button button-outline" type="button">Check device support</button><p class="account-feedback" id="biometricFeedback" role="status"></p></div>
      <div class="account-note">BIBYT cannot read or store your fingerprint or face data. Do not treat this device check as an enabled biometric login.</div>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">ACCOUNT INFORMATION</span><h2>Account details</h2></div></div>
      <div class="metric-line"><span>Account email</span><strong>${esc(user.email || 'Not available')}</strong></div>
      <div class="metric-line"><span>Account ID</span><strong class="profile-uid">${esc(user.uid)}</strong></div>
      <div class="metric-line"><span>Email verification</span><strong>${user.emailVerified ? 'Verified' : 'Not verified'}</strong></div>
      <div class="account-note">Your account ID is private. Never share it with people claiming they can recover funds or unlock your wallet.</div>
    </section>
  </div>`
}

export function bindProfileWorkspace({ onSaved = () => {} } = {}) {
  const photoInput = document.querySelector('#profilePhotoFile')
  photoInput?.addEventListener('change', async event => {
    const file = event.target.files?.[0]
    if (!file) return
    const feedback = document.querySelector('#profilePhotoFeedback')
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      feedback.textContent = 'Choose a JPG, PNG or WebP image no larger than 5 MB.'
      event.target.value = ''
      return
    }
    const preview = document.querySelector('#profilePhotoPreview')
    const fallback = document.querySelector('#profilePhotoFallback')
    const localUrl = URL.createObjectURL(file)
    preview.src = localUrl; preview.hidden = false; fallback.hidden = true
    const button = document.querySelector('.profile-upload-button')
    if (button) { button.textContent = 'Uploading…'; button.setAttribute('aria-disabled','true') }
    try {
      const user = (await import('./auth.js')).auth.currentUser
      if (!user) throw new Error('Please sign in again.')
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'profile-image'
      const imageRef = ref(storage, `profileImages/${user.uid}/${Date.now()}-${safeName}`)
      await uploadBytes(imageRef, file, { contentType: file.type })
      const photoURL = await getDownloadURL(imageRef)
      const name = document.querySelector('#profileDetailsForm [name="displayName"]')?.value || user.displayName || 'BIBYT User'
      const phone = document.querySelector('#profileDetailsForm [name="phone"]')?.value || ''
      await updateMyProfile({ displayName: name, photoURL, phone })
      feedback.textContent = 'Profile picture uploaded and saved.'
      await onSaved()
    } catch (error) {
      preview.hidden = true; fallback.hidden = false
      feedback.textContent = error.message || 'Could not upload the profile picture.'
    } finally {
      URL.revokeObjectURL(localUrl)
      if (button) { button.textContent = 'Upload photo'; button.removeAttribute('aria-disabled') }
      event.target.value = ''
    }
  })
  document.querySelector('#removeProfilePhoto')?.addEventListener('click', async () => {
    const feedback = document.querySelector('#profilePhotoFeedback')
    try {
      const form = document.querySelector('#profileDetailsForm')
      const data = new FormData(form)
      await updateMyProfile({ displayName: data.get('displayName'), phone: data.get('phone'), photoURL: '' })
      feedback.textContent = 'Profile picture removed.'
      await onSaved()
    } catch (error) { feedback.textContent = error.message || 'Could not remove the profile picture.' }
  })
  document.querySelector('#profileDetailsForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form), feedback = document.querySelector('#profileDetailsFeedback')
    const button = form.querySelector('button[type="submit"]'); button.disabled = true
    try {
      await updateMyProfile({ displayName: data.get('displayName'), phone: data.get('phone') })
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
        privacy: { showProfile: data.has('showProfile'), hideBalances: data.has('hideBalances'), showActivity: data.has('showActivity') },
        notifications: { admin: data.has('notifyAdmin'), walletDeposit: data.has('notifyDeposit'), walletWithdraw: data.has('notifyWithdraw'), marketBullish: data.has('notifyBullish'), marketBearish: data.has('notifyBearish'), security: data.has('notifySecurity') },
        general: { currency: data.get('currency'), language: data.get('language') },
        financial: { defaultAsset: data.get('defaultAsset') }
      })
      feedback.textContent = 'Privacy and preferences saved.'; await onSaved()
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
  document.querySelector('#checkBiometricSupport')?.addEventListener('click', () => {
    const feedback = document.querySelector('#biometricFeedback')
    if (!window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials) {
      feedback.textContent = 'This browser or connection does not support secure passkeys. Use the latest browser over HTTPS.'
      return
    }
    feedback.textContent = 'This device supports the WebAuthn passkey standard. BIBYT still needs server-side verification before fingerprint or face sign-in can be activated.'
  })
}
