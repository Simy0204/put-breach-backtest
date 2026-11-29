// Server-side validation for POST /api/backtests.
//
// The browser sends what the user typed (numbers or numeric strings). Every rule
// is checked here, so the API stays safe even if someone skips the web page.
// Percentages are converted to integer basis points from the TEXT of the number
// ("12.5" -> 1250), never by multiplying a float.

const DECIMAL_RE = /^(\d+)(?:\.(\d{1,2}))?$/; // up to 2 decimal places
const INTEGER_RE = /^\d+$/;

function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

// "12.5" -> 1250 bps ; null if not a plain number with at most 2 decimals
function percentTextToBps(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const m = DECIMAL_RE.exec(String(value).trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
}

// "-5" is a number, just out of range, so it gets the range message, not the format one
function isNegativeNumber(value) {
  return /^-\d+(\.\d+)?$/.test(String(value).trim());
}

function wholeNumber(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const text = String(value).trim();
  return INTEGER_RE.test(text) ? Number(text) : null;
}

/**
 * Returns { errors: [{ field, message }], value }.
 * value is only complete when errors is empty.
 */
function validateBacktestInput(body) {
  const input = body && typeof body === 'object' ? body : {};
  const errors = [];
  const value = {};

  // assetId: required, positive whole number
  if (isBlank(input.assetId)) {
    errors.push({ field: 'assetId', message: 'Choose an asset.' });
  } else {
    const id = wholeNumber(input.assetId);
    if (id === null || id < 1) {
      errors.push({ field: 'assetId', message: 'Asset id must be a positive whole number.' });
    } else {
      value.assetId = id;
    }
  }

  // otmPct: required, 1.00 to 50.00, at most 2 decimals
  if (isBlank(input.otmPct)) {
    errors.push({ field: 'otmPct', message: 'OTM distance is required.' });
  } else {
    const bps = percentTextToBps(input.otmPct);
    if (bps === null && !isNegativeNumber(input.otmPct)) {
      errors.push({ field: 'otmPct', message: 'OTM distance must be a number with at most 2 decimal places, e.g. 10 or 12.5.' });
    } else if (bps === null || bps < 100 || bps > 5000) {
      errors.push({ field: 'otmPct', message: 'OTM distance must be between 1% and 50%.' });
    } else {
      value.otmBps = bps;
    }
  }

  // holdDays: required, whole number 1 to 90
  if (isBlank(input.holdDays)) {
    errors.push({ field: 'holdDays', message: 'Holding period is required.' });
  } else {
    const days = wholeNumber(input.holdDays);
    if (days === null && !/^-\d+$/.test(String(input.holdDays).trim())) {
      errors.push({ field: 'holdDays', message: 'Holding period must be a whole number of days.' });
    } else if (days === null || days < 1 || days > 90) {
      errors.push({ field: 'holdDays', message: 'Holding period must be between 1 and 90 days.' });
    } else {
      value.holdDays = days;
    }
  }

  // quotedPremiumPct: optional, 0.00 to 100.00, at most 2 decimals
  if (isBlank(input.quotedPremiumPct)) {
    value.quotedPremiumBps = null;
  } else {
    const bps = percentTextToBps(input.quotedPremiumPct);
    if (bps === null && !isNegativeNumber(input.quotedPremiumPct)) {
      errors.push({ field: 'quotedPremiumPct', message: 'Quoted premium must be a number with at most 2 decimal places, e.g. 1.5.' });
    } else if (bps === null || bps > 10000) {
      errors.push({ field: 'quotedPremiumPct', message: 'Quoted premium must be between 0% and 100%.' });
    } else {
      value.quotedPremiumBps = bps;
    }
  }

  return { errors, value };
}

module.exports = { validateBacktestInput, percentTextToBps };
