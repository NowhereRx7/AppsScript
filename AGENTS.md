# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Workspace shape

This is a Google Apps Script (clasp-managed) workspace: two independent bound-script projects (`Computers_Sheet/`, `Stocks/`), each with its own `.clasp.json` scriptId and `appsscript.json` manifest. There is NO root clasp project — `clasp push/pull` must be run from inside each project directory (after `clasp login`). Root `package.json` holds only tooling (`@google/clasp`, eslint, prettier); there are no build or test scripts and no test framework — verification is `npx eslint .` from the workspace root.

## Critical gotchas

- `.gitignore` ignores everything (`*`) and re-allows only specific extensions/paths; new file types (e.g. `.ts`, `.css`, `*.json` beyond `appsscript.json`) will be silently untracked unless added there.
- eslint config sets `"type": "commonjs"` semantics; GAS files use `sourceType: "script"` and `no-undef`/`no-unused-vars` are OFF — don't add top-level imports, and don't expect the linter to catch undefined globals (GAS globals come from `eslint-plugin-googleappsscript`).
- `Stocks/appsscript.json` requires the OAuth2 library (id `1B7FSrk5Zi6L1rSxxTDgDEUsPzlukDsi4KGuTMorsTQHhGBzBkMun4iDF`) plus script properties `schwab_apikey`/`schwab_secret` — code fails at runtime without them; `Stocks/Code.js:onOpen()` is the menu entry point.
- `Computers_Sheet/appsscript.json` webapp is `ANYONE_ANONYMOUS` with key check in `WebEndpoint.js:doGet()` (key read from the `web_endpoint_key` script property; unset = deny all); that endpoint is currently unused/dormant.
- `Computers_Sheet` protects tabs `Config` and `TxnLog` from programmatic writes (see `SidebarImporter.js:PROTECTED_TABS`); `Code.js:autoFillRowUuidOnEdit` also skips them.
- Spreadsheet tab-name coupling is hard-coded: `Stocks` expects tabs `Positions`, `DivTx`, `SymDesc` and a tab matching `/^Individual_XXX611_Transactions_/`; `TaxLots.js` FIFO logic depends on those exact names.
- `Stocks/TaxLots.js` intentionally filters the `$$$$` cash pseudo-symbol row; keep it when touching position logic.
- Date handling in `Stocks` mixes UTC and local time deliberately (`trimDivTx`, `importTxApi`) to absorb broker batch boundaries — changing timezone logic will break import dedup.
- Prettier is installed but has no config file — format defaults apply; files use 2-space indent, single quotes.

## Repo & upstream

- Remote `origin`: https://github.com/NowhereRx7/AppsScript.git (public), branch `main` with upstream tracking set.
- The repo is PUBLIC: never commit `.clasprc.json` (clasp OAuth credentials) or real secrets; secrets belong in Apps Script script properties, never in source.
- `.gitignore` uses an ignore-everything-then-allowlist strategy; `node_modules/` and `**/.clasprc.json` are explicitly excluded.
