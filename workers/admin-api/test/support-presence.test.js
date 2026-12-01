import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCustomerPresenceUpdate,
  buildAdminPresenceUpdate
} from "../support-presence.js";

const thread = { id:"thread-1", uid:"customer-1", status:"open" };
const now = "2026-12-01T19:55:00.000Z";

test("customer can publish online and typing presence only on their own open thread", () => {
  assert.deepEqual(
    buildCustomerPresenceUpdate(thread, "customer-1", { online:true, typing:true }, now),
    { userOnline:true, userTyping:true, userLastSeen:now }
  );
});

test("customer idle presence clears typing while remaining online", () => {
  assert.deepEqual(
    buildCustomerPresenceUpdate(thread, "customer-1", { online:true, typing:false }, now),
    { userOnline:true, userTyping:false, userLastSeen:now }
  );
});

test("customer offline presence clears both online and typing", () => {
  assert.deepEqual(
    buildCustomerPresenceUpdate(thread, "customer-1", { online:false, typing:true }, now),
    { userOnline:false, userTyping:false, userLastSeen:now }
  );
});

test("another customer cannot update someone else's presence", () => {
  assert.equal(buildCustomerPresenceUpdate(thread, "customer-2", { online:true, typing:true }, now), null);
});

test("closed or missing customer threads cannot publish presence", () => {
  assert.equal(buildCustomerPresenceUpdate({ ...thread, status:"closed" }, "customer-1", {}, now), null);
  assert.equal(buildCustomerPresenceUpdate(null, "customer-1", {}, now), null);
});

test("authenticated admin presence records online, typing and assignment", () => {
  assert.deepEqual(
    buildAdminPresenceUpdate(thread, "admin-1", { online:true, typing:true }, now),
    { adminOnline:true, adminTyping:true, adminLastSeen:now, assignedTo:"admin-1" }
  );
});

test("admin offline presence clears typing and records offline state", () => {
  assert.deepEqual(
    buildAdminPresenceUpdate(thread, "admin-1", { online:false, typing:true }, now),
    { adminOnline:false, adminTyping:false, adminLastSeen:now, assignedTo:"admin-1" }
  );
});

test("missing thread or authenticated admin identity is rejected", () => {
  assert.equal(buildAdminPresenceUpdate(null, "admin-1", {}, now), null);
  assert.equal(buildAdminPresenceUpdate(thread, "", {}, now), null);
});
