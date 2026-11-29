// Reads a price CSV file ("date,close" per line) into [{ tradeDate, closeCents }].
//
// The close is converted to integer cents by splitting the text at the decimal
// point, never by multiplying a float by 100 (0.29 * 100 = 28.999999999999996).

const fs = require('fs');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PRICE_RE = /^(\d+)(?:\.(\d{1,2}))?$/; // e.g. 104, 104.5, 104.00

// "104.5" -> 10450 ; returns null if the text is not a valid price
function priceTextToCents(text) {
  const m = PRICE_RE.exec(text);
  if (!m) return null;
  const dollars = Number(m[1]);
  const cents = Number((m[2] || '').padEnd(2, '0'));
  return dollars * 100 + cents;
}

function parsePriceCsv(text, fileLabel = 'CSV') {
  const lines = text.split(/\r?\n/);
  const rows = [];

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    const lineNo = index + 1;
    if (line === '') return; // skip blank lines
    if (index === 0 && line.toLowerCase().startsWith('date')) return; // header

    const [tradeDate, closeText, ...extra] = line.split(',').map((s) => s.trim());
    if (extra.length > 0 || closeText === undefined) {
      throw new Error(`${fileLabel} line ${lineNo}: expected "date,close"`);
    }
    if (!DATE_RE.test(tradeDate)) {
      throw new Error(`${fileLabel} line ${lineNo}: date must be YYYY-MM-DD`);
    }
    const closeCents = priceTextToCents(closeText);
    if (closeCents === null || closeCents <= 0) {
      throw new Error(`${fileLabel} line ${lineNo}: close must be a positive price like 104.00`);
    }
    rows.push({ tradeDate, closeCents });
  });

  return rows;
}

function readPriceCsv(filePath) {
  return parsePriceCsv(fs.readFileSync(filePath, 'utf8'), filePath);
}

module.exports = { parsePriceCsv, readPriceCsv, priceTextToCents };
