-- BIBYT financial core, phase 1.
-- D1 stores canonical integer minor units. Raw Firestore documents are retained
-- during migration for audit/reconciliation; this migration does not import data
-- or change the live Worker read/write path.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallets (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  asset TEXT NOT NULL,
  decimals INTEGER NOT NULL CHECK (decimals BETWEEN 0 AND 18),
  balance_units INTEGER NOT NULL,
  reserved_units INTEGER NOT NULL DEFAULT 0,
  source_update_time TEXT,
  source_created_at TEXT,
  updated_at TEXT NOT NULL,
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_wallets_uid ON wallets(uid);

CREATE TABLE IF NOT EXISTS wallet_ledger (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  wallet_id TEXT,
  asset TEXT NOT NULL,
  decimals INTEGER NOT NULL CHECK (decimals BETWEEN 0 AND 18),
  entry_type TEXT NOT NULL,
  delta_units INTEGER NOT NULL,
  amount_units INTEGER,
  balance_after_units INTEGER,
  reserved_delta_units INTEGER NOT NULL DEFAULT 0,
  reserved_after_units INTEGER,
  related_id TEXT,
  status TEXT NOT NULL DEFAULT 'settled',
  created_at TEXT NOT NULL,
  source_update_time TEXT,
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_uid_created ON wallet_ledger(uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_related ON wallet_ledger(related_id);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_wallet_created ON wallet_ledger(wallet_id, created_at DESC);

CREATE TABLE IF NOT EXISTS wallet_requests (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('deposit','withdrawal')),
  asset TEXT NOT NULL,
  amount_text TEXT NOT NULL,
  status TEXT NOT NULL,
  network TEXT,
  txid TEXT,
  payout_txid TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  source_update_time TEXT,
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_wallet_requests_uid_type_created ON wallet_requests(uid, request_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_requests_status_type ON wallet_requests(status, request_type);

CREATE TABLE IF NOT EXISTS deposit_tx_index (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  network TEXT NOT NULL,
  txid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  source_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_deposit_tx_network_txid ON deposit_tx_index(network, txid);

CREATE TABLE IF NOT EXISTS wallet_transfers (
  id TEXT PRIMARY KEY,
  sender_uid TEXT NOT NULL,
  recipient_uid TEXT NOT NULL,
  asset TEXT NOT NULL,
  amount_text TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_wallet_transfers_sender ON wallet_transfers(sender_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_transfers_recipient ON wallet_transfers(recipient_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS wallet_conversions (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  from_asset TEXT NOT NULL,
  to_asset TEXT NOT NULL,
  from_amount_text TEXT NOT NULL,
  to_amount_text TEXT NOT NULL,
  rate_text TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_wallet_conversions_uid_created ON wallet_conversions(uid, created_at DESC);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  market TEXT NOT NULL,
  side TEXT NOT NULL,
  order_type TEXT NOT NULL,
  status TEXT NOT NULL,
  base_asset TEXT NOT NULL,
  quote_asset TEXT NOT NULL,
  price_text TEXT,
  quantity_text TEXT NOT NULL,
  filled_quantity_text TEXT NOT NULL DEFAULT '0',
  remaining_quantity_text TEXT NOT NULL,
  reserved_asset TEXT,
  reserved_amount_text TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  source_update_time TEXT,
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_orders_uid_created ON orders(uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_book ON orders(market, status, side, created_at);

CREATE TABLE IF NOT EXISTS trade_fills (
  id TEXT PRIMARY KEY,
  maker_order_id TEXT NOT NULL,
  taker_order_id TEXT NOT NULL,
  buyer_uid TEXT NOT NULL,
  seller_uid TEXT NOT NULL,
  market TEXT NOT NULL,
  price_text TEXT NOT NULL,
  quantity_text TEXT NOT NULL,
  quote_amount_text TEXT NOT NULL,
  status TEXT NOT NULL,
  execution_mode TEXT,
  created_at TEXT NOT NULL,
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_trade_fills_buyer ON trade_fills(buyer_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trade_fills_seller ON trade_fills(seller_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trade_fills_market ON trade_fills(market, created_at DESC);

CREATE TABLE IF NOT EXISTS quick_trades (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  asset TEXT NOT NULL,
  side TEXT NOT NULL,
  status TEXT NOT NULL,
  amount_text TEXT NOT NULL,
  entry_price_text TEXT,
  exit_price_text TEXT,
  pnl_text TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  source_update_time TEXT,
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_quick_trades_due ON quick_trades(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_quick_trades_uid_created ON quick_trades(uid, created_at DESC);

CREATE TABLE IF NOT EXISTS trade_ledger (
  id TEXT PRIMARY KEY,
  uid TEXT,
  trade_id TEXT,
  order_id TEXT,
  fill_id TEXT,
  entry_type TEXT NOT NULL,
  asset TEXT,
  amount_text TEXT,
  created_at TEXT NOT NULL,
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_trade_ledger_uid_created ON trade_ledger(uid, created_at DESC);

CREATE TABLE IF NOT EXISTS financial_idempotency (
  idempotency_key TEXT PRIMARY KEY,
  operation TEXT NOT NULL,
  uid TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS financial_audit (
  id TEXT PRIMARY KEY,
  actor_uid TEXT,
  target_uid TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  created_at TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  legacy_document_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_financial_audit_target_created ON financial_audit(target_uid, created_at DESC);

-- Immutable source snapshots staged from Firestore before normalization/cutover.
-- Multiple versions of the same Firestore document are retained by source_hash.
CREATE TABLE IF NOT EXISTS financial_migration_source (
  source_key TEXT PRIMARY KEY,
  collection_name TEXT NOT NULL,
  source_document_id TEXT NOT NULL,
  source_update_time TEXT,
  source_create_time TEXT,
  source_hash TEXT NOT NULL,
  source_document_json TEXT NOT NULL,
  imported_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_financial_migration_source_doc
  ON financial_migration_source(collection_name, source_document_id, source_update_time);

-- Explicitly records records that could not be safely normalized or reconciled.
CREATE TABLE IF NOT EXISTS financial_migration_issues (
  issue_id TEXT PRIMARY KEY,
  collection_name TEXT NOT NULL,
  source_document_id TEXT NOT NULL,
  source_hash TEXT,
  issue_code TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'open',
  detected_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_financial_migration_issues_status
  ON financial_migration_issues(status, collection_name);
CREATE INDEX IF NOT EXISTS idx_financial_migration_issues_source
  ON financial_migration_issues(collection_name, source_document_id);
