import './style.css'
import { auth } from './auth.js'
import { getApp } from 'firebase/app'
import { getFirestore, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth'

const db = getFirestore(getApp())
const defaults = {
  privacy: { showProfile: false, hideBalances: true, showActivity: false },
  notifications: { admin: true, walletDeposit: true, walletWithdraw: true, marketBullish: false, marketBearish: false, security: true },
  general: { currency: 'USD', language: 'en' },
  financial: { defaultAsset: 'USDT' }
}
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const kycMimeType = file => {
  const supplied = String(file?.type || '').toLowerCase();
  if (['image/jpeg', 'image/png', 'application/pdf'].includes(supplied)) return supplied;
  const extension = String(file?.name || '').toLowerCase().split('.').pop();
  return ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' })[extension] || '';
}
const userRef = () => { if (!auth.currentUser) throw new Error('Please sign in again.'); return doc(db, 'users', auth.currentUser.uid) }

export async function getMyKycSubmissionStatus(user = auth.currentUser) {
  if (!user) return { submitted: false, status: 'missing' }
  const token = await user.getIdToken()
  const response = await fetch('https://bibyt-admin-api.getachew21-inj-uni.workers.dev/kyc/me', {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store'
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not load identity verification status.')
  const latest = Array.isArray(result.items) ? result.items[0] : null
  const status = String(latest?.status || 'missing').toLowerCase()
  return { submitted: Boolean(latest && ['pending', 'approved'].includes(status)), status }
}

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
  const photo = Object.prototype.hasOwnProperty.call(profile, 'photoURL') ? (profile.photoURL || '') : (user.photoURL || '')
  const initials = (profile.displayName || user.displayName || user.email || 'B').slice(0,1).toUpperCase()
  const toggle = (name, title, description, value) => `<label class="profile-toggle"><span><strong>${title}</strong><small>${description}</small></span><input type="checkbox" name="${name}" ${on(value)}></label>`
  return `
  <div class="profile-layout-full">
    <section class="profile-identity-card account-panel">
      <div class="profile-identity-avatar">${photo ? `<img src="${esc(photo)}" alt="Profile picture">` : `<span>${esc(initials)}</span>`}</div>
      <div class="profile-identity-copy">
        <span class="eyebrow">SIGNED-IN ACCOUNT</span>
        <h2>${esc(profile.displayName || user.displayName || 'BIBYT Account')}</h2>
        <p>${esc(user.email || 'Email not available')}</p>
        <small>UID: <strong>${esc(user.uid)}</strong></small>
      </div>
    </section>
    <section class="account-panel profile-account-information">
      <div class="account-panel-heading"><div><span class="eyebrow">ACCOUNT OVERVIEW</span><h2>Your account information</h2></div></div>
      <div class="metric-line"><span>Account status</span><strong>Active</strong></div>
      <div class="metric-line"><span>Email verification</span><strong>${user.emailVerified ? 'Verified' : 'Not verified'}</strong></div>
      <div class="metric-line"><span>Member since</span><strong>${esc(user.metadata?.creationTime ? new Date(user.metadata.creationTime).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}) : '—')}</strong></div>
      <div class="metric-line"><span>Phone</span><strong>${esc(profile.phone || 'Not added')}</strong></div>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">PERSONAL DETAILS</span><h2>Edit personal profile</h2></div></div>
      <div class="profile-photo-editor"><img id="profilePhotoPreview" src="${esc(photo)}" alt="Profile picture" ${photo ? '' : 'hidden'}><div id="profilePhotoFallback" class="profile-photo-fallback" ${photo ? 'hidden' : ''}>${esc(initials)}</div><div class="profile-photo-actions"><strong>Profile picture</strong><small>JPG, PNG or WebP · maximum 5 MB</small><label class="button button-outline" for="profilePhotoFile">Choose image</label><input id="profilePhotoFile" type="file" accept="image/png,image/jpeg,image/webp" hidden><button id="removeProfilePhoto" type="button" class="text-link">Remove picture</button><p id="profilePhotoFeedback" class="account-feedback" role="status"></p></div></div>
      <form id="profileDetailsForm" class="account-form">
        <label>Display name<input class="trade-input" name="displayName" maxlength="80" required value="${esc(profile.displayName || user.displayName || '')}"></label>
        <label>Phone number<input class="trade-input" name="phone" type="tel" maxlength="30" value="${esc(profile.phone || '')}" placeholder="Optional"></label>
        <label>Email address<input class="trade-input" value="${esc(user.email || '')}" disabled></label>
        <button class="button button-primary" type="submit">Save profile details</button><p id="profileDetailsFeedback" class="account-feedback" role="status"></p>
      </form>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">IDENTITY VERIFICATION</span><h2>Verify your identity</h2></div><span id="kycStatusBadge" class="account-status status-pending">Ready to submit</span></div>
      <p class="account-note">Submit a clear image or PDF of your identity document. Your documents are stored privately and are visible only to authorized BIBYT administrators during review.</p>
      <form id="kycSubmissionForm" class="account-form">
        <label>Legal name<input class="trade-input" name="legal_name" maxlength="160" required autocomplete="name" placeholder="Name as shown on your document"></label>
        <label>Country<input class="trade-input" name="country" maxlength="100" required autocomplete="country-name" placeholder="Country of issue"></label>
        <label>Document type<select class="trade-input" name="document_type" required><option value="">Choose document type</option><option value="Passport">Passport</option><option value="National ID">National ID</option><option value="Driving licence">Driving licence</option></select></label>
        <label>Document front (JPG, PNG or PDF · max 10 MB)<input class="trade-input" name="document_front" type="file" accept="image/jpeg,image/png,application/pdf" required></label>
        <label>Document back (optional · max 10 MB)<input class="trade-input" name="document_back" type="file" accept="image/jpeg,image/png,application/pdf"></label>
        <button class="button button-primary" type="submit">Submit for verification</button>
        <p id="kycSubmissionFeedback" class="account-feedback" role="status"></p>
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
    <section class="account-panel profile-signout-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">SESSION &amp; ACCESS</span><h2>Sign out of BIBYT</h2></div></div>
      <p class="account-note">Use this action when you have finished using your account, especially on a shared or public device.</p>
      <button type="button" class="button profile-signout-button" data-action="logout">↪&nbsp; Log out</button>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">DEVICE SECURITY</span><h2>Passkeys & biometrics</h2></div><span class="account-status status-pending">Setup pending</span></div>
      <p class="account-note">Fingerprint, face recognition and device passkeys can be added without BIBYT storing biometric data. Secure enrollment will be available after device challenge verification is completed.</p>
      <button id="checkBiometricSupport" type="button" class="button button-outline">Check device support</button><p id="biometricFeedback" class="account-feedback" role="status"></p>
    </section>
    <section class="account-panel">
      <div class="account-panel-heading"><div><span class="eyebrow">BIBYT INFORMATION &amp; HELP</span><h2>Platform resources</h2></div></div>
      <p class="account-note">Explore the BIBYT platform, find answers and connect with our support team.</p>
      <div class="profile-resource-links"><button type="button" class="button button-outline" data-page="about">About BIBYT ↗</button><button type="button" class="button button-outline" data-page="faqs">Help Center &amp; FAQs ↗</button><button type="button" class="button button-outline" data-page="contact">Contact us ↗</button></div>
    </section>
  </div>`
}

export function bindProfileWorkspace({ onSaved = () => {}, requireKyc = false, onKycSubmitted = () => {} } = {}) {
  // Accessible single-open accordion. Keep every settings panel closed initially.
  const profileRoot = document.querySelector('.profile-layout-full')
  if (profileRoot && !profileRoot.dataset.accordionReady) {
    profileRoot.dataset.accordionReady = 'true'
    profileRoot.querySelectorAll(':scope > .account-panel').forEach(panel => {
      // Sign-out is a persistent, visible security action, not a collapsed accordion item.
      if (panel.classList.contains('profile-signout-panel')) return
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
  if (requireKyc) {
    const kycPanel = profileRoot?.querySelector('#kycSubmissionForm')?.closest('.account-panel')
    const kycTrigger = kycPanel?.querySelector('.profile-accordion-trigger')
    if (kycTrigger?.getAttribute('aria-expanded') !== 'true') kycTrigger?.click()
  }
  const kycForm=document.querySelector('#kycSubmissionForm');
  const kycFeedback=document.querySelector('#kycSubmissionFeedback');
  const kycBadge=document.querySelector('#kycStatusBadge');
  const loadKycStatus=async()=>{
    if(!auth.currentUser)return;
    try{
      const token=await auth.currentUser.getIdToken();
      const response=await fetch('https://bibyt-admin-api.getachew21-inj-uni.workers.dev/kyc/me',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
      const result=await response.json();
      if(!response.ok||result.success!==true)throw new Error(result.error||'Could not load verification status.');
      const latest=(result.items||[])[0];
      if(latest){
        const status=String(latest.status||'pending');
        kycBadge.textContent=status.charAt(0).toUpperCase()+status.slice(1);
        kycBadge.className='account-status '+(status==='approved'?'status-success':status==='rejected'?'status-rejected':'status-pending');
        kycFeedback.textContent=status==='approved'?'Your identity verification is approved.':status==='rejected'?'Please review your details and submit updated documents for another review.':'Your documents are awaiting administrator review.';
        if(status!=='rejected')kycForm.querySelector('button[type="submit"]').disabled=true;
      }
    }catch(error){kycFeedback.textContent=error.message||"We're refreshing your verification status. Please try again shortly."}
  };
  loadKycStatus();
  kycForm?.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=kycForm.querySelector('button[type="submit"]');
    button.disabled=true;kycFeedback.textContent='Uploading your documents securely…';
    try{
      const user=auth.currentUser;if(!user)throw new Error('Please sign in again.');
      const data=new FormData(kycForm);
      for(const name of ['document_front','document_back']){
        const file=data.get(name);
        if(file&&file.size>10*1024*1024)throw new Error('Each identity document must be 10 MB or smaller.');
        if(file&&file.size&&!kycMimeType(file))throw new Error('Use JPG, PNG or PDF files only.');
      }
      const uploadedPaths=[];
      let submissionResult=null;
      const token=await user.getIdToken();
      const uploadDocument=async(name,side)=>{
        const file=data.get(name);
        if(!file||!file.size)return '';
        const contentType=kycMimeType(file);
        if(!contentType)throw new Error('Use JPG, PNG or PDF files only.');
        const response=await fetch('https://bibyt-admin-api.getachew21-inj-uni.workers.dev/kyc/upload?side='+side,{
          method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':contentType},
          body:file,cache:'no-store'
        });
        const result=await response.json().catch(()=>({}));
        if(!response.ok||result.success!==true)throw new Error(result.error||'Could not upload identity document.');
        uploadedPaths.push(result.path);
        return result.path;
      };
      try{
        const frontPath=await uploadDocument('document_front','front');
        const backPath=await uploadDocument('document_back','back');
        const response=await fetch('https://bibyt-admin-api.getachew21-inj-uni.workers.dev/kyc/submit',{
          method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({legalName:String(data.get('legal_name')||'').trim(),country:String(data.get('country')||'').trim(),documentType:String(data.get('document_type')||'').trim(),frontPath,backPath}),
          cache:'no-store'
        });
        const result=await response.json();
        if(!response.ok||result.success!==true)throw new Error(result.error||'KYC submission failed.');
        submissionResult=result;
      }catch(error){
        await Promise.all(uploadedPaths.map(path=>fetch('https://bibyt-admin-api.getachew21-inj-uni.workers.dev/kyc/upload?path='+encodeURIComponent(path),{
          method:'DELETE',headers:{Authorization:'Bearer '+token},cache:'no-store'
        }).catch(()=>{})));
        throw error;
      }
      kycForm.reset();kycBadge.textContent='Pending';kycBadge.className='account-status status-pending';
      kycFeedback.textContent='Your identity documents were submitted securely and are awaiting review.';
      await onKycSubmitted(submissionResult);
    }catch(error){kycFeedback.textContent=error.message||'Could not submit identity documents.';button.disabled=false}
  });
  document.querySelector('#profilePhotoFile')?.addEventListener('change', async event => {
    const file = event.target.files?.[0]
    if (!file) return

    const feedback = document.querySelector('#profilePhotoFeedback')
    const preview = document.querySelector('#profilePhotoPreview')
    const fallback = document.querySelector('#profilePhotoFallback')

    if (!['image/jpeg','image/png','image/webp'].includes(file.type) ||
        file.size > 5 * 1024 * 1024) {
      feedback.textContent = 'Choose a JPG, PNG or WebP image no larger than 5 MB.'
      event.target.value = ''
      return
    }

    const previousPhotoSrc = preview.getAttribute('src') || ''
    const previousPreviewHidden = preview.hidden
    const previousFallbackHidden = fallback.hidden
    const localUrl = URL.createObjectURL(file)
    preview.src = localUrl
    preview.hidden = false
    fallback.hidden = true

    try {
      const user = auth.currentUser
      if (!user) throw new Error('Please sign in again.')

      const token = await user.getIdToken()
      const response = await fetch(
        'https://bibyt-admin-api.getachew21-inj-uni.workers.dev/profile/avatar/upload',
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': file.type
          },
          body: file,
          cache: 'no-store'
        }
      )

      const result = await response.json().catch(() => ({}))
      if (!response.ok || result.success !== true || !result.photoURL) {
        throw new Error(result.error || 'Profile picture upload failed.')
      }

      preview.src = result.photoURL
      feedback.textContent = 'Profile picture uploaded and saved.'
      await onSaved()
    } catch (error) {
      if (previousPhotoSrc) preview.src = previousPhotoSrc
      else preview.removeAttribute('src')
      preview.hidden = previousPreviewHidden
      fallback.hidden = previousFallbackHidden
      feedback.textContent = error.message || 'Profile picture upload failed.'
    } finally {
      URL.revokeObjectURL(localUrl)
      event.target.value = ''
    }
  })

  document.querySelector('#removeProfilePhoto')?.addEventListener('click', async () => {
    const feedback = document.querySelector('#profilePhotoFeedback')
    const button = document.querySelector('#removeProfilePhoto')
    button.disabled = true

    try {
      const user = auth.currentUser
      if (!user) throw new Error('Please sign in again.')

      const token = await user.getIdToken()
      const response = await fetch(
        'https://bibyt-admin-api.getachew21-inj-uni.workers.dev/profile/avatar/delete',
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json'
          },
          body: '{}',
          cache: 'no-store'
        }
      )

      const result = await response.json().catch(() => ({}))
      if (!response.ok || result.success !== true) {
        throw new Error(result.error || 'Could not remove picture.')
      }

      feedback.textContent = 'Profile picture removed.'
      await onSaved()
    } catch (error) {
      feedback.textContent = error.message || 'Could not remove picture.'
    } finally {
      button.disabled = false
    }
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
      ? 'This device and browser support WebAuthn passkeys. BIBYT must still add secure sign-in verification before biometric sign-in can be enabled.'
      : 'Use an up-to-date browser over HTTPS to check device passkey support.'
  })
}


const sortNotifications = items => items.sort((a,b) => {
  const time = value => value?.toDate ? value.toDate().getTime() : new Date(value || 0).getTime()
  return time(b.createdAt) - time(a.createdAt)
})

export async function loadMyNotifications() {
  const user = auth.currentUser
  if (!user) return []
  const { collection, getDocs, query, where } = await import('firebase/firestore')
  const snap = await getDocs(query(collection(db, 'notifications'), where('uid', '==', user.uid)))
  return sortNotifications(snap.docs.map(item => ({ ...item.data(), id: item.id })).filter(item => item.type !== 'support'))
}

export async function subscribeMyNotifications(onChange, onError = () => {}) {
  const user = auth.currentUser
  if (!user) return () => {}
  const { collection, onSnapshot, query, where } = await import('firebase/firestore')
  const notificationQuery = query(collection(db, 'notifications'), where('uid', '==', user.uid))
  return onSnapshot(notificationQuery, snapshot => {
    onChange(sortNotifications(snapshot.docs.map(item => ({ ...item.data(), id: item.id })).filter(item => item.type !== 'support')))
  }, onError)
}

export async function markMyNotificationRead(notificationId) {
  if (!notificationId || typeof notificationId !== 'string') throw new Error('Notification not found.')
  await updateDoc(doc(db, 'notifications', notificationId), { read: true })
}
