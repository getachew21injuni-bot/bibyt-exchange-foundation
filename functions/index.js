const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');

initializeApp();
const db = getFirestore();
const REGION = 'us-central1';

// These are the only authoritative investment tiers. The client never supplies
// a percentage or duration; the server derives both from the submitted amount.
const TIERS = [
  { min: 100, max: 4999.99, rate: 12, seconds: 30, label: '100–4,999.99 USDT' },
  { min: 5000, max: 9999.99, rate: 15, seconds: 60, label: '5,000–9,999.99 USDT' },
  { min: 10000, max: 24999.99, rate: 18, seconds: 90, label: '10,000–24,999.99 USDT' },
  { min: 25000, max: 49999.99, rate: 21, seconds: 120, label: '25,000–49,999.99 USDT' },
  { min: 50000, max: 99999.99, rate: 24, seconds: 180, label: '50,000–99,999.99 USDT' },
  { min: 100000, max: Number.MAX_SAFE_INTEGER, rate: 27, seconds: 360, label: '100,000+ USDT' }
];
const ASSETS = new Set(['BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'DOGE', 'XAUUSD', 'XAUEUR', 'XAUGBP']);
const round2 = value => Math.round((value + Number.EPSILON) * 100) / 100;
const requireUser = request => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in to continue.');
  return request.auth.uid;
};
const requireAdmin = async request => {
  const uid = requireUser(request);
  if (request.auth.token.admin !== true) {
    throw new HttpsError('permission-denied', 'Administrator permission is required.');
  }
  const adminSnap = await db.doc(`admins/${uid}`).get();
  if (!adminSnap.exists || adminSnap.get('enabled') !== true) {
    throw new HttpsError('permission-denied', 'This administrator account is not enabled.');
  }
  return uid;
};

exports.ensureWalletAccount = onCall({ region: REGION, enforceAppCheck: false }, async request => {
  const uid = requireUser(request);
  const walletRef = db.doc(`wallets/${uid}`);
  let created = false;
  await db.runTransaction(async tx => {
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists) {
      tx.create(walletRef, {
        uid, asset: 'USDT', balance: 0, reserved: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      created = true;
    }
  });
  return { success: true, created };
});

exports.createPlanTrade = onCall({ region: REGION, enforceAppCheck: false }, async request => {
  const uid = requireUser(request);
  const amount = Number(request.data?.amount);
  const asset = String(request.data?.asset || '').toUpperCase();
  const side = String(request.data?.side || '').toLowerCase();
  if (!Number.isFinite(amount) || amount < 100 || amount > 100000000 || !ASSETS.has(asset) || !['buy', 'sell'].includes(side)) {
    throw new HttpsError('invalid-argument', 'Enter a valid amount, asset and Buy/Sell direction.');
  }
  const tier = TIERS.find(item => amount >= item.min && amount <= item.max);
  if (!tier) throw new HttpsError('failed-precondition', 'The amount does not match an investment tier.');

  // Lock the selected principal while the trade is active; do not deduct it.
  // Only the plan percentage is applied to balance after admin settlement.
  const riskAmount = round2(amount * tier.rate / 100);
  const walletRef = db.doc(`wallets/${uid}`);
  const tradeRef = db.collection('trades').doc();
  const now = Date.now();
  const expiresAt = Timestamp.fromMillis(now + tier.seconds * 1000);

  await db.runTransaction(async tx => {
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists) {
      throw new HttpsError('failed-precondition', 'No verified server wallet is available for this account.');
    }
    const balance = Number(walletSnap.get('balance'));
    const reserved = Number(walletSnap.get('reserved') || 0);
    if (!Number.isFinite(balance) || !Number.isFinite(reserved) || balance - reserved < amount) {
      throw new HttpsError('failed-precondition', 'Available wallet balance is insufficient for the plan risk amount.');
    }
    tx.update(walletRef, {
      reserved: round2(reserved + amount),
      updatedAt: FieldValue.serverTimestamp()
    });
    tx.create(tradeRef, {
      uid, asset, side, amount: round2(amount), quoteCurrency: 'USDT',
      tierLabel: tier.label, rate: tier.rate, durationSeconds: tier.seconds,
      riskAmount, status: 'active', result: null, profitLoss: null,
      startedAt: Timestamp.fromMillis(now), expiresAt,
      createdAt: FieldValue.serverTimestamp(), settledAt: null, adminUid: null
    });
    tx.create(db.collection('adminAuditLogs').doc(), {
      actorUid: uid, action: 'trade.created', targetId: tradeRef.id,
      createdAt: FieldValue.serverTimestamp(),
      details: { asset, side, amount: round2(amount), rate: tier.rate, durationSeconds: tier.seconds }
    });
  });
  return {
    tradeId: tradeRef.id, status: 'active', asset, side,
    amount: round2(amount), rate: tier.rate, durationSeconds: tier.seconds,
    riskAmount, expiresAt: expiresAt.toMillis()
  };
});

exports.setTradeResult = onCall({ region: REGION, enforceAppCheck: false }, async request => {
  const adminUid = await requireAdmin(request);
  const tradeId = String(request.data?.tradeId || '');
  const result = String(request.data?.result || '').toLowerCase();
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(tradeId) || !['win', 'lose'].includes(result)) {
    throw new HttpsError('invalid-argument', 'Choose a valid trade and Win or Lose result.');
  }
  const tradeRef = db.doc(`trades/${tradeId}`);
  await db.runTransaction(async tx => {
    const tradeSnap = await tx.get(tradeRef);
    if (!tradeSnap.exists) throw new HttpsError('not-found', 'Trade not found.');
    const trade = tradeSnap.data();
    if (trade.status !== 'awaiting_admin_result' && !(trade.status === 'active' && trade.expiresAt?.toMillis() <= Date.now())) {
      throw new HttpsError('failed-precondition', 'This trade has not expired or has already been settled.');
    }
    if (trade.expiresAt.toMillis() > Date.now()) {
      throw new HttpsError('failed-precondition', 'The trade countdown has not expired.');
    }
    const walletRef = db.doc(`wallets/${trade.uid}`);
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists) throw new HttpsError('failed-precondition', 'The user wallet record is missing.');
    const balance = Number(walletSnap.get('balance'));
    const reserved = Number(walletSnap.get('reserved') || 0);
    const riskAmount = Number(trade.riskAmount);
    if (![balance, reserved, riskAmount].every(Number.isFinite) || reserved < Number(trade.amount) || balance < (result === 'lose' ? riskAmount : 0)) {
      throw new HttpsError('failed-precondition', 'Wallet ledger values do not permit safe settlement.');
    }
    const profitLoss = result === 'win' ? riskAmount : -riskAmount;
    const ledgerRef = db.collection('wallets').doc(trade.uid).collection('ledger').doc();
    tx.update(walletRef, {
      balance: round2(balance + profitLoss),
      reserved: round2(reserved - Number(trade.amount)),
      updatedAt: FieldValue.serverTimestamp()
    });
    tx.update(tradeRef, {
      status: 'settled', result, profitLoss,
      settledAt: FieldValue.serverTimestamp(), adminUid
    });
    tx.create(ledgerRef, {
      type: result === 'win' ? 'trade_win' : 'trade_loss',
      amount: profitLoss, asset: 'USDT', tradeId,
      balanceAfter: round2(balance + profitLoss),
      createdAt: FieldValue.serverTimestamp(), actorUid: adminUid
    });
    tx.create(db.collection('adminAuditLogs').doc(), {
      actorUid: adminUid, action: 'trade.result_set', targetId: tradeId,
      createdAt: FieldValue.serverTimestamp(),
      details: { result, profitLoss, uid: trade.uid }
    });
  });
  return { success: true, tradeId, result };
});

exports.listAwaitingAdminTrades = onCall({ region: REGION, enforceAppCheck: false }, async request => {
  await requireAdmin(request);
  const snap = await db.collection('trades')
    .where('status', 'in', ['active', 'awaiting_admin_result'])
    .orderBy('expiresAt', 'asc').limit(100).get();
  const now = Date.now();
  return {
    trades: snap.docs.map(doc => {
      const d = doc.data();
      const expired = d.expiresAt?.toMillis() <= now;
      return {
        id: doc.id, uid: d.uid, asset: d.asset, side: d.side,
        amount: d.amount, rate: d.rate, durationSeconds: d.durationSeconds,
        riskAmount: d.riskAmount, status: expired ? 'awaiting_admin_result' : d.status,
        expiresAt: d.expiresAt?.toMillis() || null
      };
    }).filter(item => item.status === 'awaiting_admin_result')
  };
});

exports.markExpiredTradesForAdmin = onSchedule({ schedule: 'every 1 minutes', region: REGION, timeZone: 'Etc/UTC' }, async () => {
  const now = Timestamp.now();
  const snap = await db.collection('trades').where('status', '==', 'active').limit(400).get();
  const expired = snap.docs.filter(doc => doc.get('expiresAt')?.toMillis() <= now.toMillis());
  for (let i = 0; i < expired.length; i += 400) {
    const batch = db.batch();
    expired.slice(i, i + 400).forEach(doc => batch.update(doc.ref, {
      status: 'awaiting_admin_result', expiredAt: FieldValue.serverTimestamp()
    }));
    await batch.commit();
  }
});