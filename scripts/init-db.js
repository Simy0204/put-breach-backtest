// Creates a clean sample database: runs schema.sql (drops and recreates all
// tables, so saved backtest runs are cleared) and loads the fictional price CSVs.
//
// Usage: npm run init-db

const fs = require('fs');
const path = require('path');
const { openDb, DB_PATH } = require('../src/db');
const { readPriceCsv } = require('../src/csv');

const ROOT = path.join(__dirname, '..');

// Fictional sample assets (one currency: USD)
const ASSETS = [
  {
    symbol: 'DEMO-CRYPTO',
    name: 'Demo crypto coin (fictional)',
    assetClass: 'crypto',
    periodsPerYear: 365,
    file: 'data/DEMO-CRYPTO.csv',
  },
  {
    symbol: 'TEST-8',
    name: 'Eight-day hand-check series (fictional)',
    assetClass: 'equity',
    periodsPerYear: 252,
    file: 'data/TEST-8.csv',
  },
];

function main() {
  const db = openDb();
  db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));

  const insertAsset = db.prepare(
    `INSERT INTO assets (symbol, name, asset_class, periods_per_year)
     VALUES (?, ?, ?, ?)`
  );
  const insertPrice = db.prepare(
    `INSERT INTO daily_prices (asset_id, trade_date, close_cents) VALUES (?, ?, ?)`
  );

  // One transaction: either every row loads or nothing does
  db.exec('BEGIN');
  try {
    for (const asset of ASSETS) {
      const rows = readPriceCsv(path.join(ROOT, asset.file));
      const { lastInsertRowid: assetId } = insertAsset.run(
        asset.symbol, asset.name, asset.assetClass, asset.periodsPerYear
      );
      for (const row of rows) {
        insertPrice.run(assetId, row.tradeDate, row.closeCents);
      }
      console.log(`Loaded ${asset.symbol}: ${rows.length} daily closes`);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    db.close();
  }
  console.log(`Sample database ready: ${DB_PATH}`);
}

try {
  main();
} catch (err) {
  console.error(`init-db failed: ${err.message}`);
  process.exit(1);
}
