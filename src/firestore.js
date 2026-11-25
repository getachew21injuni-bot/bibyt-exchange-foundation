import { getApp } from 'firebase/app'
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore'
import { auth } from './auth.js'

const db = getFirestore(getApp())

function currentUser() {
  const user = auth.currentUser
  if (!user) throw new Error('Please sign in to continue.')
  return user
}

function cleanOptionalString(value, maxLength, label) {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new Error(`${label} must be text with no more than ${maxLength} characters.`)
  }
  return value.trim()
}

function rows(snapshot) {
  return snapshot.docs.map(item => ({ ...item.data(), id: item.id }))
}

async function verifySupportThreadAccess(threadId) {
  const user = currentUser()
  if (typeof threadId !== 'string' || !threadId.trim()) {
    throw new Error('A support conversation is required.')
  }

  const snapshot = await getDoc(doc(db, 'supportThreads', threadId))
  if (!snapshot.exists()) throw new Error('Support conversation not found.')

  const thread = snapshot.data()
  if (thread.uid === user.uid) return true
  if (await getMyAdminStatus()) return true
  throw new Error('You do not have access to this support conversation.')
}

export async function getMyProfile() {
  const user = currentUser()
  const snapshot = await getDoc(doc(db, 'users', user.uid))
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null
}

// Existing BIBYT profiles use a string createdAt field; keep that format.
export async function ensureMyProfile(displayName = '') {
  const user = currentUser()
  const profileRef = doc(db, 'users', user.uid)
  const snapshot = await getDoc(profileRef)
  if (snapshot.exists()) return { id: snapshot.id, ...snapshot.data() }

  const safeName = (displayName || user.displayName || user.email?.split('@')[0] || 'BIBYT User').trim().slice(0, 80)
  const profile = { displayName: safeName, createdAt: new Date().toISOString() }
  await setDoc(profileRef, profile)
  return { id: user.uid, ...profile }
}

export async function updateMyDisplayName(displayName) {
  const user = currentUser()
  const safeName = String(displayName || '').trim()
  if (!safeName || safeName.length > 80) throw new Error('Display name must be 1–80 characters.')
  await updateDoc(doc(db, 'users', user.uid), { displayName: safeName })
}


export async function updateMyProfile({ displayName, photoURL = '', phone = '' } = {}) {
  const user = currentUser()
  const name = String(displayName || '').trim()
  const picture = String(photoURL || '').trim()
  const phoneNumber = String(phone || '').trim()
  if (!name || name.length > 80) throw new Error('Display name must be 1–80 characters.')
  if (picture && (picture.length > 1000 || !picture.toLowerCase().startsWith('https://'))) throw new Error('Profile picture must be a valid HTTPS image URL.')
  if (phoneNumber.length > 30) throw new Error('Phone number is too long.')
  await updateDoc(doc(db, 'users', user.uid), { displayName: name, photoURL: picture, phone: phoneNumber })
}

export async function updateMyPreferences(preferences) {
  const user = currentUser()
  const allowed = {
    privacy: { showProfile: Boolean(preferences?.privacy?.showProfile) },
    notifications: {
      admin: Boolean(preferences?.notifications?.admin),
      walletDeposit: Boolean(preferences?.notifications?.walletDeposit),
      walletWithdraw: Boolean(preferences?.notifications?.walletWithdraw),
      marketBullish: Boolean(preferences?.notifications?.marketBullish),
      marketBearish: Boolean(preferences?.notifications?.marketBearish),
      security: preferences?.notifications?.security !== false
    },
    privacy: {
      showProfile: Boolean(preferences?.privacy?.showProfile),
      hideBalances: preferences?.privacy?.hideBalances !== false,
      showActivity: Boolean(preferences?.privacy?.showActivity)
    },
    general: {
      currency: ['USD', 'EUR', 'GBP'].includes(preferences?.general?.currency) ? preferences.general.currency : 'USD',
      language: 'en'
    },
    financial: {
      defaultAsset: ['USDT', 'BTC', 'ETH', 'BNB', 'XAU'].includes(preferences?.financial?.defaultAsset) ? preferences.financial.defaultAsset : 'USDT'
    }
  }
  await updateDoc(doc(db, 'users', user.uid), { preferences: allowed })
}

export async function getMyWallet() {
  const user = currentUser()
  const snapshot = await getDoc(doc(db, 'wallets', user.uid))
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null
}

export async function getMyWalletLedger() {
  const user = currentUser()
  const snapshot = await getDocs(collection(db, 'wallets', user.uid, 'ledger'))
  return rows(snapshot)
}

export async function createWalletRequest({ type, amount, asset = 'USDT', network, destination, reference } = {}) {
  const user = currentUser()
  const value = Number(amount)
  if (!['deposit', 'withdrawal'].includes(type)) throw new Error('Choose deposit or withdrawal.')
  if (!Number.isFinite(value) || value <= 0 || value > 1000000) throw new Error('Enter an amount greater than 0 and no more than 1,000,000.')
  const request = {
    uid: user.uid,
    type,
    amount: value,
    status: 'pending',
    createdAt: serverTimestamp()
  }
  const safeAsset = cleanOptionalString(asset, 20, 'Asset')
  const safeNetwork = cleanOptionalString(network, 40, 'Network')
  const safeDestination = cleanOptionalString(destination, 256, 'Destination')
  const safeReference = cleanOptionalString(reference, 256, 'Reference')
  if (safeAsset) request.asset = safeAsset
  if (safeNetwork) request.network = safeNetwork
  if (safeDestination) request.destination = safeDestination
  if (safeReference) request.reference = safeReference
  const result = await addDoc(collection(db, 'walletRequests'), request)
  return result.id
}

export async function listMyWalletRequests() {
  const user = currentUser()
  const snapshot = await getDocs(query(collection(db, 'walletRequests'), where('uid', '==', user.uid)))
  return rows(snapshot)
}

export function subscribeToMyWalletRequests(onData, onError = () => {}) {
  const user = currentUser()
  return onSnapshot(
    query(collection(db, 'walletRequests'), where('uid', '==', user.uid)),
    snapshot => onData(rows(snapshot)),
    onError
  )
}

export async function createKycRequest() {
  const user = currentUser()
  const result = await addDoc(collection(db, 'kycRequests'), {
    uid: user.uid,
    status: 'pending',
    createdAt: serverTimestamp()
  })
  return result.id
}

export async function listMyKycRequests() {
  const user = currentUser()
  const snapshot = await getDocs(query(collection(db, 'kycRequests'), where('uid', '==', user.uid)))
  return rows(snapshot)
}

export async function createSupportThread(subject = 'General support') {
  const user = currentUser()
  const safeSubject = cleanOptionalString(subject, 120, 'Subject') || 'General support'
  const result = await addDoc(collection(db, 'supportThreads'), {
    uid: user.uid,
    subject: safeSubject,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
  return result.id
}

export async function listMySupportThreads() {
  const user = currentUser()
  const snapshot = await getDocs(query(collection(db, 'supportThreads'), where('uid', '==', user.uid)))
  return rows(snapshot)
}

export async function sendSupportMessage(threadId, text) {
  const user = currentUser()
  await verifySupportThreadAccess(threadId)
  const message = String(text || '').trim()
  if (!message || message.length > 4000) throw new Error('Message must be 1–4,000 characters.')
  const result = await addDoc(collection(db, 'supportThreads', threadId, 'messages'), {
    uid: user.uid,
    text: message,
    createdAt: serverTimestamp()
  })
  return result.id
}

export async function listSupportMessages(threadId) {
  await verifySupportThreadAccess(threadId)
  const snapshot = await getDocs(query(
    collection(db, 'supportThreads', threadId, 'messages'),
    orderBy('createdAt', 'asc')
  ))
  return rows(snapshot)
}

export function subscribeToSupportMessages(threadId, onData, onError = () => {}) {
  currentUser()
  return onSnapshot(
    query(collection(db, 'supportThreads', threadId, 'messages'), orderBy('createdAt', 'asc')),
    snapshot => onData(rows(snapshot)),
    onError
  )
}

export async function getMyAdminStatus() {
  const user = currentUser()
  try {
    const snapshot = await getDoc(doc(db, 'admins', user.uid))
    return snapshot.exists() && snapshot.data().enabled === true
  } catch (error) {
    if (error?.code === 'permission-denied') return false
    throw error
  }
}

export async function listAdminWalletRequests() {
  if (!(await getMyAdminStatus())) throw new Error('Administrator access is required.')
  return rows(await getDocs(query(collection(db, 'walletRequests'), orderBy('createdAt', 'desc'))))
}

export async function reviewWalletRequest(requestId, status, adminNote = '') {
  const user = currentUser()
  if (!(await getMyAdminStatus())) throw new Error('Administrator access is required.')
  if (!['approved', 'rejected'].includes(status)) throw new Error('Choose approved or rejected.')
  const update = {
    status,
    reviewedAt: serverTimestamp(),
    reviewedBy: user.uid
  }
  const note = cleanOptionalString(adminNote, 500, 'Admin note')
  if (note) update.adminNote = note
  await updateDoc(doc(db, 'walletRequests', requestId), update)
}

export async function listAdminKycRequests() {
  if (!(await getMyAdminStatus())) throw new Error('Administrator access is required.')
  return rows(await getDocs(query(collection(db, 'kycRequests'), orderBy('createdAt', 'desc'))))
}

export async function reviewKycRequest(requestId, status, adminNote = '') {
  const user = currentUser()
  if (!(await getMyAdminStatus())) throw new Error('Administrator access is required.')
  if (!['approved', 'rejected'].includes(status)) throw new Error('Choose approved or rejected.')
  const update = {
    status,
    reviewedAt: serverTimestamp(),
    reviewedBy: user.uid
  }
  const note = cleanOptionalString(adminNote, 500, 'Admin note')
  if (note) update.adminNote = note
  await updateDoc(doc(db, 'kycRequests', requestId), update)
}

export async function listAdminSupportThreads() {
  if (!(await getMyAdminStatus())) throw new Error('Administrator access is required.')
  return rows(await getDocs(query(collection(db, 'supportThreads'), orderBy('updatedAt', 'desc'))))
}

export async function setSupportThreadStatus(threadId, status, assignedTo) {
  if (!(await getMyAdminStatus())) throw new Error('Administrator access is required.')
  if (!['open', 'in_progress', 'closed'].includes(status)) throw new Error('Invalid support status.')
  const update = { status, updatedAt: serverTimestamp() }
  const assignee = cleanOptionalString(assignedTo, 128, 'Assignee')
  if (assignee) update.assignedTo = assignee
  await updateDoc(doc(db, 'supportThreads', threadId), update)
}

export async function createNotification({ uid, title, body }) {
  if (!(await getMyAdminStatus())) throw new Error('Administrator access is required.')
  const targetUid = cleanOptionalString(uid, 128, 'Recipient UID')
  const safeTitle = cleanOptionalString(title, 120, 'Title')
  const safeBody = cleanOptionalString(body, 2000, 'Message')
  if (!targetUid || !safeTitle || !safeBody) throw new Error('Recipient, title and message are required.')
  const result = await addDoc(collection(db, 'notifications'), {
    uid: targetUid,
    title: safeTitle,
    body: safeBody,
    read: false,
    createdAt: serverTimestamp()
  })
  return result.id
}

export function subscribeToMyNotifications(onData, onError = () => {}) {
  const user = currentUser()
  return onSnapshot(
    query(collection(db, 'notifications'), where('uid', '==', user.uid)),
    snapshot => onData(rows(snapshot)),
    onError
  )
}

export async function listMyNotifications() {
  const user = currentUser()
  const snapshot = await getDocs(query(
    collection(db, 'notifications'),
    where('uid', '==', user.uid)
  ))
  return rows(snapshot)
}

export async function markNotificationRead(notificationId) {
  const user = currentUser()
  await updateDoc(doc(db, 'notifications', notificationId), { read: true })
}
