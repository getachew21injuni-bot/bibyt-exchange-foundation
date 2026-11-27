import './style.css'
import { auth } from './auth.js'
import { getApp } from 'firebase/app'
import { getFirestore, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage'
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth'

const db = getFirestore(getApp())
const storage = getStorage(getApp())
const defaults = {
  privacy: { showProfile: false, hideBalances: true, showActivity: false },
  notifications: { admin: true, walletDeposit: true, walletWithdraw: true, marketBullish: false, marketBearish: false, security: true },
  general: { currency: 'USD', language: 'en' },
  financial: { defaultAsset: 'USDT' }
}
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const userRef = () => { if (!auth.currentUser) throw new Error('Please sign in again.'); return doc(db, 'users', auth.currentUser.uid) }

export async function loadMyProfile() {
  const user = auth.currentUser
  if (!user) return null
  const ref = doc(db, 'users', user.uid)
  const snap = await getDoc(ref)
  if (snap.exists()) return { ...snap.data(), id: snap.id }
  const profile = { displayName: user.displayName || user.email?.split('@')[0] || 'BIBYT User', photoURL: user.photoURL || '', phone: '', createdAt: new Date().toISOString(), preferences: defaults }
  await setDoc(ref, profile)
  return { ...profile, id: user.uid }
}

export function renderProfileWorkspace({ user, profile = {} } = {}) {
  if (!user) return '<div class="account-panel"><h2>Sign in to manage your profile</h2></div>'
  const pref = { ...defaults, ...(profile.preferences || {}) }
  for (const key of Object.keys(defaults)) pref[key] = { ...defaults[key], ...(profile.preferences?.[key] || {}) }
  const on = value => value ? 'checked' : ''
  const photo = profile.photoURL || user.photoURL || ''
  const initials = (profile.displayName || user.displayName || user.email || 'B').slice(0,1).toUpperCase()
  const toggle = (name, title, description, value) => `<label class="profile-toggle"><span><strong>${title}</strong><small>${description}</small></span><input type="checkbox" name="${name}" ${on(value)}></label>`
  return `
  <div class="profile-layout-full">
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">YOUR ACCOUNT</span><h2>Personal information</h2></div></div>
      <div class="profile-photo-editor"><img id="profilePhotoPreview" src="${esc(photo)}" alt="Profile picture" ${photo ? '' : 'hidden'}><div id="profilePhotoFallback" class="profile-photo-fallback" ${photo ? 'hidden' : ''}>${esc(initials)}</div><div class="profile-photo-actions"><strong>Profile picture</strong><small>JPG, PNG or WebP · maximum 5 MB</small><label class="button button-outline" for="profilePhotoFile">Choose image</label><input id="profilePhotoFile" type="file" accept="image/png,image/jpeg,image/webp" hidden><button id="removeProfilePhoto" type="button" class="text-link">Remove picture</button><p id="profilePhotoFeedback" class="account-feedback" role="status"></p></div></div>
      <form id="profileDetailsForm" class="account-form">
        <label>Display name<input class="trade-input" name="displayName" maxlength="80" required value="${esc(profile.displayName || user.displayName || '')}"></label>
        <label>Phone number<input class="trade-input" name="phone" type="tel" maxlength="30" value="${esc(profile.phone || '')}" placeholder="Optional"></label>
        <label>Email address<input class="trade-input" value="${esc(user.email || '')}" disabled></label>
        <button class="button button-primary" type="submit">Save profile details</button><p id="profileDetailsFeedback" class="account-feedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">ADDITIONAL INFORMATION</span><h2>Personal details</h2></div></div>
      <form id="profileAdditionalForm" class="account-form">
        <label>Legal first name<input class="trade-input" name="legalFirstName" maxlength="60" autocomplete="given-name" value="${esc(profile.legalFirstName || '')}" placeholder="As shown on your identity document"></label>
        <label>Legal last name<input class="trade-input" name="legalLastName" maxlength="60" autocomplete="family-name" value="${esc(profile.legalLastName || '')}" placeholder="As shown on your identity document"></label>
        <label>Date of birth<input class="trade-input" name="dateOfBirth" type="date" value="${esc(profile.dateOfBirth || '')}" max="${new Date().toISOString().slice(0,10)}"></label>
        <label>Country of residence<input class="trade-input" name="countryOfResidence" maxlength="80" autocomplete="country-name" value="${esc(profile.countryOfResidence || '')}" placeholder="Enter your country"></label>
        <label>Residential address<input class="trade-input" name="addressLine1" maxlength="120" autocomplete="address-line1" value="${esc(profile.addressLine1 || '')}" placeholder="Street address"></label>
        <label>Apartment, suite or unit (optional)<input class="trade-input" name="addressLine2" maxlength="120" autocomplete="address-line2" value="${esc(profile.addressLine2 || '')}"></label>
        <label>City / town<input class="trade-input" name="city" maxlength="80" autocomplete="address-level2" value="${esc(profile.city || '')}"></label>
        <label>State / province / region<input class="trade-input" name="region" maxlength="80" autocomplete="address-level1" value="${esc(profile.region || '')}"></label>
        <label>Postal / ZIP code<input class="trade-input" name="postalCode" maxlength="20" autocomplete="postal-code" value="${esc(profile.postalCode || '')}"></label>
        <button class="button button-primary" type="submit">Save additional information</button>
        <p id="profileAdditionalFeedback" class="account-feedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">IDENTITY VERIFICATION</span><h2>Identity verification</h2></div><span class="account-status status-pending">Not submitted</span></div>
      <p class="account-note">Your identity verification status</p>
      <form id="identityVerificationForm" class="account-form">
        <p>Enter your details exactly as shown on your identity document. You can choose an image or drag it into each box to check the selected file.</p>
        <div class="metric-line"><span>Verification status</span><strong id="kycCurrentStatus">Not submitted</strong></div>
        <p id="kycAdminFeedback" class="account-feedback" role="status" hidden></p>
        <label>Full legal name<input class="trade-input" name="legalFullName" maxlength="140" autocomplete="name" required placeholder="As shown on your identity document"></label>
        <label>Country of issue<input class="trade-input" name="countryOfIssue" maxlength="80" autocomplete="country-name" required placeholder="Enter country that issued your document"></label>
        <label>Document type<select class="trade-input" name="documentType" required><option value="">Select document type</option><option value="national_id">National ID</option><option value="passport">Passport</option><option value="driving_licence">Driving licence</option><option value="residence_permit">Residence permit</option></select></label>
        <label>Document number<input class="trade-input" name="documentNumber" maxlength="80" autocomplete="off" required placeholder="Enter document number"></label>
        <label class="kyc-upload-field">Front of ID
          <span class="kyc-upload-drop" data-kyc-drop="front"><strong>Drag image here or tap to choose</strong><small id="kycFrontName">No image selected</small><img id="kycFrontPreview" alt="Front of identity document preview" hidden></span>
          <input id="kycFrontFile" name="frontDocument" type="file" accept="image/jpeg,image/png,image/webp" hidden>
          <button type="button" class="button button-outline" data-kyc-choose="front">Choose front image</button>
        </label>
        <label class="kyc-upload-field">Back of ID
          <span class="kyc-upload-drop" data-kyc-drop="back"><strong>Drag image here or tap to choose</strong><small id="kycBackName">No image selected</small><img id="kycBackPreview" alt="Back of identity document preview" hidden></span>
          <input id="kycBackFile" name="backDocument" type="file" accept="image/jpeg,image/png,image/webp" hidden>
          <button type="button" class="button button-outline" data-kyc-choose="back">Choose back image</button>
        </label>
        <p class="account-note">Both ID images will be uploaded privately and can only be opened by authorized administrators. Do not submit identity documents until secure document storage is activated.</p>
        <button class="button button-primary" type="submit" disabled>Submit identity details</button>
        <p id="kycSubmissionFeedback" class="account-feedback" role="status">Secure document submission is not active yet. Your selected files remain on this device and are not uploaded or saved.</p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">PRIVACY</span><h2>Privacy & visibility</h2></div></div>
      <form id="profilePreferencesForm" class="account-form">
        ${toggle('showProfile','Public profile visibility','Keep disabled to keep your profile private.',pref.privacy.showProfile)}
        ${toggle('hideBalances','Keep wallet balances private','Recommended. Never expose account balances on public profile views.',pref.privacy.hideBalances)}
        ${toggle('showActivity','Show account activity','Allow activity to appear on a public profile if that feature is enabled.',pref.privacy.showActivity)}
        <div class="account-panel-heading"><div><span class="eyebrow">NOTIFICATIONS</span><h2>Notification preferences</h2></div></div>
        ${toggle('notifyAdmin','Admin announcements','Messages and important notices from BIBYT administrators.',pref.notifications.admin)}
        ${toggle('notifyDeposit','Deposit updates','Updates when deposit requests change status.',pref.notifications.walletDeposit)}
        ${toggle('notifyWithdraw','Withdrawal updates','Updates when withdrawal requests change status.',pref.notifications.walletWithdraw)}
        ${toggle('notifyBullish','Bullish market alerts','Positive movement alerts when a verified alert feed is connected.',pref.notifications.marketBullish)}
        ${toggle('notifyBearish','Bearish market alerts','Negative movement alerts when a verified alert feed is connected.',pref.notifications.marketBearish)}
        ${toggle('notifySecurity','Security notifications','Important account and sign-in notices.',pref.notifications.security)}
        <div class="account-panel-heading"><div><span class="eyebrow">GENERAL SETTINGS</span><h2>App preferences</h2></div></div>
        <label>Display currency<select class="trade-input" name="currency"><option value="USD" ${pref.general.currency==='USD'?'selected':''}>USD</option><option value="EUR" ${pref.general.currency==='EUR'?'selected':''}>EUR</option><option value="GBP" ${pref.general.currency==='GBP'?'selected':''}>GBP</option></select></label>
        <label>Language<select class="trade-input" name="language"><option value="en">English</option></select></label>
        <div class="account-panel-heading"><div><span class="eyebrow">FINANCIAL SETTINGS</span><h2>Preferred asset</h2></div></div>
        <label>Default asset<select class="trade-input" name="defaultAsset"><option value="USDT" ${pref.financial.defaultAsset==='USDT'?'selected':''}>USDT</option><option value="BTC" ${pref.financial.defaultAsset==='BTC'?'selected':''}>BTC</option><option value="ETH" ${pref.financial.defaultAsset==='ETH'?'selected':''}>ETH</option><option value="BNB" ${pref.financial.defaultAsset==='BNB'?'selected':''}>BNB</option><option value="XAU" ${pref.financial.defaultAsset==='XAU'?'selected':''}>Gold (XAU)</option></select></label>
        <button class="button button-primary" type="submit">Save settings</button><p id="profilePreferencesFeedback" class="account-feedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">PASSWORD & SECURITY</span><h2>Change password</h2></div></div>
      <form id="profilePasswordForm" class="account-form">
        <label>Current password<input class="trade-input" name="currentPassword" type="password" autocomplete="current-password" required></label>
        <label>New password<input class="trade-input" name="newPassword" type="password" minlength="8" autocomplete="new-password" required></label>
        <label>Confirm new password<input class="trade-input" name="confirmPassword" type="password" minlength="8" autocomplete="new-password" required></label>
        <button class="button button-primary" type="submit">Update password</button><p class="account-feedback" id="profilePasswordFeedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">DEVICE SECURITY</span><h2>Passkeys & biometrics</h2></div><span class="account-status status-pending">Not enabled</span></div>
      <p class="account-note">Fingerprint, face recognition and device passkeys can be added without BIBYT storing biometric data. Secure enrollment requires server-side challenge verification, so biometric sign-in is not activated yet.</p>
      <button id="checkBiometricSupport" type="button" class="button button-outline">Check device support</button><p id="biometricFeedback" class="account-feedback" role="status"></p>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">ACCOUNT INFORMATION</span><h2>Account details</h2></div></div>
      <div class="metric-line"><span>Email verification</span><strong>${user.emailVerified ? 'Verified' : 'Not verified'}</strong></div>
      <div class="metric-line"><span>Account ID</span><strong class="profile-uid">${esc(user.uid)}</strong></div>
      <div class="account-note">Keep your account ID private. BIBYT will never ask for your password or wallet recovery phrase.</div>
    </section>
  </div>`
}

export function bindProfileWorkspace({ onSaved = () => {} } = {}) {
  // Accessible single-open accordion. Keep every settings panel closed initially.
  const profileRoot = document.querySelector('.profile-layout-full')
  if (profileRoot && !profileRoot.dataset.accordionReady) {
    profileRoot.dataset.accordionReady = 'true'
    profileRoot.querySelectorAll(':scope > .account-panel').forEach(panel => {
      const heading = panel.querySelector(':scope > .account-panel-heading')
      if (!heading) return
      const trigger = document.createElement('button')
      trigger.type = 'button'
      trigger.className = 'profile-accordion-trigger'
      trigger.setAttribute('aria-expanded', 'false')
      trigger.innerHTML = heading.innerHTML + '<span class="profile-accordion-chevron" aria-hidden="true">⌄</span>'
      const content = document.createElement('div')
      content.className = 'profile-accordion-content'
      while (heading.nextSibling) content.append(heading.nextSibling)
      heading.replaceWith(trigger)
      panel.append(content)
      panel.classList.add('profile-accordion')
      trigger.addEventListener('click', () => {
        const opening = trigger.getAttribute('aria-expanded') !== 'true'
        profileRoot.querySelectorAll('.profile-accordion-trigger').forEach(other => {
          other.setAttribute('aria-expanded', 'false')
          other.closest('.profile-accordion')?.classList.remove('is-open')
        })
        if (opening) {
          trigger.setAttribute('aria-expanded', 'true')
          panel.classList.add('is-open')
        }
      })
    })
  }
  // KYC file selection is local-only until private document storage and admin-only access are deployed.
  const kycFiles = { front: null, back: null }
  const showKycFile = (side, file) => {
    const feedback = document.querySelector('#kycSubmissionFeedback')
    if (!file) return
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
      feedback.textContent = 'Choose a JPG, PNG or WebP image no larger than 8 MB.'
      return
    }
    kycFiles[side] = file
    const name = document.querySelector(side === 'front' ? '#kycFrontName' : '#kycBackName')
    const preview = document.querySelector(side === 'front' ? '#kycFrontPreview' : '#kycBackPreview')
    if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl)
    const objectUrl = URL.createObjectURL(file)
    preview.dataset.objectUrl = objectUrl
    preview.src = objectUrl
    preview.hidden = false
    name.textContent = file.name
    feedback.textContent = 'Files selected on this device only. Secure submission is not active, so nothing has been uploaded.'
  }
  for (const side of ['front','back']) {
    const input = document.querySelector(side === 'front' ? '#kycFrontFile' : '#kycBackFile')
    document.querySelector(`[data-kyc-choose="${side}"]`)?.addEventListener('click', () => input?.click())
    input?.addEventListener('change', event => showKycFile(side, event.target.files?.[0]))
    const drop = document.querySelector(`[data-kyc-drop="${side}"]`)
    drop?.addEventListener('click', () => input?.click())
    drop?.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('is-dragging') })
    drop?.addEventListener('dragleave', () => drop.classList.remove('is-dragging'))
    drop?.addEventListener('drop', event => {
      event.preventDefault()
      drop.classList.remove('is-dragging')
      showKycFile(side, event.dataTransfer?.files?.[0])
    })
  }
  document.querySelector('#identityVerificationForm')?.addEventListener('submit', event => {
    event.preventDefault()
    const feedback = document.querySelector('#kycSubmissionFeedback')
    feedback.textContent = 'Identity submission is not available yet. Your documents have not been uploaded or submitted.'
  })
  document.querySelector('#profilePhotoFile')?.addEventListener('change', async event => {
    const file = event.target.files?.[0]
    if (!file) return
    const feedback = document.querySelector('#profilePhotoFeedback')
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { feedback.textContent = 'Choose a JPG, PNG or WebP image no larger than 5 MB.'; event.target.value = ''; return }
    const preview = document.querySelector('#profilePhotoPreview'), fallback = document.querySelector('#profilePhotoFallback')
    const localUrl = URL.createObjectURL(file); preview.src = localUrl; preview.hidden = false; fallback.hidden = true
    try {
      const user = auth.currentUser
      if (!user) throw new Error('Please sign in again.')
      const imageRef = ref(storage, `profileImages/${user.uid}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-70)}`)
      await uploadBytes(imageRef, file, { contentType: file.type })
      const photoURL = await getDownloadURL(imageRef)
      const form = document.querySelector('#profileDetailsForm'), data = new FormData(form)
      await updateDoc(userRef(), { photoURL, displayName: data.get('displayName'), phone: data.get('phone') })
      feedback.textContent = 'Profile picture uploaded and saved.'
      await onSaved()
    } catch (error) { preview.hidden = true; fallback.hidden = false; feedback.textContent = error.message || 'Profile picture upload failed.' }
    finally { URL.revokeObjectURL(localUrl); event.target.value = '' }
  })
  document.querySelector('#removeProfilePhoto')?.addEventListener('click', async () => {
    const form = document.querySelector('#profileDetailsForm'), data = new FormData(form)
    try { await updateDoc(userRef(), { photoURL: '' }); document.querySelector('#profilePhotoFeedback').textContent = 'Profile picture removed.'; await onSaved() }
    catch (error) { document.querySelector('#profilePhotoFeedback').textContent = error.message || 'Could not remove picture.' }
  })
  document.querySelector('#profileDetailsForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form), feedback = document.querySelector('#profileDetailsFeedback'), button = form.querySelector('button[type="submit"]')
    button.disabled = true
    try {
      const name = String(data.get('displayName') || '').trim(), phone = String(data.get('phone') || '').trim()
      if (!name || name.length > 80 || phone.length > 30) throw new Error('Check your display name and phone number.')
      await updateDoc(userRef(), { displayName: name, phone })
      feedback.textContent = 'Profile details saved.'; await onSaved()
    } catch (error) { feedback.textContent = error.message || 'Could not save profile.' }
    finally { button.disabled = false }
  })
  document.querySelector('#profileAdditionalForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form), feedback = document.querySelector('#profileAdditionalFeedback'), button = form.querySelector('button[type="submit"]')
    button.disabled = true
    try {
      const fields = ['legalFirstName','legalLastName','dateOfBirth','countryOfResidence','addressLine1','addressLine2','city','region','postalCode']
      const details = Object.fromEntries(fields.map(key => [key, String(data.get(key) || '').trim()]))
      const limits = { legalFirstName:60, legalLastName:60, countryOfResidence:80, addressLine1:120, addressLine2:120, city:80, region:80, postalCode:20 }
      for (const [key, max] of Object.entries(limits)) if (details[key].length > max) throw new Error('Please shorten one of the personal information fields.')
      if (details.dateOfBirth && (Number.isNaN(Date.parse(details.dateOfBirth)) || details.dateOfBirth > new Date().toISOString().slice(0,10))) throw new Error('Enter a valid date of birth.')
      await updateDoc(userRef(), details)
      feedback.textContent = 'Additional personal information saved.'
      await onSaved()
    } catch (error) { feedback.textContent = error.message || 'Could not save additional information.' }
    finally { button.disabled = false }
  })
  document.querySelector('#profilePreferencesForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form), feedback = document.querySelector('#profilePreferencesFeedback'), button = form.querySelector('button[type="submit"]')
    button.disabled = true
    try {
      const preferences = {
        privacy: { showProfile: data.has('showProfile'), hideBalances: data.has('hideBalances'), showActivity: data.has('showActivity') },
        notifications: { admin: data.has('notifyAdmin'), walletDeposit: data.has('notifyDeposit'), walletWithdraw: data.has('notifyWithdraw'), marketBullish: data.has('notifyBullish'), marketBearish: data.has('notifyBearish'), security: data.has('notifySecurity') },
        general: { currency: data.get('currency'), language: 'en' },
        financial: { defaultAsset: data.get('defaultAsset') }
      }
      await updateDoc(userRef(), { preferences })
      feedback.textContent = 'Privacy and preferences saved.'; await onSaved()
    } catch (error) { feedback.textContent = error.message || 'Could not save settings.' }
    finally { button.disabled = false }
  })
  document.querySelector('#profilePasswordForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form), feedback = document.querySelector('#profilePasswordFeedback'), button = form.querySelector('button[type="submit"]')
    button.disabled = true
    try {
      if (data.get('newPassword') !== data.get('confirmPassword')) throw new Error('The new passwords do not match.')
      const user = auth.currentUser
      if (!user?.email) throw new Error('Please sign in again.')
      const credential = EmailAuthProvider.credential(user.email, data.get('currentPassword'))
      await reauthenticateWithCredential(user, credential)
      await updatePassword(user, data.get('newPassword'))
      form.reset(); feedback.textContent = 'Password updated successfully.'
    } catch (error) { feedback.textContent = error.message || 'Could not update password.' }
    finally { button.disabled = false }
  })
  document.querySelector('#checkBiometricSupport')?.addEventListener('click', () => {
    const feedback = document.querySelector('#biometricFeedback')
    feedback.textContent = window.isSecureContext && window.PublicKeyCredential && navigator.credentials
      ? 'This device and browser support WebAuthn passkeys. BIBYT must still add secure server verification before biometric sign-in can be enabled.'
      : 'Passkeys are not available in this browser or connection. Try a current browser over HTTPS.'
  })
}


export async function loadMyNotifications() {
  const user = auth.currentUser
  if (!user) return []
  const { collection, getDocs, query, where } = await import('firebase/firestore')
  const snap = await getDocs(query(collection(db, 'notifications'), where('uid', '==', user.uid)))
  return snap.docs.map(item => ({ ...item.data(), id: item.id })).sort((a,b) => {
    const time = value => value?.toDate ? value.toDate().getTime() : new Date(value || 0).getTime()
    return time(b.createdAt) - time(a.createdAt)
  })
}

export async function markMyNotificationRead(notificationId) {
  if (!notificationId || typeof notificationId !== 'string') throw new Error('Notification not found.')
  await updateDoc(doc(db, 'notifications', notificationId), { read: true })
}
