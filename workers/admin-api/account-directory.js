export async function syncAccountDirectory(env, claims, adminRecord = null) {
  if (!env?.BIBYT_DB) throw new Error("BIBYT D1 account directory is not configured");
  const uid = String(claims?.sub || "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error("Authenticated account UID is invalid");

  const email = String(claims.email || "").trim().slice(0, 320);
  const displayName = String(claims.name || "").trim().slice(0, 160);
  const provider = String(claims.firebase?.sign_in_provider || claims.provider_id || "unknown").slice(0, 80);
  const emailVerified = claims.email_verified === true ? 1 : 0;
  const isAdmin = adminRecord?.enabled === true;
  const adminRole = isAdmin ? String(adminRecord.role || adminRecord.roleName || "admin").slice(0, 80) : "";
  const permissions = isAdmin && Array.isArray(adminRecord.permissions)
    ? adminRecord.permissions.filter(value => typeof value === "string").slice(0, 100)
    : [];
  const accountType = isAdmin ? "admin" : "customer";
  const now = new Date().toISOString();
  const authTime = Number(claims.auth_time);
  const authenticatedAt = Number.isFinite(authTime) && authTime > 0
    ? new Date(authTime * 1000).toISOString()
    : now;

  await env.BIBYT_DB.prepare(
    `INSERT INTO account_directory
      (uid, email, display_name, auth_provider, email_verified, account_type,
       admin_enabled, admin_role, admin_permissions_json, admin_verified_at, created_at,
       last_authenticated_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(uid) DO UPDATE SET
       email = excluded.email,
       display_name = CASE WHEN excluded.display_name <> ''
         THEN excluded.display_name ELSE account_directory.display_name END,
       auth_provider = excluded.auth_provider,
       email_verified = excluded.email_verified,
       account_type = excluded.account_type,
       admin_enabled = excluded.admin_enabled,
       admin_role = excluded.admin_role,
       admin_permissions_json = excluded.admin_permissions_json,
       admin_verified_at = excluded.admin_verified_at,
       last_authenticated_at = CASE
         WHEN excluded.last_authenticated_at >= account_directory.last_authenticated_at
         THEN excluded.last_authenticated_at ELSE account_directory.last_authenticated_at END,
       updated_at = excluded.updated_at`
  ).bind(
    uid, email, displayName, provider, emailVerified, accountType,
    isAdmin ? 1 : 0, adminRole, JSON.stringify(permissions),
    now, now, authenticatedAt, now
  ).run();

  return {
    uid, email, displayName, authProvider: provider, emailVerified: !!emailVerified,
    accountType, adminEnabled: isAdmin, adminRole: adminRole || null
  };
}


export async function getCachedAdminDirectoryRecord(env, uid, maxAgeMs = 60_000) {
  if (!env?.BIBYT_DB) return null;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(String(uid || ""))) return null;
  const result = await env.BIBYT_DB.prepare(
    `SELECT admin_enabled, admin_role, admin_permissions_json, admin_verified_at
       FROM account_directory WHERE uid = ? LIMIT 1`
  ).bind(uid).first();
  if (!result?.admin_verified_at) return null;
  const verifiedAt = Date.parse(result.admin_verified_at);
  if (!Number.isFinite(verifiedAt) || Date.now() - verifiedAt < 0 || Date.now() - verifiedAt > maxAgeMs) return null;
  let permissions = [];
  try {
    const parsed = JSON.parse(result.admin_permissions_json || "[]");
    if (Array.isArray(parsed)) permissions = parsed.filter(value => typeof value === "string").slice(0, 100);
  } catch {}
  return {
    enabled: result.admin_enabled === 1,
    role: String(result.admin_role || ""),
    permissions,
    verifiedAt: result.admin_verified_at
  };
}
