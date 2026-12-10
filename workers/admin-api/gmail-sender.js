let cachedAccessToken = "";
let cachedAccessTokenExpiry = 0;

const configured = env => Boolean(
  env.GMAIL_CLIENT_ID &&
  env.GMAIL_CLIENT_SECRET &&
  env.GMAIL_REFRESH_TOKEN &&
  String(env.BIBYT_SUPPORT_EMAIL || "").toLowerCase() === "bibytofficialsupport@gmail.com"
);

const base64Url = value => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\\+/g, "-").replace(/\\//g, "_");
};

function encodedHeader(value) {
  const clean = String(value || "").replace(/[\\r\\n]+/g, " ").trim();
  return /^[\\x20-\\x7E]*$/.test(clean)
    ? clean
    : "=?UTF-8?B?" + btoa(unescape(encodeURIComponent(clean))) + "?=";
}

async function getGmailAccessToken(env) {
  if (cachedAccessToken && Date.now() < cachedAccessTokenExpiry) return cachedAccessToken;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GMAIL_CLIENT_ID,
      client_secret: env.GMAIL_CLIENT_SECRET,
      refresh_token: env.GMAIL_REFRESH_TOKEN,
      grant_type: "refresh_token"
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    cachedAccessToken = "";
    cachedAccessTokenExpiry = 0;
    throw new Error("Gmail authorization failed. Reconnect the BIBYT support mailbox in Google OAuth.");
  }
  cachedAccessToken = data.access_token;
  cachedAccessTokenExpiry = Date.now() + Math.max(60, Number(data.expires_in || 3600) - 120) * 1000;
  return cachedAccessToken;
}

export function isGmailConfigured(env) {
  return configured(env);
}

export async function sendGmailEmail(env, { to, subject, text }) {
  if (!configured(env)) throw new Error("BIBYT Gmail sending is not configured.");
  const recipient = String(to || "").trim();
  if (!/^[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+$/.test(recipient)) throw new Error("Recipient email address is invalid.");
  const sender = "BIBYT Support <bibytofficialsupport@gmail.com>";
  const body = String(text || "").replace(/\\r\\n/g, "\\n").replace(/\\r/g, "\\n");
  const mime = [
    "From: " + sender,
    "To: " + recipient,
    "Subject: " + encodedHeader(subject),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    btoa(unescape(encodeURIComponent(body)))
  ].join("\\r\\n");
  const accessToken = await getGmailAccessToken(env);
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + accessToken,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ raw: base64Url(mime) })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.id) {
    const error = new Error("Gmail could not send this message. Check the connected support mailbox and Gmail API access.");
    error.status = response.status >= 500 ? 503 : 400;
    throw error;
  }
  return { id: result.id, threadId: result.threadId || null };
}
