const TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const USERINFO_API = "https://openidconnect.googleapis.com/v1/userinfo";
const REDIRECT_URI = "https://bibyt-admin-api.getachew21-inj-uni.workers.dev/auth/gmail/callback";
const SENDER = "bibytofficialsupport@gmail.com";
const SCOPE = "https://www.googleapis.com/auth/gmail.send";
const IDENTITY_SCOPES = "openid https://www.googleapis.com/auth/userinfo.email";

const enc = new TextEncoder();
const b64url = bytes => {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};
const unb64url = value => {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
};
const html = (message, status = 200) => new Response(
  "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>BIBYT Gmail</title></head><body style=\"font:16px Arial,sans-serif;background:#101318;color:#f5f5f5;padding:40px;max-width:620px;margin:auto\"><h2>BIBYT Support Mail</h2><p>" +
  message + "</p><p>You may close this window and return to BIBYT Admin.</p></body></html>",
  { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } }
);
const jsonError = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};
function requiredSecrets(env) {
  for (const key of ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_STATE_SECRET", "GMAIL_TOKEN_ENCRYPTION_KEY"]) {
    if (!String(env[key] || "").trim()) jsonError("Gmail integration is not configured: missing " + key + ".", 503);
  }
}
async function hmac(secret, value) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(value)));
}
async function signState(env, payload) {
  const data = b64url(enc.encode(JSON.stringify(payload)));
  return data + "." + b64url(await hmac(env.GMAIL_STATE_SECRET, data));
}
async function verifyState(env, state) {
  const parts = String(state || "").split(".");
  if (parts.length !== 2) jsonError("Invalid or expired Gmail authorization state.", 400);
  const key = await crypto.subtle.importKey("raw", enc.encode(env.GMAIL_STATE_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("HMAC", key, unb64url(parts[1]), enc.encode(parts[0]));
  if (!valid) jsonError("Invalid or expired Gmail authorization state.", 400);
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(unb64url(parts[0]))); } catch { jsonError("Invalid Gmail authorization state.", 400); }
  if (!payload?.uid || !Number.isFinite(payload.exp) || payload.exp < Date.now() || payload.exp > Date.now() + 11 * 60 * 1000) {
    jsonError("Gmail authorization state expired. Start the connection again.", 400);
  }
  return payload;
}
async function encryptionKey(secret) {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptToken(env, token) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(env.GMAIL_TOKEN_ENCRYPTION_KEY);
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(token));
  return { refreshTokenCiphertext: b64url(cipher), refreshTokenIv: b64url(iv) };
}
async function decryptToken(env, record) {
  const key = await encryptionKey(env.GMAIL_TOKEN_ENCRYPTION_KEY);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64url(record.refreshTokenIv) }, key, unb64url(record.refreshTokenCiphertext));
  return new TextDecoder().decode(plain);
}
async function exchangeCode(env, code) {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET,
      redirect_uri: REDIRECT_URI, grant_type: "authorization_code"
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) jsonError("Google could not complete Gmail authorization: " + (data.error_description || data.error || "token exchange failed"), 502);
  if (!String(data.scope || "").split(" ").includes(SCOPE)) jsonError("Google did not grant the Gmail send permission.", 403);
  return data;
}
async function getGmailAccessToken(env, refreshToken) {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET,
      refresh_token: refreshToken, grant_type: "refresh_token"
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) jsonError("Gmail authorization expired or was revoked. Reconnect the support mailbox.", 401);
  return data.access_token;
}
function encodeHeader(value) {
  return "=?UTF-8?B?" + btoa(unescape(encodeURIComponent(value))) + "?=";
}
function rawMessage(to, subject, text) {
  const safeTo = to.replace(/[\r\n]/g, "");
  const safeSubject = subject.replace(/[\r\n]/g, " ").slice(0, 200);
  const message = [
    "From: BIBYT Support <" + SENDER + ">",
    "To: " + safeTo,
    "Subject: " + encodeHeader(safeSubject),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    btoa(unescape(encodeURIComponent(text)))
  ].join("\r\n");
  return b64url(enc.encode(message));
}

export async function handleGmailCallback(request, env, { getDocument, createDocument, patchDocument, createAudit }) {
  const url = new URL(request.url);
  if (request.method !== "GET") return html("This callback only accepts Google's authorization response.", 405);
  if (url.searchParams.get("error")) return html("Google authorization was not completed. Return to BIBYT Admin and try again.", 400);
  try {
    requiredSecrets(env);
    const payload = await verifyState(env, url.searchParams.get("state"));
    const admin = await getDocument(env, "admins", payload.uid);
    if (!admin || admin.enabled !== true) return html("This administrator account is no longer authorized.", 403);
    const code = url.searchParams.get("code");
    if (!code) return html("Google did not return an authorization code.", 400);
    const token = await exchangeCode(env, code);
    const profileResponse = await fetch(USERINFO_API, { headers: { Authorization: "Bearer " + token.access_token } });
    const profile = await profileResponse.json().catch(() => ({}));
    if (!profileResponse.ok || String(profile.email || "").toLowerCase() !== SENDER || profile.email_verified !== true) {
      return html("Please authorize using the verified Google account bibytofficialsupport@gmail.com, then try again.", 403);
    }
    if (!token.refresh_token) return html("Google did not provide a refresh token. Reconnect and approve the requested access when prompted.", 400);
    const encrypted = await encryptToken(env, token.refresh_token);
    const current = await getDocument(env, "gmailOAuth", "support-mailbox");
    const record = {
      ...encrypted, sender: SENDER, connected: true, connectedBy: payload.uid,
      connectedAt: new Date().toISOString(), scope: token.scope || SCOPE
    };
    if (current) await patchDocument(env, "gmailOAuth", "support-mailbox", record);
    else await createDocument(env, "gmailOAuth", record, "support-mailbox");
    await createAudit(env, payload.uid, "gmail.mailbox_connected", "support-mailbox", { sender: SENDER });
    return html("The BIBYT support mailbox (" + SENDER + ") is connected successfully.");
  } catch (error) {
    return html("Gmail connection failed: " + String(error.message || "Unexpected error").replace(/[<>&"]/g, ""), error.status || 400);
  }
}

export async function sendGmailMessage(env, deps, to, subject, text) {
  requiredSecrets(env);
  const recipient = String(to || "").trim();
  const title = String(subject || "").trim();
  const message = String(text || "").trim();
  if (!recipient || recipient.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient)) jsonError("Enter one valid recipient email address.");
  if (!title || title.length > 200 || /[\r\n]/.test(title)) jsonError("Enter a valid email subject (maximum 200 characters).");
  if (!message || message.length > 20000) jsonError("Enter an email message (maximum 20,000 characters).");
  const record = await deps.getDocument(env, "gmailOAuth", "support-mailbox");
  if (!record?.connected || !record.refreshTokenCiphertext || !record.refreshTokenIv) jsonError("Connect the BIBYT support Gmail mailbox before sending.", 409);
  let refreshToken;
  try { refreshToken = await decryptToken(env, record); }
  catch { jsonError("The stored Gmail credential could not be decrypted. Reconnect the support mailbox.", 409); }
  const accessToken = await getGmailAccessToken(env, refreshToken);
  const response = await fetch(GMAIL_API, {
    method: "POST",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: rawMessage(recipient, title, message) })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) jsonError("Gmail could not send the message: " + (result.error?.message || "send failed"), response.status === 401 ? 401 : 502);
  return { messageId: result.id || null, from: SENDER, to: recipient };
}

export async function handleGmailAdmin(request, env, url, admin, deps) {
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/admin/gmail/status" && request.method === "GET") {
    const record = await deps.getDocument(env, "gmailOAuth", "support-mailbox");
    return { success: true, connected: Boolean(record?.connected), sender: record?.connected ? SENDER : null };
  }
  if (path === "/admin/gmail/connect" && request.method === "GET") {
    requiredSecrets(env);
    const state = await signState(env, { uid: admin.uid, exp: Date.now() + 10 * 60 * 1000, nonce: crypto.randomUUID() });
    const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    auth.search = new URLSearchParams({
      client_id: env.GMAIL_CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: "code",
      scope: SCOPE + " " + IDENTITY_SCOPES, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state
    }).toString();
    return { success: true, authorizationUrl: auth.toString() };
  }
  if (path === "/admin/gmail/send" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const result = await sendGmailMessage(env, deps, body.to, body.subject, body.text || body.message);
    await deps.createAudit(env, admin.uid, "gmail.support_email_sent", result.messageId || "gmail-message", { to: result.to, subject: String(body.subject || "").slice(0, 200) });
    return { success: true, ...result };
  }
  return null;
}
