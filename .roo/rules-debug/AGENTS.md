# AGENTS.md — Debug Mode (non-obvious findings only)

- Runtime errors surface in Apps Script execution logs (Stackdriver), not locally — `exceptionLogging: "STACKDRIVER"` in both manifests; there is no local log file.
- `Stocks` OAuth failures masquerade as other errors: a 401 from Schwab triggers `service.reset()` + sidebar re-auth (`Schwab.callTraderApi_`), so an "expired session" can look like a generic throw.
- `Schwab` caches `service_`/`accountHash_` as statics for the script execution's lifetime — stale within a single run; re-running a failed import in the same execution may reuse a broken cached token.
- `Stocks/importTxApi` throws "Missing symbol(s)" deliberately when `SymDesc` lacks a mapping — this is a data problem, not a bug; fix by adding the symbol to the `SymDesc` tab.
- `Computers_Sheet` `WebEndpoint.js:doGet()` is dormant (header comment says unused) — don't debug it as if live; webapp deployment must be redone if ever used. An `Unauthorized` response means the `web_endpoint_key` script property is unset or the `key` param doesn't match.
- `trimDivTx` deletes rows starting 1 day before `startDate` by design (UTC/MST batch-boundary absorption); "missing rows after import" is usually intentional trimming, not data loss.
- Sheet writes in `Stocks` clear rows 2+ before rewriting (`importPositions` uses `clearContent` then `setValues`) — row count mismatches leave stale trailing rows; check `getLastRow()` assumptions when debugging counts.
- No test framework exists; verify changes by `npx eslint .` then deploying via `clasp push` from the project dir and testing in the bound spreadsheet.
