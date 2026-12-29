/**
 * Serves live Google Sheets data as structured JSON for AI web-fetch tools.
 * Usage:
 *   Single tab:  <WEB_APP_URL>?key=YOUR_SECRET_KEY&tab=Positions
 *   All tabs:    <WEB_APP_URL>?key=YOUR_SECRET_KEY
 *
 * The access key is read from the `web_endpoint_key` script property
 * (Project Settings → Script properties). When the property is unset,
 * ALL requests are denied.
 *
 * Currently not used because google search AI blocks scripts URL.
 * May be useful later for my LLMs. Deployment will need to be redone though.
 *
 */

function doGet(e) {
  const apiKey =
    PropertiesService.getScriptProperties().getProperty("web_endpoint_key");
  const params = e && e.parameter ? e.parameter : {};

  if (!apiKey || params.key !== apiKey) {
    return jsonResponse({ error: "Unauthorized" });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const requestedTab = params.tab;
  const output = {};

  if (requestedTab) {
    const sheet = ss.getSheetByName(requestedTab);
    if (!sheet) {
      return jsonResponse({ error: "Tab not found: " + requestedTab });
    }
    output[requestedTab] = serializeSheet(sheet);
  } else {
    ss.getSheets().forEach((sheet) => {
      // Optional: skip hidden tabs
      if (!sheet.isSheetHidden()) {
        output[sheet.getName()] = serializeSheet(sheet);
      }
    });
  }

  return jsonResponse({
    updatedAt: new Date().toISOString(),
    tabs: output,
  });
}

function serializeSheet(sheet) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  // getDisplayValues() returns evaluated formula results and formatted dates/currency
  const values = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  const headers = values[0].map((h, i) => h.trim() || `col_${i + 1}`);
  const rows = [];

  for (let r = 1; r < values.length; r++) {
    const rowObj = {};
    let hasData = false;

    for (let c = 0; c < headers.length; c++) {
      const val = values[r][c];
      if (val !== "") {
        rowObj[headers[c]] = val;
        hasData = true;
      }
    }

    if (hasData) rows.push(rowObj);
  }

  return rows;
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
