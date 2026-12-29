# AGENTS.md — Architect Mode (non-obvious constraints only)

- Deployment model: two independent GAS bound scripts pushed via clasp per-project directory; there is no shared runtime, no shared code between `Computers_Sheet/` and `Stocks/` — duplicating a utility across both is the existing pattern, not a violation.
- `Stocks` depends on an external Apps Script library (OAuth2, id `1B7FSrk5Zi6L1rSxxTDgDEUsPzlukDsi4KGuTMorsTQHhGBzBkMun4iDF`) declared in `appsscript.json` — library availability is an external deploy dependency.
- Auth state architecture: OAuth2 tokens stored in `PropertiesService.getUserProperties()` (`Schwab.getService_`); 401 handling resets the service and forces sidebar re-auth — any new API call path must route through `Schwab.callTraderApi_` to inherit this.
- `Computers_Sheet` integrity architecture: RowUUID is the primary key for all mutations; `SidebarImporter` enforces protected tabs (`Config`, `TxnLog`) and UUID immutability in code — the spreadsheet itself does NOT protect these tabs programmatically, only app logic does.
- `Stocks` import dedup architecture is trim-based, not duplicate-check-based: `trimDivTx` deletes rows from ~1 day before the query start date, then re-imports (see deprecated `isDuplicate` comment explaining why). Any change to import logic must preserve the trim-then-append invariant.
- `TaxLots.js` hard-assumes Schwab transaction CSV is newest-first and tie-breaks by row order; FIFO queue logic breaks if source ordering changes.
- The `$$$$` pseudo-symbol row in `Positions` represents cash and is intentionally skipped by `TaxLots.js` — it is not a data error.
- `WebEndpoint.js` (Computers_Sheet) is a dormant public JSON API with a placeholder token; treat as dead code unless explicitly revived (requires redeploy + real token, and `ANYONE_ANONYMOUS` access means the token is the only guard).
