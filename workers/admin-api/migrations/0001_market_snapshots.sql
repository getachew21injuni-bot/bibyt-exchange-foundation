-- Supporting market history only. Firestore remains authoritative for
-- customer accounts, balances, deposits, withdrawals, orders and financial ledgers.
CREATE TABLE IF NOT EXISTS market_snapshot_runs (
  period_start INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  captured_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS market_ticker_snapshots (
  period_start INTEGER NOT NULL,
  symbol TEXT NOT NULL,
  last_price REAL NOT NULL CHECK (last_price > 0),
  price_change_percent REAL,
  quote_volume REAL,
  source TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  PRIMARY KEY (period_start, symbol)
);

CREATE INDEX IF NOT EXISTS idx_market_ticker_snapshots_symbol_period
  ON market_ticker_snapshots (symbol, period_start DESC);
