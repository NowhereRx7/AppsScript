# AGENTS.md — Ask Mode (non-obvious context only)

- This workspace is NOT a web app project: `package.json` dependencies are tooling only (clasp, eslint, prettier + transitive deps); the actual runtime is Google Apps Script in the cloud.
- Two separate bound scripts with independent scriptIds (`Computers_Sheet/.clasp.json`, `Stocks/.clasp.json`) — pushing one does not affect the other; each is bound to its own Google Sheets container.
- `Computers_Sheet/ImportSidebar.html` is a sidebar UI served via `HtmlService.createHtmlOutputFromFile` and calls server code with `google.script.run.processSidebarJson(raw, dryRun)`.
- `Stocks` project data flow: Schwab Trader API → `Schwab.js` (OAuth2 library) → `Code.js` importers → sheets `Positions`/`DivTx`/`SymDesc`; `TaxLots.js` is an independent FIFO analysis writing a `TaxLots` sheet.
- `TaxLots.js` reads the newest tab matching `/^Individual_XXX611_Transactions_/` (locale-compare sort picks latest by name) — the "XXX611" placeholder is intentional anonymization in this repo.
- `Stocks/Code.js:onOpen()` is the only user-facing entry point (custom menu "Import"); `initInventoryUi()` is the equivalent for `Computers_Sheet`.
- Secrets live in Apps Script script properties (`schwab_apikey`, `schwab_secret`, `web_endpoint_key`) — never in repo files; don't add them to source or .clasp.json.
- Timezone is `America/Denver` in both manifests but `Stocks` date code deliberately mixes UTC/local — see root AGENTS.md gotchas before explaining date bugs.
