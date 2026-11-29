// Unit tests for the calculation, CSV parsing and validation.
// Run with: npm test   (uses Node's built-in test runner, no extra packages)
//
// Expected values were worked out by hand / in a spreadsheet BEFORE running,
// not copied from the app's output.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { runBacktest } = require('../src/backtest');
const { readPriceCsv, priceTextToCents } = require('../src/csv');
const { validateBacktestInput } = require('../src/validate');

const TEST8 = [10000, 10400, 9800, 9200, 8800, 9500, 10100, 9700]; // cents

test('TEST-8, 10% OTM, 3 days matches the hand calculation', () => {
  // Windows start on days 1-5. Only day 2 breaches: strike 104.00 x 0.90 = 93.60,
  // close 3 days later = 88.00, shortfall = 5.60 / 93.60 = 5.983% -> 598 bps.
  // Break-even = 5.983% / 5 windows = 1.197% -> 120 bps.
  // Annualized = 120 x 252 / 3 = 10,080 bps.
  const r = runBacktest(TEST8, 1000, 3, 252);
  assert.deepEqual(r, {
    windowCount: 5,
    breachCount: 1,
    breachRateBps: 2000,
    avgShortfallBps: 598,
    breakevenBps: 120,
    breakevenAnnualBps: 10080,
  });
});

test('a close exactly at the strike is not a breach', () => {
  // strike = 100.00 x 0.90 = 90.00 ; close 1 day later = 90.00
  const r = runBacktest([10000, 9000], 1000, 1, 365);
  assert.equal(r.breachCount, 0);
  // one cent lower is a breach
  assert.equal(runBacktest([10000, 8999], 1000, 1, 365).breachCount, 1);
});

test('strike is rounded half up to the nearest cent', () => {
  // 100.05 x 0.90 = 90.045 -> strike 90.05 ; close 90.04 is 1 cent below it
  const r = runBacktest([10005, 9004], 1000, 1, 365);
  assert.equal(r.breachCount, 1);
});

test('no breaches gives zero shortfall and zero break-even', () => {
  const r = runBacktest([10000, 10100, 10200, 10300], 1000, 1, 365);
  assert.deepEqual(
    [r.windowCount, r.breachCount, r.avgShortfallBps, r.breakevenBps],
    [3, 0, 0, 0]
  );
});

test('holding period of length-1 gives exactly one window; length gives an error', () => {
  assert.equal(runBacktest(TEST8, 1000, 7, 252).windowCount, 1);
  assert.throws(() => runBacktest(TEST8, 1000, 8, 252));
});

test('DEMO-CRYPTO, 10% OTM, 30 days matches the P1 illustrative example', () => {
  const rows = readPriceCsv(path.join(__dirname, '..', 'data', 'DEMO-CRYPTO.csv'));
  assert.equal(rows.length, 731);
  const r = runBacktest(rows.map((x) => x.closeCents), 1000, 30, 365);
  assert.equal(r.windowCount, 701);
  assert.equal(r.breachCount, 161);
  assert.equal(r.breachRateBps, 2297); // 161 / 701 = 22.97%
  assert.equal(r.avgShortfallBps, 950);
  assert.equal(r.breakevenBps, 218);
  assert.equal(r.breakevenAnnualBps, 2652); // 218 x 365 / 30 = 2652.3
});

test('CSV prices become integer cents without float error', () => {
  assert.equal(priceTextToCents('0.29'), 29); // 0.29 * 100 would be 28.999...
  assert.equal(priceTextToCents('104.5'), 10450);
  assert.equal(priceTextToCents('104'), 10400);
  assert.equal(priceTextToCents('abc'), null);
  assert.equal(priceTextToCents('1.234'), null);
});

test('validation accepts the boundaries and rejects just outside them', () => {
  const ok = validateBacktestInput({ assetId: 1, otmPct: '1', holdDays: '90', quotedPremiumPct: '0' });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.value, { assetId: 1, otmBps: 100, holdDays: 90, quotedPremiumBps: 0 });

  const ok50 = validateBacktestInput({ assetId: 1, otmPct: '50', holdDays: '1' });
  assert.deepEqual(ok50.errors, []);
  assert.equal(ok50.value.quotedPremiumBps, null); // optional field left empty

  const bad = validateBacktestInput({ assetId: 1, otmPct: '0.99', holdDays: '91' });
  assert.deepEqual(bad.errors.map((e) => e.field), ['otmPct', 'holdDays']);
});

test('validation rejects missing and non-numeric input', () => {
  const r = validateBacktestInput({ assetId: '', otmPct: 'abc', holdDays: '2.5', quotedPremiumPct: '-1' });
  assert.deepEqual(r.errors.map((e) => e.field), ['assetId', 'otmPct', 'holdDays', 'quotedPremiumPct']);
  assert.equal(validateBacktestInput({}).errors.length, 3); // assetId, otmPct, holdDays
});
