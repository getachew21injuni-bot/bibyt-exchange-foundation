import './style.css'
import { auth } from './auth.js'
import { getApp } from 'firebase/app'
import { getFirestore, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage'
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, updateProfile } from 'firebase/auth'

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
        <label>First name<input class="trade-input" name="firstName" maxlength="60" required value="${esc(profile.firstName || (user.displayName || '').trim().split(/\\s+/)[0] || '')}"></label>
        <label>Last name<input class="trade-input" name="lastName" maxlength="60" value="${esc(profile.lastName || (user.displayName || '').trim().split(/\\s+/).slice(1).join(' '))}"></label>
        <label>Display name<input class="trade-input" name="displayName" maxlength="80" required value="${esc(profile.displayName || user.displayName || '')}"></label>
        <label>Phone number<input class="trade-input" name="phone" type="tel" maxlength="30" value="${esc(profile.phone || '')}" placeholder="Optional"></label>
        <label>Email address<input class="trade-input" value="${esc(user.email || '')}" disabled></label>
        <button class="button button-primary" type="submit">Save profile details</button><p id="profileDetailsFeedback" class="account-feedback" role="status"></p>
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
      const previous = (await getDoc(userRef())).data() || {}
      await uploadBytes(imageRef, file, { contentType: file.type })
      const photoURL = await getDownloadURL(imageRef)
      await updateDoc(userRef(), { photoURL, photoPath: imageRef.fullPath })
      feedback.textContent = 'Profile picture uploaded and saved.'
      if (previous.photoPath && previous.photoPath.startsWith(`profileImages/${user.uid}/`)) {
        try { await deleteObject(ref(storage, previous.photoPath)) } catch (cleanupError) { console.warn('Old BIBYT profile image cleanup failed:', cleanupError) }
      }
      await onSaved()
    } catch (error) {
      const savedPhoto = (await getDoc(userRef()).catch(() => null))?.data()?.photoURL || ''
      if (savedPhoto) { preview.src = savedPhoto; preview.hidden = false; fallback.hidden = true }
      else { preview.hidden = true; fallback.hidden = false }
      feedback.textContent = error.message || 'Profile picture upload failed.'
    }
    finally { URL.revokeObjectURL(localUrl); event.target.value = '' }
  })
  document.querySelector('#removeProfilePhoto')?.addEventListener('click', async () => {
    const feedback = document.querySelector('#profilePhotoFeedback')
    try {
      const snapshot = await getDoc(userRef()), current = snapshot.data() || {}, uid = auth.currentUser?.uid
      await updateDoc(userRef(), { photoURL: '', photoPath: '' })
      if (uid && current.photoPath && current.photoPath.startsWith(`profileImages/${uid}/`)) {
        try { await deleteObject(ref(storage, current.photoPath)) } catch (cleanupError) { console.warn('BIBYT profile image cleanup failed:', cleanupError) }
      }
      feedback.textContent = 'Profile picture removed.'
      await onSaved()
    } catch (error) { feedback.textContent = error.message || 'Could not remove picture.' }
  })
  document.querySelector('#profileDetailsForm')?.addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form), feedback = document.querySelector('#profileDetailsFeedback'), button = form.querySelector('button[type="submit"]')
    button.disabled = true
    try {
      const firstName = String(data.get('firstName') || '').trim()
      const lastName = String(data.get('lastName') || '').trim()
      const name = String(data.get('displayName') || '').trim(), phone = String(data.get('phone') || '').trim()
      if (!firstName || firstName.length > 60 || lastName.length > 60 || !name || name.length > 80 || phone.length > 30) throw new Error('Check your first name, last name, display name and phone number.')
      await updateDoc(userRef(), { firstName, lastName, displayName: name, phone })
      if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: name })
      feedback.textContent = 'Profile details saved.'; await onSaved()
    } catch (error) { feedback.textContent = error.message || 'Could not save profile.' }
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
