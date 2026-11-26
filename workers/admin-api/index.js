const PROJECT_ID = "bibyt-exchange";
const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;
const CERT_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ALLOWED_ORIGINS = new Set([
  "https://bibyt-exchange.web.app",
  "https://bibyt-exchange.firebaseapp.com"
]);
const FIRESTORE_ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const IDENTITY_ROOT = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}`;
let firebaseCerts, firebaseCertExpiry = 0, googleToken, googleTokenExpiry = 0, serviceAccount, serviceKey;

const json = (data, status, origin) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Vary": "Origin"
  }
});
const b64url = bytes => {
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const b of a) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};
const decode64url = value => {
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s + "=".repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};
const decodePart = value => JSON.parse(new TextDecoder().decode(decode64url(value)));
const encodePart = value => b64url(new TextEncoder().encode(JSON.stringify(value)));
const pemBytes = pem => {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const raw = atob(body);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};
const readDer = (bytes, offset) => {
  const start = offset, tag = bytes[offset++];
  let length = bytes[offset++];
  if (length & 0x80) {
    const count = length & 0x7f;
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + bytes[offset++];
  }
  const contentStart = offset, end = contentStart + length;
  if (end > bytes.length) throw new Error("Invalid certificate");
  return { tag, start, contentStart, end };
};
function extractPublicKey(pem) {
  const raw = atob(pem.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s/g, ""));
  const der = Uint8Array.from(raw, c => c.charCodeAt(0));
  const cert = readDer(der, 0), tbs = readDer(der, cert.contentStart);
  let offset = tbs.contentStart;
  if (der[offset] === 0xa0) offset = readDer(der, offset).end;
  for (let i = 0; i < 5; i++) offset = readDer(der, offset).end;
  const spki = readDer(der, offset);
  return der.slice(spki.start, spki.end);
}
async function verifyFirebaseToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid token format");
  const header = decodePart(parts[0]), claims = decodePart(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== "RS256" || !header.kid ||
      claims.aud !== PROJECT_ID || claims.iss !== ISSUER ||
      typeof claims.sub !== "string" || !claims.sub ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 300 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now + 300) {
    throw new Error("Invalid Firebase token claims");
  }
  if (!firebaseCerts || Date.now() >= firebaseCertExpiry) {
    const response = await fetch(CERT_URL);
    if (!response.ok) throw new Error("Firebase certificate service unavailable");
    firebaseCerts = await response.json();
    const maxAge = Number((response.headers.get("Cache-Control") || "").match(/max-age=(\d+)/)?.[1] || 3600);
    firebaseCertExpiry = Date.now() + Math.max(60, maxAge - 60) * 1000;
  }
  const cert = firebaseCerts[header.kid];
  if (!cert) { firebaseCerts = null; firebaseCertExpiry = 0; throw new Error("Unknown Firebase signing key"); }
  const key = await crypto.subtle.importKey("spki", extractPublicKey(cert),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key,
    decode64url(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!valid) throw new Error("Firebase token signature invalid");
  return claims;
}
function getServiceAccount(env) {
  if (serviceAccount) return serviceAccount;
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new Error("FIREBASE_SERVICE_ACCOUNT secret is missing");
  serviceAccount = typeof env.FIREBASE_SERVICE_ACCOUNT === "string"
    ? JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) : env.FIREBASE_SERVICE_ACCOUNT;
  if (serviceAccount.project_id !== PROJECT_ID || !serviceAccount.client_email || !serviceAccount.private_key) {
    serviceAccount = null;
    throw new Error("Firebase service account does not match this project");
  }
  return serviceAccount;
}
async function getGoogleAccessToken(env) {
  if (googleToken && Date.now() < googleTokenExpiry) return googleToken;
  const account = getServiceAccount(env);
  if (!serviceKey) serviceKey = await crypto.subtle.importKey(
    "pkcs8", pemBytes(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = encodePart({ alg: "RS256", typ: "JWT" }) + "." + encodePart({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit",
    aud: TOKEN_URL, iat: now, exp: now + 3600
  });
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", serviceKey, new TextEncoder().encode(unsigned));
  const assertion = unsigned + "." + b64url(signature);
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("Google service account authorization failed");
  googleToken = data.access_token;
  googleTokenExpiry = Date.now() + Math.max(60, Number(data.expires_in || 3600) - 120) * 1000;
  return googleToken;
}
const fsValue = value => {
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return value.booleanValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(fsValue);
  if ("mapValue" in value) return fsFields(value.mapValue.fields || {});
  return null;
};
const fsFields = fields => Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [k, fsValue(v)]));
const toFsValue = value => {
  if (value === null) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toFsValue) } };
  if (typeof value === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toFsValue(v)])) } };
  throw new Error("Unsupported Firestore value");
};
const toFsFields = data => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFsValue(v)]));
async function firestoreRequest(env, path, options = {}) {
  const token = await getGoogleAccessToken(env);
  const response = await fetch(FIRESTORE_ROOT + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error?.message || "Firestore request failed");
    error.status = response.status;
    throw error;
  }
  return body;
}
async function getDocument(env, collection, id) {
  try {
    const doc = await firestoreRequest(env, "/" + encodeURIComponent(collection) + "/" + encodeURIComponent(id));
    return { name: doc.name, id: doc.name.split("/").pop(), ...fsFields(doc.fields) };
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}
async function listDocuments(env, collection, pageSize = 100) {
  const out = [];
  let pageToken = "";
  do {
    const qs = new URLSearchParams({ pageSize: String(Math.min(pageSize, 100)) });
    if (pageToken) qs.set("pageToken", pageToken);
    const result = await firestoreRequest(env, "/" + encodeURIComponent(collection) + "?" + qs);
    for (const doc of result.documents || []) out.push({
      id: doc.name.split("/").pop(), ...fsFields(doc.fields)
    });
    pageToken = result.nextPageToken || "";
  } while (pageToken && out.length < pageSize);
  return out;
}
async function patchDocument(env, collection, id, data) {
  const qs = new URLSearchParams();
  for (const key of Object.keys(data)) qs.append("updateMask.fieldPaths", key);
  return firestoreRequest(env, "/" + encodeURIComponent(collection) + "/" + encodeURIComponent(id) + "?" + qs, {
    method: "PATCH", body: JSON.stringify({ fields: toFsFields(data) })
  });
}
async function listAuthUsers(env) {
  const token = await getGoogleAccessToken(env);
  const response = await fetch(IDENTITY_ROOT + "/accounts:batchGet?maxResults=1000", {
    headers: { Authorization: "Bearer " + token }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Firebase Authentication user listing failed");
  return (data.users || []).map(user => ({
    id: user.localId,
    uid: user.localId,
    email: user.email || null,
    displayName: user.displayName || null,
    emailVerified: user.emailVerified === true,
    disabled: user.disabled === true,
    createdAt: user.createdAt || null,
    lastLoginAt: user.lastLoginAt || null
  }));
}
async function upsertUserStatus(env, uid, data) {
  try {
    await patchDocument(env, "users", uid, data);
  } catch (error) {
    if (error.status !== 404) throw error;
    const token = await getGoogleAccessToken(env);
    const qs = new URLSearchParams({ documentId: uid });
    const response = await fetch(FIRESTORE_ROOT + "/users?" + qs, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ fields: toFsFields(data) })
    });
    if (!response.ok) throw new Error("Could not create administrator-managed user profile");
  }
}
async function createAudit(env, actorUid, action, targetId, details = {}) {
  const token = await getGoogleAccessToken(env);
  const response = await fetch(FIRESTORE_ROOT + "/adminAuditLogs", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFsFields({
      actorUid, action, targetId, details,
      createdAt: new Date().toISOString()
    }) })
  });
  if (!response.ok) throw new Error("Could not write administrator audit record");
}
async function syncAdminClaim(env, uid) {
  const token = await getGoogleAccessToken(env);
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const lookup = await fetch(IDENTITY_ROOT + "/accounts:lookup", {
    method: "POST", headers, body: JSON.stringify({ localId: [uid] })
  });
  const lookupData = await lookup.json().catch(() => ({}));
  if (!lookup.ok || !lookupData.users?.[0]) throw new Error("Firebase Authentication user lookup failed");
  let attributes = {};
  try { attributes = JSON.parse(lookupData.users[0].customAttributes || "{}"); } catch {}
  if (attributes.admin === true) return false;
  attributes.admin = true;
  const update = await fetch(IDENTITY_ROOT + "/accounts:update", {
    method: "POST", headers,
    body: JSON.stringify({ localId: uid, customAttributes: JSON.stringify(attributes) })
  });
  if (!update.ok) throw new Error("Could not synchronize Firebase admin claim");
  return true;
}
async function createDocument(env, collection, data) {
  const token = await getGoogleAccessToken(env);
  const response = await fetch(FIRESTORE_ROOT + "/" + encodeURIComponent(collection), {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFsFields(data) })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.name) throw new Error(body.error?.message || "Could not create preview record");
  return body.name.split("/").pop();
}
async function requireUser(request) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) { const e = new Error("Firebase authentication required"); e.status = 401; throw e; }
  return verifyFirebaseToken(match[1]);
}
async function handleTradePreviews(request, env, url, claims) {
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/trade-previews" && request.method === "GET") {
    const items = (await listDocuments(env, "tradePreviews", 1000)).filter(item => item.uid === claims.sub);
    items.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    return { success: true, preview: items[0] || null };
  }
  if (path === "/trade-previews" && request.method === "POST") {
    const body = await readBody(request);
    const amount = Number(body.amount), entryPrice = Number(body.entryPrice);
    const base = String(body.base || "").toUpperCase(), side = String(body.side || "");
    const tiers = [{ min: 100, max: 4999.99, seconds: 30 }, { min: 5000, max: 9999.99, seconds: 60 }, { min: 10000, max: 24999.99, seconds: 90 }, { min: 25000, max: 49999.99, seconds: 120 }, { min: 50000, max: 99999.99, seconds: 180 }, { min: 100000, max: Number.MAX_SAFE_INTEGER, seconds: 360 }];
    const tier = tiers.find(item => amount >= item.min && amount <= item.max);
    if (!/^[A-Z0-9]{2,12}$/.test(base) || !["buy", "sell"].includes(side) || !Number.isFinite(amount) || !tier || Number(body.duration) !== tier.seconds || !Number.isFinite(entryPrice) || entryPrice <= 0) {
      const e = new Error("Trade preview details are invalid or do not match an available plan"); e.status = 400; throw e;
    }
    const items = (await listDocuments(env, "tradePreviews", 1000)).filter(item => item.uid === claims.sub);
    if (items.some(item => item.status === "active" || item.status === "awaiting_admin_result")) {
      const e = new Error("You already have a trade preview awaiting completion or administrator review"); e.status = 409; throw e;
    }
    const now = Date.now();
    const data = { uid: claims.sub, base, side, amount, entryPrice, duration: tier.seconds, status: "active", previewOnly: true, createdAt: now, startedAt: now, expiresAt: now + tier.seconds * 1000 };
    const id = await createDocument(env, "tradePreviews", data);
    return { success: true, preview: { id, ...data } };
  }
  const completeMatch = path.match(/^\/trade-previews\/([^/]+)\/complete$/);
  if (completeMatch && request.method === "POST") {
    const id = decodeURIComponent(completeMatch[1]);
    const current = await getDocument(env, "tradePreviews", id);
    if (!current || current.uid !== claims.sub) { const e = new Error("Trade preview not found"); e.status = 404; throw e; }
    if (current.status !== "active") { const e = new Error("Trade preview is not active"); e.status = 409; throw e; }
    if (Number(current.expiresAt) > Date.now()) { const e = new Error("The preview countdown has not finished"); e.status = 409; throw e; }
    const completedAt = Date.now();
    await patchDocument(env, "tradePreviews", id, { status: "awaiting_admin_result", completedAt });
    return { success: true, preview: { ...current, status: "awaiting_admin_result", completedAt } };
  }
  const e = new Error("Trade preview endpoint not found"); e.status = 404; throw e;
}
async function requireAdmin(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) { const e = new Error("Firebase authentication required"); e.status = 401; throw e; }
  const claims = await verifyFirebaseToken(match[1]);
  const admin = await getDocument(env, "admins", claims.sub);
  if (!admin || admin.enabled !== true) {
    const e = new Error("Administrator access denied: no enabled admins record matches this UID");
    e.status = 403; throw e;
  }
  let claimUpdated = false;
  if (claims.admin !== true) claimUpdated = await syncAdminClaim(env, claims.sub);
  return { claims, uid: claims.sub, email: claims.email || null, claimUpdated };
}
async function readBody(request) {
  const text = await request.text();
  if (text.length > 12000) throw new Error("Request body is too large");
  return text ? JSON.parse(text) : {};
}
const allowedCollections = new Set(["users", "wallets", "walletRequests", "kycRequests", "supportThreads", "trades", "tradeLedger", "adminAuditLogs"]);
async function handleAdmin(request, env, url, admin) {
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/admin/me" && request.method === "GET") {
    return { success: true, authenticated: true, admin: true, uid: admin.uid, email: admin.email, project: PROJECT_ID, claimUpdated: admin.claimUpdated };
  }
  if (path === "/admin/overview" && request.method === "GET") {
    const names = ["users", "walletRequests", "kycRequests", "supportThreads", "trades"];
    const groups = await Promise.all(names.map(name => listDocuments(env, name, 100)));
    const [profileUsers, walletRequests, kycRequests, supportThreads, trades] = groups;
    const users = await listAuthUsers(env);
    return { success: true, counts: {
      users: users.length || profileUsers.length,
      pendingDeposits: walletRequests.filter(x => x.type === "deposit" && x.status === "pending").length,
      pendingWithdrawals: walletRequests.filter(x => x.type === "withdrawal" && x.status === "pending").length,
      pendingKyc: kycRequests.filter(x => x.status === "pending").length,
      openSupport: supportThreads.filter(x => x.status === "open").length,
      activeTrades: trades.filter(x => ["active", "awaiting_admin_result"].includes(x.status)).length
    } };
  }
  const listMatch = path.match(/^\/admin\/(users|wallets|wallet-requests|kyc-requests|support-threads|trades|trade-previews|trade-ledger|audit-logs)$/);
  if (listMatch && request.method === "GET") {
    const collection = ({
      users: "users", wallets: "wallets", "wallet-requests": "walletRequests",
      "kyc-requests": "kycRequests", "support-threads": "supportThreads",
      trades: "trades", "trade-previews": "tradePreviews", "trade-ledger": "tradeLedger", "audit-logs": "adminAuditLogs"
    })[listMatch[1]];
    if (collection === "users") {
      const [authUsers, profiles] = await Promise.all([listAuthUsers(env), listDocuments(env, "users", 1000)]);
      const byUid = new Map(profiles.map(profile => [profile.id, profile]));
      return { success: true, items: authUsers.map(user => {
        const profile = byUid.get(user.uid) || {};
        return { ...profile, ...user, accountStatus: user.disabled ? "suspended" : (profile.accountStatus || "active") };
      }) };
    }
    return { success: true, items: await listDocuments(env, collection, 100) };
  }
  if (request.method === "POST") {
    const body = await readBody(request);
    let match;
    if ((match = path.match(/^\/admin\/users\/([^/]+)\/status$/))) {
      const uid = decodeURIComponent(match[1]);
      if (!["active", "suspended"].includes(body.status)) throw new Error("Status must be active or suspended");
      if (uid === admin.uid && body.status === "suspended") throw new Error("You cannot suspend your own administrator account");
      const targetAdmin = await getDocument(env, "admins", uid);
      if (targetAdmin?.enabled === true) throw new Error("An enabled administrator cannot be suspended from the user list. Use a separately authorized admin-role change.");
      const token = await getGoogleAccessToken(env);
      const response = await fetch(IDENTITY_ROOT + "/accounts:update", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ localId: uid, disableUser: body.status === "suspended" })
      });
      if (!response.ok) throw new Error("Firebase Authentication account status update failed");
      await upsertUserStatus(env, uid, {
        accountStatus: body.status, adminUpdatedAt: new Date().toISOString(), adminUpdatedBy: admin.uid
      });
      await createAudit(env, admin.uid, "user.status_changed", uid, { status: body.status });
      return { success: true, uid, status: body.status };
    }
    if ((match = path.match(/^\/admin\/wallet-requests\/([^/]+)\/review$/))) {
      const id = decodeURIComponent(match[1]);
      if (body.status === "approved") {
        const e = new Error("Approval is disabled until deposit-chain verification and withdrawal payout settlement are connected. No balance or funds have been changed.");
        e.status = 409; throw e;
      }
      if (body.status !== "rejected") throw new Error("Only rejection is currently available for wallet requests");
      const current = await getDocument(env, "walletRequests", id);
      if (!current || current.status !== "pending") throw new Error("Only pending wallet requests can be reviewed");
      await patchDocument(env, "walletRequests", id, {
        status: "rejected", reviewedAt: new Date().toISOString(), reviewedBy: admin.uid,
        adminNote: String(body.adminNote || "").slice(0, 500)
      });
      await createAudit(env, admin.uid, "wallet_request.rejected", id, { uid: current.uid, type: current.type });
      return { success: true, id, status: "rejected" };
    }
    if ((match = path.match(/^\/admin\/kyc-requests\/([^/]+)\/review$/))) {
      const id = decodeURIComponent(match[1]);
      if (!["approved", "rejected"].includes(body.status)) throw new Error("KYC status must be approved or rejected");
      const current = await getDocument(env, "kycRequests", id);
      if (!current || current.status !== "pending") throw new Error("Only pending KYC requests can be reviewed");
      await patchDocument(env, "kycRequests", id, {
        status: body.status, reviewedAt: new Date().toISOString(), reviewedBy: admin.uid,
        adminNote: String(body.adminNote || "").slice(0, 500)
      });
      await createAudit(env, admin.uid, "kyc.reviewed", id, { uid: current.uid, status: body.status });
      return { success: true, id, status: body.status };
    }
    if ((match = path.match(/^\/admin\/trade-previews\/([^/]+)\/result$/))) {
      const id = decodeURIComponent(match[1]);
      const result = String(body.result || "").toUpperCase();
      if (!["WIN", "LOSS"].includes(result)) throw new Error("Preview result must be WIN or LOSS");
      const current = await getDocument(env, "tradePreviews", id);
      if (!current || current.status !== "awaiting_admin_result" || current.previewOnly !== true) { const e = new Error("Only completed, pending trade previews can receive an administrator result"); e.status = 409; throw e; }
      const resultAt = Date.now();
      await patchDocument(env, "tradePreviews", id, { status: "result_ready", result, resultAt, resultBy: admin.uid });
      await createAudit(env, admin.uid, "trade_preview.result_set", id, { uid: current.uid, result });
      return { success: true, id, status: "result_ready", result };
    }
    if ((match = path.match(/^\/admin\/support-threads\/([^/]+)\/status$/))) {
      const id = decodeURIComponent(match[1]);
      if (!["open", "pending", "closed"].includes(body.status)) throw new Error("Invalid support status");
      await patchDocument(env, "supportThreads", id, {
        status: body.status, updatedAt: new Date().toISOString(), assignedTo: admin.uid
      });
      await createAudit(env, admin.uid, "support.status_changed", id, { status: body.status });
      return { success: true, id, status: body.status };
    }
  }
  const e = new Error("Endpoint not found"); e.status = 404; throw e;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const requestOrigin = request.headers.get("Origin") || "";
    if (requestOrigin && !ALLOWED_ORIGINS.has(requestOrigin)) return new Response("Origin not allowed", { status: 403 });
    const origin = ALLOWED_ORIGINS.has(requestOrigin) ? requestOrigin : "https://bibyt-exchange.web.app";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Origin"
    }});
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ success: true, service: "BIBYT Admin API", status: "online", version: "2.0.0" }, 200, origin);
    }
    if (url.pathname.startsWith("/trade-previews")) {
      try {
        const claims = await requireUser(request);
        const result = await handleTradePreviews(request, env, url, claims);
        return json(result, 200, origin);
      } catch (error) {
        const status = error.status || (error.message?.includes("not found") ? 404 : 400);
        return json({ success: false, error: error.message || "Trade preview request failed" }, status, origin);
      }
    }
    if (!url.pathname.startsWith("/admin/")) return json({ success: false, error: "Endpoint not found" }, 404, origin);
    try {
      const admin = await requireAdmin(request, env);
      const result = await handleAdmin(request, env, url, admin);
      return json(result, 200, origin);
    } catch (error) {
      const status = error.status || (error.message?.includes("not found") ? 404 : 400);
      return json({ success: false, error: error.message || "Request failed" }, status, origin);
    }
  }
};
