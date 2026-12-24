import test from "node:test";
import assert from "node:assert/strict";
import { syncAccountDirectory, getCachedAdminDirectoryRecord } from "../account-directory.js";

function createDbMock() {
  const calls = [];
  const thisDb = { cachedRow: null };
  return {
    calls,
    get cachedRow() { return thisDb.cachedRow; },
    set cachedRow(value) { thisDb.cachedRow = value; },
    cachedRow: null,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async run() { calls.push({ sql, values }); return { success: true }; },
            async first() { calls.push({ sql, values, read: true }); return thisDb.cachedRow; }
          };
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


test("stores the Firestore admin verification timestamp with the D1 directory row", async () => {
  const db = createDbMock();
  await syncAccountDirectory({ BIBYT_DB: db }, { sub: "admin_cache_uid" }, {
    enabled: true, role: "admin", permissions: ["customers.read"]
  });
  assert.match(db.calls[0].sql, /admin_verified_at/);
  assert.equal(db.calls[0].values[6], 1);
  assert.ok(Date.parse(db.calls[0].values[9]));
});

test("returns only fresh D1 admin verification records", async () => {
  const db = createDbMock();
  db.cachedRow = {
    admin_enabled: 1,
    admin_role: "super_admin",
    admin_permissions_json: '["customers.read"]',
    admin_verified_at: new Date().toISOString()
  };
  const cached = await getCachedAdminDirectoryRecord({ BIBYT_DB: db }, "admin_cache_uid", 60_000);
  assert.equal(cached.enabled, true);
  assert.equal(cached.role, "super_admin");
  assert.deepEqual(cached.permissions, ["customers.read"]);
  db.cachedRow.admin_verified_at = new Date(Date.now() - 61_000).toISOString();
  assert.equal(await getCachedAdminDirectoryRecord({ BIBYT_DB: db }, "admin_cache_uid", 60_000), null);
});

test("does not treat a missing D1 directory row as an admin cache hit", async () => {
  const db = createDbMock();
  assert.equal(await getCachedAdminDirectoryRecord({ BIBYT_DB: db }, "unknown_uid"), null);
});
