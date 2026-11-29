// Express application: JSON API under /api and the static page from /public.

const path = require('path');
const express = require('express');
const { runBacktest } = require('./backtest');
const { validateBacktestInput } = require('./validate');

// Shape one backtest_runs row (joined with assets) as the JSON the page uses.
// The verdict is derived from stored integers, so it never drifts from the numbers.
function toRunJson(row) {
  let verdict = null;
  if (row.quoted_premium_bps !== null) {
    verdict = row.quoted_premium_bps >= row.breakeven_bps ? 'covers' : 'below';
  }
  return {
    id: row.id,
    assetId: row.asset_id,
    symbol: row.symbol,
    otmBps: row.otm_bps,
    holdDays: row.hold_days,
    quotedPremiumBps: row.quoted_premium_bps,
    windowCount: row.window_count,
    breachCount: row.breach_count,
    breachRateBps: row.breach_rate_bps,
    avgShortfallBps: row.avg_shortfall_bps,
    breakevenBps: row.breakeven_bps,
    breakevenAnnualBps: row.breakeven_annual_bps,
    verdict,
    dataFrom: row.data_from,
    dataTo: row.data_to,
    createdAt: row.created_at,
  };
}

function createApp(db) {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const RUN_SELECT = `SELECT r.*, a.symbol FROM backtest_runs r JOIN assets a ON a.id = r.asset_id`;

  // GET /api/assets: assets with their price date range and number of closes
  app.get('/api/assets', (req, res) => {
    const assets = db
      .prepare(
        `SELECT a.id, a.symbol, a.name,
                a.asset_class      AS assetClass,
                a.periods_per_year AS periodsPerYear,
                MIN(p.trade_date)  AS firstDate,
                MAX(p.trade_date)  AS lastDate,
                COUNT(p.id)        AS priceCount
         FROM assets a
         LEFT JOIN daily_prices p ON p.asset_id = a.id
         GROUP BY a.id
         ORDER BY a.symbol`
      )
      .all();
    res.json(assets);
  });

  // POST /api/backtests: validate, compute from stored prices, save, return the run
  app.post('/api/backtests', (req, res) => {
    const { errors, value } = validateBacktestInput(req.body);
    if (errors.length > 0) {
      return res.status(400).json({ error: 'Please fix the highlighted fields.', details: errors });
    }

    const asset = db.prepare('SELECT * FROM assets WHERE id = ?').get(value.assetId);
    if (!asset) {
      return res.status(404).json({ error: `Asset ${value.assetId} was not found.` });
    }

    const prices = db
      .prepare('SELECT trade_date, close_cents FROM daily_prices WHERE asset_id = ? ORDER BY trade_date')
      .all(asset.id);
    if (prices.length <= value.holdDays) {
      return res.status(422).json({
        error: `${asset.symbol} has ${prices.length} daily closes. A ${value.holdDays}-day holding period needs at least ${value.holdDays + 1}.`,
      });
    }

    const result = runBacktest(
      prices.map((p) => p.close_cents),
      value.otmBps,
      value.holdDays,
      asset.periods_per_year
    );

    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO backtest_runs
           (asset_id, otm_bps, hold_days, quoted_premium_bps,
            window_count, breach_count, breach_rate_bps, avg_shortfall_bps,
            breakeven_bps, breakeven_annual_bps, data_from, data_to)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        asset.id, value.otmBps, value.holdDays, value.quotedPremiumBps,
        result.windowCount, result.breachCount, result.breachRateBps, result.avgShortfallBps,
        result.breakevenBps, result.breakevenAnnualBps,
        prices[0].trade_date, prices[prices.length - 1].trade_date
      );

    // Return the row as stored, so the page shows exactly what the database holds
    const saved = db.prepare(`${RUN_SELECT} WHERE r.id = ?`).get(lastInsertRowid);
    res.status(201).json(toRunJson(saved));
  });

  // GET /api/backtests: saved runs, newest first
  app.get('/api/backtests', (req, res) => {
    const rows = db.prepare(`${RUN_SELECT} ORDER BY r.id DESC`).all();
    res.json(rows.map(toRunJson));
  });

  // DELETE /api/backtests/:id: 204 if deleted, 404 if there is no such run
  app.delete('/api/backtests/:id', (req, res) => {
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Run id must be a positive whole number.' });
    }
    const { changes } = db.prepare('DELETE FROM backtest_runs WHERE id = ?').run(Number(req.params.id));
    if (changes === 0) {
      return res.status(404).json({ error: `Backtest run ${req.params.id} was not found.` });
    }
    res.status(204).end();
  });

  // Any other /api path
  app.use('/api', (req, res) => {
    res.status(404).json({ error: `No API endpoint ${req.method} ${req.originalUrl}` });
  });

  // Error handler: malformed JSON -> 400, anything unexpected -> 500
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body is not valid JSON.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Unexpected server error.' });
  });

  return app;
}

module.exports = { createApp };
