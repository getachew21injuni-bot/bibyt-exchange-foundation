import test from "node:test";
import assert from "node:assert/strict";
import { isGmailConfigured, sendGmailEmail } from "../gmail-sender.js";

const env = {
  GMAIL_CLIENT_ID: "client-id",
  GMAIL_CLIENT_SECRET: "client-secret",
  GMAIL_REFRESH_TOKEN: "refresh-token",
  BIBYT_SUPPORT_EMAIL: "bibytofficialsupport@gmail.com"
};

test("Gmail sender remains disabled until all credentials and sender are configured", () => {
  assert.equal(isGmailConfigured(env), true);
  assert.equal(isGmailConfigured({ ...env, GMAIL_REFRESH_TOKEN: "" }), false);
  assert.equal(isGmailConfigured({ ...env, BIBYT_SUPPORT_EMAIL: "other@example.com" }), false);
});

test("Gmail sender refreshes OAuth token and submits a MIME message", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes("oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "access-token", expires_in: 3600 }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: "gmail-message-id", threadId: "gmail-thread-id" }), { status: 200 });
  };
  try {
    const result = await sendGmailEmail(env, {
      to: "customer@example.com",
      subject: "BIBYT account update",
      text: "Your account update is ready."
    });
    assert.equal(result.id, "gmail-message-id");
    assert.equal(calls.length, 2);
    assert.match(calls[1].url, /gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\/send$/);
    const payload = JSON.parse(calls[1].options.body);
    assert.ok(payload.raw);
    assert.equal(calls[1].options.headers.Authorization, "Bearer access-token");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
