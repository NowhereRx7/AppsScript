const nameof = (varObj) => Object.keys(varObj)[0]; // Usage: nameof({ var }) - Only works for single var, class, etc. and cannot handle dotted notations.

function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu("Import")
    .addItem("Import All (API)", nameof({ importAll }))
    .addItem("Positions (API)", nameof({ importPositions }))
    .addItem("Dividends (API)", nameof({ importDividends }))
    .addItem("Show Authorization Sidebar", "Schwab.showSidebar_")
    .addToUi();
}

function importAll() {
  importPositions();
  importDividends();
}

/**
 * Imports current positions and cash balance from Schwab account into the "Positions" sheet.
 * Sheet Columns:
 * Symbol | Asset Type | Quantity | Avg Price | Cost Basis | Market Value | Unrealized P/L | Day P/L
 */
function importPositions() {
  Logger.log("Importing positions from Schwab API...");
  const sheetPos =
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Positions");
  const { positions, cashBalance } = Schwab.getPositionsAndCash();
  const rows = [];
  rows.push([
    "$$$$",
    "CASH",
    cashBalance, // Qty (dollars)
    1, // Avg Price ($1.00)
    cashBalance, // Cost Basis
    cashBalance, // Market Value
    0, // Total P/L
    0, // Current Day P/L
  ]);
  for (let i = 0; i < positions.length; i++) {
    const pos = positions[i];
    const longQty = Number(pos.longQuantity) || 0;
    const shortQty = Number(pos.shortQuantity) || 0;
    const qty = longQty > 0 ? longQty : -shortQty;
    if (qty === 0) continue;
    const avgPrice = Number(pos.averagePrice) || 0;
    const costBasis = qty * avgPrice;
    const marketValue = Number(pos.marketValue) || 0;
    rows.push([
      pos.instrument?.symbol || "UNKNOWN",
      pos.instrument?.assetType || "",
      qty,
      avgPrice,
      costBasis,
      marketValue,
      marketValue - costBasis,
      Number(pos.currentDayProfitLoss) || 0,
    ]);
  }
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  const lastRow = sheetPos.getLastRow();
  if (lastRow > 1) {
    sheetPos.getRange(2, 1, lastRow - 1, 8).clearContent();
  }
  if (rows.length > 0) {
    sheetPos.getRange(2, 1, rows.length, 8).setValues(rows);
  }
  Logger.log("Positions import complete.");
}

/**
 * Imports dividends from Schwab account.
 */
function importDividends() {
  Logger.log("Importing dividend transactions from Schwab API...");
  const sheetTx = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("DivTx");
  if (sheetTx.getLastRow() > 1) {
    sheetTx.getRange(2, 1, sheetTx.getLastRow() - 1, 3).sort(1);
  }
  const txData = sheetTx.getDataRange().getValues();
  var startDate = new Date();
  if (txData.length > 1) {
    startDate = new Date(txData[txData.length - 1][0]);
    startDate.setUTCDate(startDate.getUTCDate() - 6);
  } else {
    startDate.setDate(startDate.getDate() - 30);
  }
  startDate.setUTCHours(0, 0, 0, 0);
  const startStr = Utilities.formatDate(startDate, "GMT", "yyyy-MM-dd");
  var txns = Schwab.getDividends(startDate);
  if (txns.length <= 0) return;
  // Fill in symbols
  const symMap = loadSymbolMap();
  var missing = false;
  for (let i = 0; i < txns.length; i++) {
    if (txns[i].status != "VALID") continue;
    if (txns[i].description.startsWith("BANK INT")) continue;
    const desc = txns[i].description.toUpperCase();
    const sym = getSymbol(desc, symMap);
    if (sym == null) missing = true;
    txns[i].symbol = sym;
  }
  if (missing)
    throw new Error("Missing symbol(s); add symbol(s) then try again.");
  //Process transactions
  trimDivTx(startDate);
  const newRows = [];
  for (let i = 0; i < txns.length; i++) {
    if (txns[i].status != "VALID") continue;
    if (txns[i].description.startsWith("BANK INT")) continue;
    const dateD = new Date(txns[i].tradeDate.substring(0, 10));
    const dateStr = Utilities.formatDate(dateD, "GMT", "yyyy-MM-dd");
    if (dateStr < startStr) continue;
    const sym = txns[i].symbol;
    const amt = txns[i].netAmount;
    Logger.log(
      "Add " + dateStr + "," + sym + "," + Utilities.formatString("%.2f", amt),
    );
    newRows.push([dateStr, sym, amt]);
  }
  if (newRows.length > 0) {
    const startRow = sheetTx.getLastRow() + 1;
    const range = sheetTx.getRange(startRow, 1, newRows.length, 3);
    range.setValues(newRows);
    sheetTx
      .getRange(startRow, 1, newRows.length, 1)
      .setNumberFormat("yyyy-MM-dd");
  }
  if (sheetTx.getLastRow() > 1) {
    sheetTx.getRange(2, 1, sheetTx.getLastRow() - 1, 3).sort(1);
  }
  Logger.log("Import complete.");
}

/**
 * Builds a lookup map from the SymDesc sheet.
 * @returns {Map<string, string|null>} Map of description -> symbol (or null if missing).
 */
function loadSymbolMap() {
  const sheetSym =
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName("SymDesc");
  sheetSym.sort(1);
  const symData = sheetSym.getDataRange().getValues();
  const map = new Map();
  for (let i = 0; i < symData.length; i++) {
    if (symData[i][1] !== "") {
      map.set(symData[i][1], symData[i][0] || null);
    }
  }
  return map;
}

/**
 * Gets a symbol for the given description using the preloaded map, appending to SymDesc once if unknown.
 * @param {string} desc Description of stock to find symbol for.
 * @param {Map<string, string|null>} symMap Lookup map from loadSymbolMap().
 * @returns {(string|null)} The symbol if found, otherwise null.
 */
function getSymbol(desc, symMap) {
  if (symMap.has(desc)) {
    return symMap.get(desc);
  }
  const sheetSym =
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName("SymDesc");
  sheetSym.appendRow(["", desc]);
  symMap.set(desc, null);
  return null;
}

/**
 * Trims existing transactions beginning 1 day before startDate
 * to absorb UTC/MST evening mutual-fund batch boundaries.
 * @param {Date} startDate Starting date of the Schwab query.
 */
function trimDivTx(startDate) {
  const sheetTx = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("DivTx");
  const lastRow = sheetTx.getLastRow();
  if (lastRow < 1) return;
  const dates = sheetTx.getRange(1, 1, lastRow, 1).getValues();
  let firstRowToDelete = -1;
  for (let i = lastRow - 1; i >= 0; i--) {
    const val = dates[i][0];
    if (!(val instanceof Date)) break;
    const valUtc = new Date(
      Date.UTC(val.getFullYear(), val.getMonth(), val.getDate()),
    );
    if (valUtc >= startDate) {
      firstRowToDelete = i + 1;
    } else {
      break;
    }
  }
  if (firstRowToDelete !== -1) {
    sheetTx.deleteRows(firstRowToDelete, lastRow - firstRowToDelete + 1);
  }
}
