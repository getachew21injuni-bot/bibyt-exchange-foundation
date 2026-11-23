const { initializeApp } = require('firebase-admin/app')
const { getFirestore, FieldValue } = require('firebase-admin/firestore')
const { onCall, HttpsError } = require('firebase-functions/v2/https')

initializeApp()
const db = getFirestore()
const REGION = 'us-central1'
const NETWORKS = new Set(['TRON_TRС20', 'ETHEREUM_ERC20', 'BSC_BEP20'])
const MAX_AMOUNT_UNITS = 100000000000000000n

function amountToUnits(value) {
  if (typeof value !== 'string' && typeof value !== 'number') throw new HttpsError('invalid-argument', 'Enter a valid amount.')
  const raw = String(value).trim()
  if (!/^\\d+(\\.\\d{1,8})?$/.test(raw)) throw new HttpsError('invalid-argument', 'Amount must have up to 8 decimal places.')
  const [whole, fraction = ''] = raw.split('.')
  const units = BigInt(whole) * 100000000n + BigInt((fraction + '00000000').slice(0, 8))
  if (units <= 0n || units > MAX_AMOUNT_UNITS) throw new HttpsError('invalid-argument', 'Amount is outside the allowed range.')
  return units
}
function requireUser(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Please log in.')
  return request.auth.uid
}
function requireAdmin(request) {
  if (!request.auth?.token?.admin) throw new HttpsError('permission-denied', 'Administrator access is required.')
  return request.auth.uid
}
function unitsString(value) { return value.toString() }
function safeMessage(error) {
  if (error instanceof HttpsError) throw error
  console.error(error)
  throw new HttpsError('internal', 'The wallet request could not be completed.')
}

exports.requestDepositVerification = onCall({ region: REGION, enforceAppCheck: true }, async request => {
  try {
    const uid = requireUser(request)
    const amountUnits = amountToUnits(request.data?.amount)
    const network = String(request.data?.network || '')
    const txHash = String(request.data?.txHash || '').trim()
    if (!NETWORKS.has(network)) throw new HttpsError('invalid-argument', 'Unsupported deposit network.')
    if (txHash.length < 20 || txHash.length > 160 || !/^[a-zA-Z0-9]+$/.test(txHash)) throw new HttpsError('invalid-argument', 'Enter a valid transaction hash.')
    const ref = db.collection('walletRequests').doc()
    await ref.create({
      uid, type: 'deposit', asset: 'USDT', network, txHash,
      amountUnits: unitsString(amountUnits), status: 'pending',
      createdAt: FieldValue.serverTimestamp(), reviewedAt: null
    })
    return { requestId: ref.id, status: 'pending' }
  } catch (error) { return safeMessage(error) }
})

exports.requestWithdrawal = onCall({ region: REGION, enforceAppCheck: true }, async request => {
  try {
    const uid = requireUser(request)
    const amountUnits = amountToUnits(request.data?.amount)
    const network = String(request.data?.network || '')
    const address = String(request.data?.address || '').trim()
    if (!NETWORKS.has(network)) throw new HttpsError('invalid-argument', 'Unsupported withdrawal network.')
    if (address.length < 20 || address.length > 160 || !/^[a-zA-Z0-9]+$/.test(address)) throw new HttpsError('invalid-argument', 'Enter a valid destination address.')
    const walletRef = db.collection('wallets').doc(uid)
    const requestRef = db.collection('walletRequests').doc()
    const txRef = db.collection('wallets').doc(uid).collection('transactions').doc(requestRef.id)
    await db.runTransaction(async tx => {
      const walletSnap = await tx.get(walletRef)
      const current = BigInt(walletSnap.exists ? (walletSnap.get('balanceUnits') || '0') : '0')
      if (current < amountUnits) throw new HttpsError('failed-precondition', 'Insufficient available USDT balance.')
      const next = current - amountUnits
      tx.set(walletRef, { balanceUnits: unitsString(next), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
      tx.create(requestRef, {
        uid, type: 'withdrawal', asset: 'USDT', network, address,
        amountUnits: unitsString(amountUnits), status: 'pending',
        createdAt: FieldValue.serverTimestamp(), reviewedAt: null
      })
      tx.create(txRef, {
        uid, type: 'withdrawal', asset: 'USDT', amountUnits: unitsString(amountUnits),
        direction: 'debit', status: 'pending', requestId: requestRef.id,
        createdAt: FieldValue.serverTimestamp()
      })
    })
    return { requestId: requestRef.id, status: 'pending' }
  } catch (error) { return safeMessage(error) }
})

exports.reviewDeposit = onCall({ region: REGION, enforceAppCheck: true }, async request => {
  try {
    requireAdmin(request)
    const requestId = String(request.data?.requestId || '')
    if (!/^[a-zA-Z0-9]{10,40}$/.test(requestId)) throw new HttpsError('invalid-argument', 'Invalid request ID.')
    const requestRef = db.collection('walletRequests').doc(requestId)
    const snap = await requestRef.get()
    if (!snap.exists || snap.get('type') !== 'deposit') throw new HttpsError('not-found', 'Deposit request not found.')
    const uid = snap.get('uid')
    const amountUnits = BigInt(snap.get('amountUnits'))
    const walletRef = db.collection('wallets').doc(uid)
    const txRef = walletRef.collection('transactions').doc(requestId)
    await db.runTransaction(async tx => {
      const [requestSnap, walletSnap] = await Promise.all([tx.get(requestRef), tx.get(walletRef)])
      if (!requestSnap.exists || requestSnap.get('status') !== 'pending') throw new HttpsError('failed-precondition', 'This request has already been reviewed.')
      const current = BigInt(walletSnap.exists ? (walletSnap.get('balanceUnits') || '0') : '0')
      tx.set(walletRef, { balanceUnits: unitsString(current + amountUnits), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
      tx.create(txRef, {
        uid, type: 'deposit', asset: 'USDT', amountUnits: unitsString(amountUnits),
        direction: 'credit', status: 'confirmed', requestId,
        createdAt: FieldValue.serverTimestamp()
      })
      tx.update(requestRef, { status: 'confirmed', reviewedAt: FieldValue.serverTimestamp(), reviewedBy: request.auth.uid })
    })
    return { requestId, status: 'confirmed' }
  } catch (error) { return safeMessage(error) }
})

exports.reviewWithdrawal = onCall({ region: REGION, enforceAppCheck: true }, async request => {
  try {
    requireAdmin(request)
    const requestId = String(request.data?.requestId || '')
    const decision = String(request.data?.decision || '')
    if (!/^[a-zA-Z0-9]{10,40}$/.test(requestId) || !['approve', 'reject'].includes(decision)) throw new HttpsError('invalid-argument', 'Invalid review request.')
    const requestRef = db.collection('walletRequests').doc(requestId)
    const snap = await requestRef.get()
    if (!snap.exists || snap.get('type') !== 'withdrawal') throw new HttpsError('not-found', 'Withdrawal request not found.')
    const uid = snap.get('uid')
    const amountUnits = BigInt(snap.get('amountUnits'))
    const walletRef = db.collection('wallets').doc(uid)
    const txRef = walletRef.collection('transactions').doc(requestId)
    await db.runTransaction(async tx => {
      const [requestSnap, walletSnap, txSnap] = await Promise.all([tx.get(requestRef), tx.get(walletRef), tx.get(txRef)])
      if (!requestSnap.exists || requestSnap.get('status') !== 'pending' || !txSnap.exists) throw new HttpsError('failed-precondition', 'This request has already been reviewed.')
      if (decision === 'reject') {
        const current = BigInt(walletSnap.exists ? (walletSnap.get('balanceUnits') || '0') : '0')
        tx.set(walletRef, { balanceUnits: unitsString(current + amountUnits), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
        tx.update(txRef, { status: 'rejected', direction: 'credit', reviewedAt: FieldValue.serverTimestamp() })
        tx.update(requestRef, { status: 'rejected', reviewedAt: FieldValue.serverTimestamp(), reviewedBy: request.auth.uid })
      } else {
        tx.update(txRef, { status: 'approved', reviewedAt: FieldValue.serverTimestamp() })
        tx.update(requestRef, { status: 'approved', reviewedAt: FieldValue.serverTimestamp(), reviewedBy: request.auth.uid })
      }
    })
    return { requestId, status: decision === 'approve' ? 'approved' : 'rejected' }
  } catch (error) { return safeMessage(error) }
})
