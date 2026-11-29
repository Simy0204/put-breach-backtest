// Express application: JSON API under /api and the static page from /public.

const path = require('path');
const express = require('express');

function createApp(db) {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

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
