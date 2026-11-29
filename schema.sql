-- Put Strike Breach Backtest: database schema (SQLite)
-- Run with: npm run init-db   (drops and recreates every table, then loads the sample CSVs)
--
-- Money is stored as INTEGER cents and rates as INTEGER basis points
-- (1 bp = 0.01%, so 10% = 1000 bps). No floating-point values are stored.

DROP TABLE IF EXISTS backtest_runs;
DROP TABLE IF EXISTS daily_prices;
DROP TABLE IF EXISTS assets;

CREATE TABLE assets (
  id               INTEGER PRIMARY KEY,
  symbol           TEXT    NOT NULL UNIQUE,
  name             TEXT    NOT NULL,
  asset_class      TEXT    NOT NULL CHECK (asset_class IN ('crypto', 'equity')),
  periods_per_year INTEGER NOT NULL CHECK (periods_per_year IN (252, 365))
);

CREATE TABLE daily_prices (
  id          INTEGER PRIMARY KEY,
  asset_id    INTEGER NOT NULL REFERENCES assets(id),
  trade_date  TEXT    NOT NULL
              CHECK (trade_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  close_cents INTEGER NOT NULL CHECK (close_cents > 0),
  UNIQUE (asset_id, trade_date)
);

CREATE TABLE backtest_runs (
  id                   INTEGER PRIMARY KEY,
  asset_id             INTEGER NOT NULL REFERENCES assets(id),
  otm_bps              INTEGER NOT NULL CHECK (otm_bps BETWEEN 100 AND 5000),
  hold_days            INTEGER NOT NULL CHECK (hold_days BETWEEN 1 AND 90),
  quoted_premium_bps   INTEGER CHECK (quoted_premium_bps IS NULL
                                      OR quoted_premium_bps BETWEEN 0 AND 10000),
  window_count         INTEGER NOT NULL CHECK (window_count >= 1),
  breach_count         INTEGER NOT NULL CHECK (breach_count BETWEEN 0 AND window_count),
  breach_rate_bps      INTEGER NOT NULL CHECK (breach_rate_bps BETWEEN 0 AND 10000),
  avg_shortfall_bps    INTEGER NOT NULL CHECK (avg_shortfall_bps >= 0),
  breakeven_bps        INTEGER NOT NULL CHECK (breakeven_bps >= 0),
  breakeven_annual_bps INTEGER NOT NULL CHECK (breakeven_annual_bps >= 0),
  data_from            TEXT    NOT NULL,
  data_to              TEXT    NOT NULL,
  created_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
