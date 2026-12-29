class SidebarImporter {
  static get PROTECTED_TABS() {
    return ['Config', 'TxnLog'];
  }

  static execute(rawJson, dryRun) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const txns = JSON.parse(rawJson);
    const lines = [];
    let errorCount = 0;

    // Cache sheet metadata so multi-row batches run in milliseconds
    const sheetCache = {};
    const getSheetMeta = (tabName) => {
      if (this.PROTECTED_TABS.includes(tabName)) {
        throw new Error(`Tab "${tabName}" is protected (manual-only).`);
      }
      if (!sheetCache[tabName]) {
        const sheet = ss.getSheetByName(tabName);
        if (!sheet) throw new Error(`Tab "${tabName}" not found.`);
        const lastRow = sheet.getLastRow();
        const lastCol = sheet.getLastColumn();
        if (lastRow < 1 || lastCol < 1) throw new Error(`Tab "${tabName}" is empty.`);
        const data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
        const headers = data[0].map(h => String(h).trim());
        const uuidColIdx = headers.indexOf('RowUUID');
        if (uuidColIdx === -1) throw new Error(`Tab "${tabName}" has no RowUUID column.`);
        const uuidMap = new Map();
        for (let r = 1; r < data.length; r++) {
          const id = String(data[r][uuidColIdx]).trim();
          if (id) uuidMap.set(id, r + 1); // 1-based sheet row
        }
        sheetCache[tabName] = { sheet, headers, uuidColIdx, uuidMap };
      }
      return sheetCache[tabName];
    };

    // Pass 1: Validate all operations before writing anything
    const plan = [];
    txns.forEach((t, idx) => {
      const label = t.id || `Item #${idx + 1}`;
      try {
        const action = String(t.action || '').trim().toUpperCase();
        const tab = String(t.tab || '').trim();
        const meta = getSheetMeta(tab);

        if (action === 'INSERT_ROW') {
          if (!Array.isArray(t.data)) throw new Error('INSERT_ROW requires "data" array.');
          if (t.data.length !== meta.headers.length) {
            throw new Error(`Column count mismatch: got ${t.data.length}, expected ${meta.headers.length}.`);
          }
          const rowVals = [...t.data];
          const existingUuid = String(rowVals[meta.uuidColIdx] || '').trim();
          const newUuid = (existingUuid && existingUuid !== '*') ? existingUuid : Utilities.getUuid();
          rowVals[meta.uuidColIdx] = newUuid;
          plan.push({ action, meta, rowVals, label, detail: `INSERT_ROW -> ${tab} (${newUuid.slice(0, 8)}...)` });

        } else if (action === 'PATCH_ROW') {
          const uuid = String(t.uuid || '').trim();
          const rowNum = meta.uuidMap.get(uuid);
          if (!rowNum) throw new Error(`RowUUID "${uuid}" not found in "${tab}".`);
          if (!t.data || typeof t.data !== 'object' || Array.isArray(t.data)) {
            throw new Error('PATCH_ROW requires "data" object {ColName: Value}.');
          }
          const cellUpdates = [];
          for (const [colName, val] of Object.entries(t.data)) {
            const colIdx = meta.headers.indexOf(colName.trim());
            if (colIdx === -1) throw new Error(`Column "${colName}" not found in "${tab}".`);
            if (colIdx === meta.uuidColIdx) throw new Error('Cannot overwrite RowUUID.');
            cellUpdates.push({ colIdx: colIdx + 1, val });
          }
          plan.push({ action, meta, rowNum, cellUpdates, label, detail: `PATCH_ROW -> ${tab} row ${rowNum} (${cellUpdates.length} cols)` });

        } else if (action === 'UPDATE_ROW') {
          const uuid = String(t.uuid || '').trim();
          const rowNum = meta.uuidMap.get(uuid);
          if (!rowNum) throw new Error(`RowUUID "${uuid}" not found in "${tab}".`);
          if (!Array.isArray(t.data)) throw new Error('UPDATE_ROW requires "data" array.');
          const rowVals = [...t.data];
          if (rowVals.length === meta.headers.length - 1) {
            rowVals.splice(meta.uuidColIdx, 0, uuid);
          } else if (rowVals.length === meta.headers.length) {
            rowVals[meta.uuidColIdx] = uuid;
          } else {
            throw new Error(`Column count mismatch: got ${rowVals.length}, expected ${meta.headers.length - 1} or ${meta.headers.length}.`);
          }
          plan.push({ action, meta, rowNum, rowVals, label, detail: `UPDATE_ROW -> ${tab} row ${rowNum}` });

        } else if (action === 'DELETE_ROW') {
          const uuid = String(t.uuid || '').trim();
          const rowNum = meta.uuidMap.get(uuid);
          if (!rowNum) throw new Error(`RowUUID "${uuid}" not found in "${tab}".`);
          plan.push({ action, meta, rowNum, label, detail: `DELETE_ROW -> ${tab} row ${rowNum}` });

        } else {
          throw new Error(`Unsupported action "${action}".`);
        }
      } catch (e) {
        errorCount++;
        lines.push(`✖ ${label}: ${e.message}`);
      }
    });

    if (errorCount > 0) {
      return {
        ok: false,
        summary: `VALIDATION FAILED (${errorCount} error${errorCount > 1 ? 's' : ''}, 0 writes made):\n\n` + lines.join('\n')
      };
    }

    if (dryRun) {
      plan.forEach(p => lines.push(`✔ ${p.label}: ${p.detail}`));
      return {
        ok: true,
        summary: `DRY RUN PASSED (${plan.length} valid):\n\n` + lines.join('\n')
      };
    }

    // Pass 2: Execute writes (sort DELETE_ROW bottom-up per sheet so row indices don't shift)
    const nonDeletes = plan.filter(p => p.action !== 'DELETE_ROW');
    const deletes = plan.filter(p => p.action === 'DELETE_ROW').sort((a, b) => b.rowNum - a.rowNum);

    nonDeletes.forEach(p => {
      if (p.action === 'INSERT_ROW') {
        p.meta.sheet.appendRow(p.rowVals);
      } else if (p.action === 'PATCH_ROW') {
        p.cellUpdates.forEach(u => p.meta.sheet.getRange(p.rowNum, u.colIdx).setValue(u.val));
      } else if (p.action === 'UPDATE_ROW') {
        p.meta.sheet.getRange(p.rowNum, 1, 1, p.rowVals.length).setValues([p.rowVals]);
      }
      lines.push(`✔ ${p.label}: ${p.detail}`);
    });

    deletes.forEach(p => {
      p.meta.sheet.deleteRow(p.rowNum);
      lines.push(`✔ ${p.label}: ${p.detail}`);
    });

    SpreadsheetApp.flush();
    ss.toast(`Applied ${plan.length} inventory change(s).`, 'Inventory JSON Importer', 4);

    return {
      ok: true,
      summary: `APPLIED ${plan.length} CHANGE(S):\n\n` + lines.join('\n')
    };
  }
}
