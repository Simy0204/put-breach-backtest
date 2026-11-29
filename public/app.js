// Browser code: talks to the Express API with fetch and updates the page.
// All values from the server are inserted with textContent (never innerHTML).

const form = document.getElementById('backtest-form');
const assetSelect = document.getElementById('assetId');
const runBtn = document.getElementById('run-btn');
const formMessage = document.getElementById('form-message');
const resultBox = document.getElementById('result');
const historyBody = document.getElementById('history-body');
const historyTable = document.getElementById('history-table');
const historyEmpty = document.getElementById('history-empty');
const historyMessage = document.getElementById('history-message');

// ---------- helpers ----------

// 2297 bps -> "22.97%" (display only; all math happens on the server)
function pct(bps) {
  return (bps / 100).toFixed(2) + '%';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showMessage(target, text, kind) {
  target.textContent = text;
  target.className = 'message ' + (kind || '');
}

// fetch wrapper: returns parsed JSON, or throws an Error carrying the server's message
async function api(method, url, body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error('Cannot reach the server. Is it running?');
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error((data && data.error) || `Request failed (HTTP ${response.status}).`);
    err.status = response.status;
    err.details = (data && data.details) || [];
    throw err;
  }
  return data;
}

// ---------- assets dropdown ----------

async function loadAssets() {
  try {
    const assets = await api('GET', '/api/assets');
    assetSelect.replaceChildren();
    if (assets.length === 0) {
      const none = el('option', null, 'No assets found. Run npm run init-db');
      none.value = '';
      assetSelect.append(none);
      return;
    }
    for (const a of assets) {
      const option = el('option', null, `${a.symbol}: ${a.firstDate} to ${a.lastDate} (${a.priceCount} closes)`);
      option.value = a.id;
      assetSelect.append(option);
    }
  } catch (err) {
    const failed = el('option', null, 'Could not load assets');
    failed.value = '';
    assetSelect.replaceChildren(failed);
    showMessage(formMessage, err.message, 'error');
  }
}

// ---------- run a backtest ----------

function clearFieldErrors() {
  form.querySelectorAll('.field-error').forEach((n) => (n.textContent = ''));
  form.querySelectorAll('.invalid').forEach((n) => n.classList.remove('invalid'));
}

function showFieldErrors(details) {
  for (const { field, message } of details) {
    const slot = form.querySelector(`.field-error[data-for="${field}"]`);
    if (slot) slot.textContent = message;
    const input = document.getElementById(field);
    if (input) input.classList.add('invalid');
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFieldErrors();

  // Send exactly what the user typed; the server validates and converts it.
  const body = {
    assetId: assetSelect.value,
    otmPct: form.otmPct.value.trim(),
    holdDays: form.holdDays.value.trim(),
    quotedPremiumPct: form.quotedPremiumPct.value.trim(),
  };

  runBtn.disabled = true;
  runBtn.textContent = 'Running…';
  showMessage(formMessage, 'Running backtest…', 'loading');

  try {
    const run = await api('POST', '/api/backtests', body);
    renderResult(run);
    showMessage(formMessage, `Saved as run #${run.id}.`, 'success');
    await loadHistory();
  } catch (err) {
    showFieldErrors(err.details || []);
    showMessage(formMessage, err.message, 'error');
  } finally {
    runBtn.disabled = false;
    runBtn.textContent = 'Run backtest';
  }
});

function renderResult(run) {
  resultBox.replaceChildren();

  resultBox.append(
    el('p', 'result-headline', `Historical break-even premium, ${run.symbol}, ${pct(run.otmBps)} OTM, ${run.holdDays} days`),
    el('p', 'result-big', pct(run.breakevenBps)),
    el('p', 'result-sub', `per ${run.holdDays}-day period, as % of strike (${pct(run.breakevenAnnualBps)} annualized)`)
  );

  const stats = el('dl', 'stats');
  const addStat = (label, value) => {
    const box = el('div', 'stat');
    box.append(el('dt', null, label), el('dd', null, value));
    stats.append(box);
  };
  addStat('Windows tested', String(run.windowCount));
  addStat('Breaches', `${run.breachCount} (${pct(run.breachRateBps)})`);
  addStat('Avg shortfall when breached', run.breachCount > 0 ? pct(run.avgShortfallBps) : 'n/a');
  addStat('Quoted premium', run.quotedPremiumBps === null ? 'not entered' : pct(run.quotedPremiumBps));
  resultBox.append(stats);

  if (run.verdict) {
    const text =
      run.verdict === 'covers'
        ? `Quoted ${pct(run.quotedPremiumBps)} covers the historical break-even of ${pct(run.breakevenBps)}.`
        : `Quoted ${pct(run.quotedPremiumBps)} is below the historical break-even of ${pct(run.breakevenBps)}. Consider a further OTM strike.`;
    resultBox.append(el('div', `verdict ${run.verdict}`, text));
  }

  resultBox.append(
    el('p', 'result-meta', `Run #${run.id} · prices ${run.dataFrom} to ${run.dataTo} · break-even = total shortfall ÷ windows`)
  );
}

// ---------- saved runs ----------

async function loadHistory() {
  showMessage(historyMessage, 'Loading saved runs…', 'loading');
  try {
    const runs = await api('GET', '/api/backtests');
    renderHistory(runs);
    showMessage(historyMessage, '', '');
  } catch (err) {
    showMessage(historyMessage, err.message, 'error');
  }
}

function renderHistory(runs) {
  historyBody.replaceChildren();
  historyEmpty.hidden = runs.length > 0;
  historyTable.hidden = runs.length === 0;

  for (const run of runs) {
    const tr = el('tr');
    const cell = (text, className) => tr.append(el('td', className, text));

    cell(String(run.id));
    cell(
      new Date(run.createdAt).toLocaleString([], {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      })
    );
    cell(run.symbol);
    cell(pct(run.otmBps), 'num');
    cell(String(run.holdDays), 'num');
    cell(String(run.windowCount), 'num');
    cell(`${run.breachCount} (${pct(run.breachRateBps)})`, 'num');
    cell(run.breachCount > 0 ? pct(run.avgShortfallBps) : 'n/a', 'num');
    cell(pct(run.breakevenBps), 'num');
    cell(pct(run.breakevenAnnualBps), 'num');
    cell(run.quotedPremiumBps === null ? '—' : pct(run.quotedPremiumBps), 'num');

    const verdictCell = el('td');
    if (run.verdict) {
      verdictCell.append(el('span', `tag ${run.verdict}`, run.verdict === 'covers' ? 'Covers' : 'Below'));
    } else {
      verdictCell.textContent = '—';
    }
    tr.append(verdictCell);

    const actionCell = el('td');
    const btn = el('button', 'delete-btn', 'Delete');
    btn.type = 'button';
    btn.setAttribute('aria-label', `Delete run ${run.id}`);
    btn.addEventListener('click', () => deleteRun(run.id, btn));
    actionCell.append(btn);
    tr.append(actionCell);

    historyBody.append(tr);
  }
}

async function deleteRun(id, btn) {
  btn.disabled = true;
  try {
    await api('DELETE', `/api/backtests/${id}`);
    await loadHistory();
    showMessage(historyMessage, `Run #${id} deleted.`, 'success');
  } catch (err) {
    await loadHistory();
    showMessage(historyMessage, err.message, 'error');
  }
}

// ---------- start ----------
loadAssets();
loadHistory();
