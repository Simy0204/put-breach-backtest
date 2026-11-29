# Manual test plan

All tests use the fictional sample data in `data/`. Expected results were decided **before** running the app,
from a hand calculation (TEST-8) and an independent spreadsheet calculation (DEMO-CRYPTO, see below).

## Start from a clean sample database

```bash
# stop the server first if it is running (Ctrl+C)
npm run init-db
npm start
# open http://localhost:3000 — "Saved runs" should say "No saved runs yet."
```

Run the tests in order: run numbers (#1, #2, …) depend on it.

## Test table

Fill in **Actual result** and **Pass / Fail** while running. Evidence = screenshot number or video timestamp.

| Test ID | Input or action | Expected result | Actual result | Pass / Fail | Evidence |
|---|---|---|---|---|---|
| T1 | **Empty result.** Fresh database from `npm run init-db`; open the page. | History shows "No saved runs yet." Asset list shows DEMO-CRYPTO (731 closes) and TEST-8 (8 closes). | | | |
| T2 | **Main workflow (browser → API → DB → page).** DEMO-CRYPTO, OTM `10`, hold `30`, quoted `1.50`, click Run. | "Saved as run #1." Result card: 701 windows, 161 breaches (22.97%), avg shortfall 9.50%, break-even 2.18% per 30 days, 26.52% annualized, red verdict "Quoted 1.50% is below the historical break-even of 2.18%". Run #1 appears in Saved runs. | | | |
| T3 | **Financial calculation (hand check).** TEST-8, OTM `10`, hold `3`, quoted empty, click Run. | Run #2: 5 windows, 1 breach (20.00%), avg shortfall 5.98%, break-even 1.20%, annualized 100.80%, quoted "not entered", no verdict. | | | |
| T4 | **Required field empty.** DEMO-CRYPTO, OTM empty, hold `30`, click Run. | 400. Message under OTM: "OTM distance is required."; field highlighted; "Please fix the highlighted fields."; no new row in Saved runs. | | | |
| T5 | **Invalid values.** OTM `abc`, hold `200`, quoted `-1`, click Run. | 400 with three field messages: OTM must be a number with at most 2 decimals; holding period must be 1 to 90 days; quoted premium must be 0% to 100%. No new row. | | | |
| T6 | **Boundary.** TEST-8, OTM `10`: (a) hold `7`, (b) hold `8`. | (a) **Accepted**: 8 closes − 7 = exactly 1 window, the minimum; 0 breaches; saved as run #3. (b) **Rejected** with 422: "TEST-8 has 8 daily closes. A 8-day holding period needs at least 9." No row added. | | | |
| T7 | **Missing records.** In the browser console (F12): `fetch('/api/backtests/9999',{method:'DELETE'}).then(r=>r.json()).then(console.log)` and `fetch('/api/backtests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({assetId:999,otmPct:'10',holdDays:'3'})}).then(r=>r.json()).then(console.log)` | First: 404 `{"error":"Backtest run 9999 was not found."}`. Second: 404 `{"error":"Asset 999 was not found."}`. | | | |
| T8 | **Delete.** Click Delete on run #3. | Row #3 disappears; message "Run #3 deleted."; runs #1 and #2 remain. | | | |
| T9 | **Persistence.** Stop the server (Ctrl+C), run `npm start` again (NOT init-db), reload the page. | Runs #2 and #1 still listed with identical numbers (run #1: 701 / 161 (22.97%) / 9.50% / 2.18% / 26.52% / Below). | | | |
| U | `npm test` | 9 tests pass, 0 fail. | | | |

Equivalent curl commands for T7 (macOS/Linux/Git Bash):

```bash
curl -i -X DELETE http://localhost:3000/api/backtests/9999
curl -i -X POST http://localhost:3000/api/backtests -H "Content-Type: application/json" \
  -d '{"assetId":999,"otmPct":"10","holdDays":"3"}'
```

Suggested screenshots for the report: **S1** T2 result card and history (main workflow), **S2** T3 result
(financial check), **S3** T4 or T5 field errors (validation), **S4** T9 page after restart (persistence).

## How the expected values were worked out

### TEST-8 by hand (T3)

Closes: 100, 104, 98, 92, 88, 95, 101, 97. Hold 3 days, so 8 − 3 = **5 windows** (start days 1–5).

| Start | Close | Strike (×0.90) | Close 3 days later | Breach? |
|---|---|---|---|---|
| 1 | 100.00 | 90.00 | 92.00 (day 4) | no |
| 2 | 104.00 | 93.60 | 88.00 (day 5) | **yes** |
| 3 | 98.00 | 88.20 | 95.00 (day 6) | no |
| 4 | 92.00 | 82.80 | 101.00 (day 7) | no |
| 5 | 88.00 | 79.20 | 97.00 (day 8) | no |

Only day 2 breaches. Shortfall = (93.60 − 88.00) / 93.60 = 5.983% → **5.98%**.
Breach rate = 1 / 5 = **20.00%**. Break-even = 5.983% / 5 = 1.197% → **1.20%**.
Annualized = 1.20% × 252 / 3 = **100.80%**.

### DEMO-CRYPTO in a spreadsheet (T2)

Independent of the app's code. Open `data/DEMO-CRYPTO.csv` in Excel or Google Sheets (dates in A2:A732,
closes in B2:B732), then:

| Cell | Formula (fill down to row 702) | Meaning |
|---|---|---|
| C2 | `=ROUND(B2*0.9,2)` | strike, rounded to the cent |
| D2 | `=B32` | close 30 rows later |
| E2 | `=IF(D2<C2,(C2-D2)/C2,0)` | shortfall |
| F2 | `=IF(D2<C2,1,0)` | breach flag |

| Result | Formula | Expected |
|---|---|---|
| Windows | `=COUNT(E2:E702)` | 701 |
| Breaches | `=SUM(F2:F702)` | 161 |
| Breach rate | `=SUM(F2:F702)/701` | 22.97% |
| Avg shortfall | `=SUM(E2:E702)/SUM(F2:F702)` | 9.50% |
| Break-even | `=SUM(E2:E702)/701` | 2.18% |
| Annualized | `=ROUND(SUM(E2:E702)/701,4)*365/30` | 26.52% |
