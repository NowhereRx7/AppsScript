function buildTaxLotsFromSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const posSheet = ss.getSheetByName('Positions');
  if (!posSheet) throw new Error('Missing Positions sheet');

  // 1. Dynamically find the latest Schwab Transactions import tab (handles changing timestamps)
  const txSheets = ss.getSheets()
    .filter(s => /^Individual_XXX611_Transactions_/i.test(s.getName()))
    .sort((a, b) => b.getName().localeCompare(a.getName()));

  if (txSheets.length === 0) {
    throw new Error('No sheet found matching Individual_XXX611_Transactions_*');
  }
  const txSheet = txSheets[0];

  const txValues = txSheet.getDataRange().getValues();
  const headerIdx = txValues.findIndex(r =>
    r.some(c => String(c).trim() === 'Date') &&
    r.some(c => String(c).trim() === 'Symbol')
  );
  if (headerIdx === -1) {
    throw new Error('Could not find Date/Symbol header row in ' + txSheet.getName());
  }

  const headers   = txValues[headerIdx].map(h => String(h).trim());
  const colDate   = headers.indexOf('Date');
  const colAction = headers.indexOf('Action');
  const colSymbol = headers.indexOf('Symbol');
  const colQty    = headers.indexOf('Quantity');
  const colPrice  = headers.indexOf('Price');
  const colAmount = headers.indexOf('Amount');

  function parseTradeDate(raw) {
    if (raw instanceof Date) return raw;
    const str = String(raw).trim();
    const match = str.match(/as of\s+(\d{1,2}\/\d{1,2}\/\d{4})/i) ||
                  str.match(/^(\d{1,2}\/\d{1,2}\/\d{4})/);
    if (!match) return null;
    const [m, d, y] = match[1].split('/').map(Number);
    return new Date(y, m - 1, d);
  }

  function parseNum(v) {
    if (typeof v === 'number') return v;
    const str = String(v).trim();
    const n = parseFloat(str.replace(/[$,()]/g, ''));
    if (isNaN(n)) return 0;
    return (str.includes('(') || str.startsWith('-')) ? -Math.abs(n) : n;
  }

  // 2. Parse all buy/sell/reinvest/split transactions chronologically
  const events = [];
  for (let i = headerIdx + 1; i < txValues.length; i++) {
    const row    = txValues[i];
    const sym    = String(row[colSymbol] || '').trim().toUpperCase();
    const action = String(row[colAction] || '').trim().toLowerCase();
    const dt     = parseTradeDate(row[colDate]);
    const qty    = parseNum(row[colQty]);
    const price  = colPrice >= 0 ? parseNum(row[colPrice]) : 0;
    const amt    = colAmount >= 0 ? Math.abs(parseNum(row[colAmount])) : 0;
    if (!sym || !dt || qty === 0) continue;

    const isBuy = action.includes('buy') || action.includes('reinvest') ||
                  (action.includes('exchange') && qty > 0) ||
                  (action.includes('stock split') && qty > 0);
    const isSell = action.includes('sell') ||
                   (action.includes('exchange') && qty < 0) ||
                   (action.includes('stock split') && qty < 0);

    if (!isBuy && !isSell) continue;

    const absQty   = Math.abs(qty);
    const unitCost = price > 0 ? price : (absQty > 0 ? amt / absQty : 0);
    events.push({
      date: dt,
      rowOrder: i,
      sym: sym,
      side: isBuy ? 'BUY' : 'SELL',
      qty: absQty,
      price: unitCost
    });
  }

  // Chronological sort (oldest -> newest; tie-break bottom-up from Schwab newest-first CSV)
  events.sort((a, b) => (a.date - b.date) || (b.rowOrder - a.rowOrder));

  // 3. FIFO queue matching per symbol
  const lotsBySym = {};
  for (const ev of events) {
    if (!lotsBySym[ev.sym]) lotsBySym[ev.sym] = [];
    const queue = lotsBySym[ev.sym];

    if (ev.side === 'BUY') {
      queue.push({ date: ev.date, qty: ev.qty, price: ev.price });
    } else {
      let rem = ev.qty;
      while (rem > 1e-6 && queue.length > 0) {
        if (queue[0].qty <= rem + 1e-6) {
          rem -= queue[0].qty;
          queue.shift();
        } else {
          queue[0].qty -= rem;
          rem = 0;
        }
      }
    }
  }

  // 4. Reconcile open FIFO lots against current Positions tab (with reverse-split scaling)
  const now      = new Date();
  const ltCutoff = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
  const tz       = Session.getScriptTimeZone();

  const posValues = posSheet.getDataRange().getValues();
  const out = [[
    'Symbol', 'Pos Qty', 'ST Qty', 'LT Qty', 'Pre-Schwab Qty (LT)',
    'Current Price', 'ST Market Val', 'LT Market Val',
    'ST Cost (Est)', 'LT Cost (Est)', 'Oldest Open Date', 'Newest Open Date'
  ]];

  for (let i = 1; i < posValues.length; i++) {
    const sym       = String(posValues[i][0] || '').trim().toUpperCase();
    const posQty    = parseNum(posValues[i][2]);
    const posBasis  = parseNum(posValues[i][4]);
    const posMktVal = parseNum(posValues[i][5]);
    if (!sym || sym === '$$$$' || posQty <= 0) continue;

    const curPrice   = posMktVal / posQty;
    const queue      = (lotsBySym[sym] || []).map(l => ({ ...l }));
    const trackedQty = queue.reduce((s, l) => s + l.qty, 0);

    // Scale lot quantities down proportionally when a reverse split left trackedQty > posQty
    const splitRatio   = (trackedQty > posQty + 0.01) ? (posQty / trackedQty) : 1;
    const preSchwabQty = Math.max(0, posQty - (trackedQty * splitRatio));

    let stQty  = 0;
    let ltQty  = preSchwabQty;
    let stCost = 0;
    let ltCost = 0;
    let oldest = preSchwabQty > 0.0001 ? 'Pre-Schwab (LT)' : '';
    let newest = '';

    for (const l of queue) {
      const adjQty  = l.qty * splitRatio;
      const adjCost = l.qty * l.price;
      const fmt     = Utilities.formatDate(l.date, tz, 'yyyy-MM-dd');
      if (!oldest) oldest = fmt;
      newest = fmt;
      if (l.date < ltCutoff) {
        ltQty  += adjQty;
        ltCost += adjCost;
      } else {
        stQty  += adjQty;
        stCost += adjCost;
      }
    }

    // Allocate residual pre-Schwab cost basis from Positions total cost basis
    if (preSchwabQty > 0.0001) {
      ltCost += Math.max(0, posBasis - (stCost + ltCost));
    }

    out.push([
      sym,
      Number(posQty.toFixed(4)),
      Number(stQty.toFixed(4)),
      Number(ltQty.toFixed(4)),
      Number(preSchwabQty.toFixed(4)),
      Number(curPrice.toFixed(4)),
      Number((stQty * curPrice).toFixed(2)),
      Number((ltQty * curPrice).toFixed(2)),
      Number(stCost.toFixed(2)),
      Number(ltCost.toFixed(2)),
      oldest,
      newest
    ]);
  }

  const outSheet = ss.getSheetByName('TaxLots') || ss.insertSheet('TaxLots');
  outSheet.clearContents();
  outSheet.getRange(1, 1, out.length, out[0].length).setValues(out);
  outSheet.setFrozenRows(1);
}
