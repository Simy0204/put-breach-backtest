// Put strike breach backtest: the financial calculation.
//
// This is a pure function. It does not touch Express or SQLite, so it can be
// tested on its own (see test/backtest.test.js).
//
// Money and rate conventions
// - Prices arrive as integer cents (104.00 USD -> 10400).
// - The OTM distance arrives as integer basis points (10% -> 1000 bps).
// - The strike is rounded half up to the nearest cent, using integer arithmetic.
// - Each window's shortfall is an exact ratio (strike - close) / strike. Ratios are
//   summed unrounded and each reported rate is rounded half up to a whole basis
//   point (0.01%) only once, at the end.

const BPS = 10000; // 1.00 = 100% = 10,000 basis points

// Round a non-negative ratio to whole basis points, half up.
function toBps(ratio) {
  return Math.floor(ratio * BPS + 0.5);
}

/**
 * @param {number[]} closesCents     daily closes in cents, oldest first
 * @param {number}   otmBps          strike distance below the close, in bps
 * @param {number}   holdDays        rows between selling the put and expiry
 * @param {number}   periodsPerYear  365 for crypto, 252 for equities
 */
function runBacktest(closesCents, otmBps, holdDays, periodsPerYear) {
  const windowCount = closesCents.length - holdDays;
  if (windowCount < 1) {
    throw new Error('Not enough prices for this holding period');
  }

  let breachCount = 0;
  let totalShortfall = 0; // sum of shortfall ratios, e.g. 0.0598 for 5.98%

  for (let t = 0; t < windowCount; t++) {
    const startCents = closesCents[t];
    // strike = start x (1 - OTM), rounded half up to the nearest cent
    const strikeCents = Math.floor((startCents * (BPS - otmBps) + BPS / 2) / BPS);
    const expiryCents = closesCents[t + holdDays];

    // A close exactly at the strike is NOT a breach (the put expires worthless).
    if (expiryCents < strikeCents) {
      breachCount += 1;
      totalShortfall += (strikeCents - expiryCents) / strikeCents;
    }
  }

  const avgShortfall = breachCount > 0 ? totalShortfall / breachCount : 0;
  // Premium (as % of strike) that would have exactly covered the average loss
  const breakevenBps = toBps(totalShortfall / windowCount);
  // Simple (not compounded) annualization of the ROUNDED per-period value, so the
  // displayed numbers can be checked by hand: 2.18% x 365 / 30 = 26.52%.
  // Integer arithmetic, rounded half up: floor((b x P x 2 + N) / (2 x N)).
  const breakevenAnnualBps = Math.floor(
    (breakevenBps * periodsPerYear * 2 + holdDays) / (2 * holdDays)
  );

  return {
    windowCount,
    breachCount,
    breachRateBps: toBps(breachCount / windowCount),
    avgShortfallBps: toBps(avgShortfall),
    breakevenBps,
    breakevenAnnualBps,
  };
}

module.exports = { runBacktest, toBps };
