import test from "node:test";
import assert from "node:assert/strict";
import { syncAccountDirectory } from "../account-directory.js";

function createDbMock() {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...values) {
          return { async run() { calls.push({ sql, values }); return { success: true }; } };
        }
      };
    }
  };
}

test("syncs a Firebase-authenticated customer into the D1 account directory", async () => {
  const db = createDbMock();
  const account = await syncAccountDirectory({ BIBYT_DB: db }, {
    sub: "customer_uid_123",
    email: "customer@example.com",
    name: "BIBYT Customer",
    email_verified: true,
    auth_time: 1798135200,
    firebase: { sign_in_provider: "password" }
  }, null);

  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0].sql, /INSERT INTO account_directory/);
  assert.match(db.calls[0].sql, /ON CONFLICT\(uid\) DO UPDATE/);
  assert.equal(db.calls[0].values[0], "customer_uid_123");
  assert.equal(db.calls[0].values[1], "customer@example.com");
  assert.equal(db.calls[0].values[2], "BIBYT Customer");
  assert.equal(db.calls[0].values[3], "password");
  assert.equal(db.calls[0].values[4], 1);
  assert.equal(db.calls[0].values[5], "customer");
  assert.equal(db.calls[0].values[6], 0);
  assert.equal(account.accountType, "customer");
  assert.equal(account.adminEnabled, false);
});

test("marks an account as admin only from an enabled Firestore admins record", async () => {
  const db = createDbMock();
  const account = await syncAccountDirectory({ BIBYT_DB: db }, {
    sub: "admin_uid_456",
    email: "admin@example.com",
    firebase: { sign_in_provider: "password" }
  }, { enabled: true, role: "super_admin", permissions: ["customers.read", "customers.manage"] });

  assert.equal(db.calls[0].values[5], "admin");
  assert.equal(db.calls[0].values[6], 1);
  assert.equal(db.calls[0].values[7], "super_admin");
  assert.deepEqual(JSON.parse(db.calls[0].values[8]), ["customers.read", "customers.manage"]);
  assert.equal(account.adminEnabled, true);
});

test("does not grant admin status from disabled or missing Firestore records", async () => {
  for (const record of [null, { enabled: false, role: "super_admin", permissions: ["*"] }]) {
    const db = createDbMock();
    const account = await syncAccountDirectory({ BIBYT_DB: db }, { sub: "ordinary_user" }, record);
    assert.equal(db.calls[0].values[5], "customer");
    assert.equal(db.calls[0].values[6], 0);
    assert.equal(db.calls[0].values[7], "");
    assert.deepEqual(JSON.parse(db.calls[0].values[8]), []);
    assert.equal(account.adminEnabled, false);
  }
});

test("rejects missing D1 and malformed Firebase UIDs", async () => {
  await assert.rejects(() => syncAccountDirectory({}, { sub: "valid_uid" }), /D1 account directory/);
  await assert.rejects(() => syncAccountDirectory({ BIBYT_DB: createDbMock() }, { sub: "../bad" }), /UID is invalid/);
});
