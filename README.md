# Put Strike Breach Backtest

Full-stack FinTech web app (HTML/CSS/vanilla JS, Node.js + Express, file-backed SQLite) for UCF COP 5818.
Author: Bingchun Chen (individual project).

A retail investor who sells cash-secured puts picks an asset, an out-of-the-money (OTM) distance and a
holding period. The app replays that rule over stored daily closes and reports:

- **Breach rate**: how often the close N days later was below the strike
- **Average shortfall when breached**: how deep the loss was, as % of strike
- **Break-even premium**: the premium (per period and annualized) that would have exactly covered the losses
- **Verdict** (optional): whether a quoted premium covers the historical break-even

Every run is saved in SQLite and listed in a history table with a Delete button. All data is fictional and in USD.
This is an educational tool, not trading advice.

## Prerequisites

- **Node.js 22.13 or newer** (Node 24 LTS recommended), which includes npm. Check with `node -v`.
- Nothing else. SQLite is built into Node.js (`node:sqlite`), so there is no database server to install and no
  native package to compile. Everything is stored in one file, `data/app.db`.
- The npm scripts pass `--disable-warning=ExperimentalWarning` because Node labels `node:sqlite` as experimental.

## Install, initialize, start

```bash
npm install          # installs the only dependency, express
npm run init-db      # create data/app.db and load the sample CSVs
npm start            # start the server
```

Open **http://localhost:3000**. To use another port: `PORT=4000 npm start` (macOS/Linux) or
`$env:PORT=4000; npm start` (Windows PowerShell). No other configuration or secrets are needed.

Stop the server with **Ctrl+C**. Data stays in `data/app.db`, so `npm start` again shows the same saved runs.

> `npm run init-db` **resets** the database: it drops all tables, reloads the sample prices and deletes every
> saved run. Use it to start the tests from a clean state, not between the persistence test steps.

## Run the tests

```bash
npm test             # unit tests: calculation, CSV parsing, validation (Node's built-in test runner)
```

The manual test plan with the sample inputs and expected results is in [docs/TESTING.md](docs/TESTING.md).
To repeat it from a clean state: stop the server, run `npm run init-db`, then `npm start`.

## Sample data (fictional)

| Asset | File | Rows | Dates | Purpose |
|---|---|---|---|---|
| DEMO-CRYPTO (crypto, 365 periods/year) | `data/DEMO-CRYPTO.csv` | 731 | 2023-01-01 to 2024-12-31 | Main demonstration |
| TEST-8 (equity, 252 periods/year) | `data/TEST-8.csv` | 8 | 2024-01-02 to 2024-01-11 | Small series you can check by hand |

TEST-8 closes: 100, 104, 98, 92, 88, 95, 101, 97. DEMO-CRYPTO is a generated random walk, not a real coin.

Demonstration inputs and expected results:

| Inputs | Expected result |
|---|---|
| TEST-8, OTM 10, hold 3 | 5 windows, 1 breach (20.00%), avg shortfall 5.98%, break-even 1.20% per 3 days (100.80% annualized) |
| DEMO-CRYPTO, OTM 10, hold 30, quoted 1.50 | 701 windows, 161 breaches (22.97%), avg shortfall 9.50%, break-even 2.18% per 30 days (26.52% annualized), verdict: quoted 1.50% is below break-even |

There is no login. The app has no user accounts.

## How it works

```
Browser (public/)  --fetch JSON-->  Express API (src/app.js)  --SQL-->  SQLite (data/app.db)
```

Clicking **Run backtest** sends `POST /api/backtests`. The server validates the input (`src/validate.js`),
checks that the asset exists, reads its closes ordered by date, computes the result with a pure function
(`src/backtest.js`), inserts it into `backtest_runs`, and returns the stored row. The page shows the result card
and reloads the history table.

### API

| Method | Path | Purpose | Responses |
|---|---|---|---|
| GET | `/api/assets` | List assets with first date, last date, number of closes | 200 |
| POST | `/api/backtests` | Validate, compute from stored prices, save the run | 201 run, 400 invalid input, 404 unknown asset, 422 not enough price history |
| GET | `/api/backtests` | List saved runs, newest first | 200 |
| DELETE | `/api/backtests/:id` | Delete a saved run | 204, 400 bad id, 404 not found |

POST body: `{ "assetId": 1, "otmPct": "10", "holdDays": "30", "quotedPremiumPct": "1.50" }`
(`quotedPremiumPct` is optional). Error responses are JSON: `{ "error": "...", "details": [{ "field", "message" }] }`.

### Input rules (checked on the server)

| Field | Rule |
|---|---|
| assetId | required, positive whole number, must exist |
| otmPct | required, 1 to 50, at most 2 decimals |
| holdDays | required, whole number 1 to 90, and the asset must have more closes than holdDays |
| quotedPremiumPct | optional, 0 to 100, at most 2 decimals |

### Database (`schema.sql`)

| Table | Keys and rules |
|---|---|
| assets | `id` PK; `symbol` UNIQUE; `asset_class` CHECK in ('crypto','equity'); `periods_per_year` CHECK in (252, 365) |
| daily_prices | `id` PK; `asset_id` FK → assets; `trade_date` YYYY-MM-DD; `close_cents` INTEGER > 0; UNIQUE (asset_id, trade_date) |
| backtest_runs | `id` PK; `asset_id` FK → assets; `otm_bps` 100–5000; `hold_days` 1–90; `quoted_premium_bps` NULL or 0–10000; stored results in bps; `data_from`, `data_to`, `created_at` |

One asset has many daily prices and many backtest runs.

### Calculation, money and rounding

For each start day *t* with close *S(t)*: strike *K(t) = S(t) × (1 − OTM)*. The window is **breached** if the
close *holdDays* rows later is **strictly below** the strike (a close exactly at the strike is not a breach).
Shortfall = (K − S(t+N)) / K.

- Breach rate = breaches / windows, where windows = number of closes − holdDays
- Average shortfall = total shortfall / breaches
- Break-even premium = total shortfall / windows (as % of strike, the collateral of a cash-secured put)
- Annualized = break-even × periods per year / holdDays (simple, not compounded)

Prices are stored as **integer cents** and rates as **integer basis points** (1 bp = 0.01%). CSV prices and
typed percentages are converted from their text form, never by multiplying a float. Rounding rules:

1. The strike is rounded half up to the nearest cent (integer arithmetic).
2. Shortfall ratios are summed unrounded. Breach rate, average shortfall and break-even are each rounded half up
   to a whole basis point once, at the end.
3. The annualized value is computed from the rounded per-period break-even (e.g. 2.18% × 365 / 30 = 26.52%),
   so it can be checked from the displayed numbers.

## Project structure

```
data/            sample CSVs (app.db is created here and ignored by git)
docs/TESTING.md  manual test plan
public/          index.html, style.css, app.js (frontend)
scripts/init-db.js  creates the schema and loads the CSVs
src/app.js       Express routes
src/backtest.js  pure calculation
src/csv.js       CSV reader (prices to integer cents)
src/db.js        opens the SQLite file
src/validate.js  server-side input validation
test/            unit tests (node --test)
schema.sql       tables and integrity rules
server.js        starts the server
```

## Known limitations

- Uses daily closes only, so intraday breaches are missed.
- Past breach frequency is not a forecast.
- Break-even ignores fees, taxes, early assignment and interest earned on the cash collateral.
- Windows overlap (each day starts a new window), so breaches are not independent events.
- Price data comes only from the bundled CSV files. There is no upload screen and no live data.
- Single user, no authentication, local use only.

## Libraries

- [Express](https://expressjs.com/) 5: web server and routing
- Node.js built-ins: `node:sqlite` (SQLite database), `fs`, `path`, `node:test`
