CREATE TABLE IF NOT EXISTS account_directory (
  uid TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  auth_provider TEXT NOT NULL DEFAULT 'unknown',
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  account_type TEXT NOT NULL DEFAULT 'customer' CHECK (account_type IN ('customer', 'admin')),
  admin_enabled INTEGER NOT NULL DEFAULT 0 CHECK (admin_enabled IN (0, 1)),
  admin_role TEXT NOT NULL DEFAULT '',
  admin_permissions_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  last_authenticated_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_account_directory_email
  ON account_directory(email COLLATE NOCASE);

CREATE INDEX IF NOT EXISTS idx_account_directory_type_updated
  ON account_directory(account_type, updated_at DESC);
