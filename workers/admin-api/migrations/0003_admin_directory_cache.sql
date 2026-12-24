ALTER TABLE account_directory
  ADD COLUMN admin_verified_at TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_account_directory_admin_cache
  ON account_directory(uid, admin_verified_at);
