# AGENTS.md — Code Mode (non-obvious rules only)

- No modules/imports: GAS files are plain scripts (`sourceType: "script"`); classes are static-method holders (see `Stocks/Schwab.js:class Schwab`) — do NOT use `import`/`export` or `require`.
- `Stocks/Code.js` uses the `nameof({ importAll })` trick to wire menu items; keep that pattern for new menu entries in `onOpen()` rather than string literals.
- Private GAS members use trailing-underscore naming (`Schwab.getService_()`, `callTraderApi_`) — follow it for new private statics.
- New sheet tabs must be created in BOTH the live spreadsheet and by name in code; code looks tabs up by exact name (`Positions`, `DivTx`, `SymDesc`) or regex (`/^Individual_XXX611_Transactions_/` in `TaxLots.js`).
- `Computers_Sheet` writes go through `SidebarImporter.execute()` which validates ALL operations before ANY write (two-pass plan/execute); bypass it only deliberately.
- `Stocks/Code.js` `var` vs `const` is inconsistent legacy style — match surrounding code, don't mass-convert.
- Never add `RowUUID` overwrite paths: `SidebarImporter.js` explicitly throws on PATCH_ROW touching the UUID column.
- Verify with `npx eslint .` from workspace root (config: `eslint.config.mjs`).
