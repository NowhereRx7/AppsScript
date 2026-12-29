/**
 * INVENTORY DATABASE JSON SIDEBAR IMPORTER
 * Validates and applies JSON batch operations using RowUUID primary keys.
 * Protected sheets ("Config") are blocked from programmatic writes.
 */

function initInventoryUi() {
  SpreadsheetApp.getUi()
    .createMenu('Inventory DB')
    .addItem('Open JSON Sidebar', 'openJsonSidebar')
    .addToUi();

  openJsonSidebar();
}

/**
 * Opens the persistent right-hand JSON Batch Importer sidebar.
 */
function openJsonSidebar() {
  const html = HtmlService.createHtmlOutputFromFile('ImportSidebar')
    .setTitle('Inventory JSON Importer');
  SpreadsheetApp.getUi().showSidebar(html);
}

/**
 * Server entry point called by ImportSidebar.html.
 */
function processSidebarJson(rawJson, dryRun) {
  return SidebarImporter.execute(rawJson, dryRun);
}

/**
 * Adds UUID to new rows in sheets.
 */
function autoFillRowUuidOnEdit(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  const protectedTabs = ['Config'];
  if (protectedTabs.includes(sheet.getName())) return;

  const startRow = e.range.getRow();
  const numRows = e.range.getNumRows();
  if (startRow <= 1 && numRows <= 1) return; // Ignore header edits

  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return;

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
  const uuidColIdx = headers.indexOf('RowUUID');
  if (uuidColIdx === -1) return; // Tab doesn't use RowUUID

  const uuidCol = uuidColIdx + 1;
  const firstDataRow = Math.max(2, startRow);
  const rowCount = (startRow + numRows - 1) - firstDataRow + 1;
  if (rowCount < 1) return;

  const rowValues = sheet.getRange(firstDataRow, 1, rowCount, lastCol).getValues();
  for (let i = 0; i < rowCount; i++) {
    const currentUuid = String(rowValues[i][uuidColIdx] || '').trim();
    const hasOtherContent = rowValues[i].some((val, idx) => idx !== uuidColIdx && String(val).trim() !== '');
    if (!currentUuid && hasOtherContent) {
      sheet.getRange(firstDataRow + i, uuidCol).setValue(Utilities.getUuid());
    }
  }
}
