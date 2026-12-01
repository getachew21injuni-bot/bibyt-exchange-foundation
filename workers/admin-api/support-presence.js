export function buildCustomerPresenceUpdate(thread, uid, body = {}, now = new Date().toISOString()) {
  if (!thread || !uid || thread.uid !== uid || thread.status === "closed") return null;
  const online = body.online !== false;
  return {
    userOnline: online,
    userTyping: online && body.typing === true,
    userLastSeen: now
  };
}

export function buildAdminPresenceUpdate(thread, adminUid, body = {}, now = new Date().toISOString()) {
  if (!thread || !adminUid) return null;
  const online = body.online !== false;
  return {
    adminOnline: online,
    adminTyping: online && body.typing === true,
    adminLastSeen: now,
    assignedTo: adminUid
  };
}
