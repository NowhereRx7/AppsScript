# Plan: Move `WebEndpoint.js` placeholder token to PropertiesService

## Context

- [`Computers_Sheet/WebEndpoint.js:13`](../Computers_Sheet/WebEndpoint.js) has `const API_TOKEN = 'THIS_NEEDS_A_GOOD_TOKEN';` hardcoded in `doGet()`.
- Pattern to copy: [`Stocks/Schwab.js:104-108`](../Stocks/Schwab.js) reads secrets via `PropertiesService.getScriptProperties().getProperty('schwab_apikey')` — values live in the Apps Script project settings, never in source.
- The endpoint is dormant (header comment says unused), but the webapp manifest is `ANYONE_ANONYMOUS`, so the token is the only guard if ever revived.

## Design decisions (to confirm)

1. **Property name:** Recommend `web_endpoint_key` (matches the lowercase-underscore convention of `schwab_apikey`/`schwab_secret`).
2. **Storage type:** `PropertiesService.getScriptProperties()` (single project-wide secret, same as Stocks) — NOT user properties, since the web app may be called by anonymous users and script properties are the established pattern here.
3. **Missing-property behavior:** When the property is unset, deny ALL requests (`Unauthorized`) rather than fall back to any default. This makes the placeholder string disappear entirely and forces deliberate setup before the endpoint can ever serve data.
4. **Scope:** Only [`WebEndpoint.js`](../Computers_Sheet/WebEndpoint.js) changes. No changes to `appsscript.json`, no new files. The secret is added in the Apps Script editor under Project Settings → Script Properties (a deploy-time step, not a code step).

## Implementation steps

1. Edit [`Computers_Sheet/WebEndpoint.js`](../Computers_Sheet/WebEndpoint.js):
   - Remove `const API_TOKEN = 'THIS_NEEDS_A_GOOD_TOKEN';` from `doGet()`.
   - Read the token at request time via a small helper, e.g.:
     ```js
     function getEndpointToken_() {
       return PropertiesService.getScriptProperties().getProperty(
         "web_endpoint_token",
       );
     }
     ```
   - In `doGet()`: if the property is unset/empty → return `jsonResponse({ error: 'Unauthorized' })`; otherwise compare `params.key` against it.
2. Update the file header comment to document the required script property (`web_endpoint_key`).
3. Update documentation so the new convention is recorded:
   - [`AGENTS.md`](../AGENTS.md): change the WebEndpoint gotcha line (placeholder token) to say the token comes from the `web_endpoint_key` script property and unset = deny.
   - [`.roo/rules-ask/AGENTS.md`](../.roo/rules-ask/AGENTS.md): add `web_endpoint_key` to the "Secrets live in script properties" line.
   - [`.roo/rules-debug/AGENTS.md`](../.roo/rules-debug/AGENTS.md): note that a 401/Unauthorized on the endpoint now means "property unset or key mismatch".
4. Verify: run `npx eslint .` from the workspace root (config [`eslint.config.mjs`](../eslint.config.mjs)); confirm no lint errors.
5. Deploy note (user action): after `clasp push` from `Computers_Sheet/`, set `web_endpoint_key` in the Apps Script editor (Project Settings → Script properties). No redeploy needed for property changes on an existing web app deployment, but a new deployment is required if the endpoint was never deployed.

## Risks / edge cases

- Timing-safe comparison of tokens is not a concern here (GAS, anonymous web app, low volume) — plain `!==` matches existing code style.
- If the property is ever accidentally committed to source, the audit pattern from the secret scan (grep for `getProperty` calls + high-entropy strings) will catch it.
- No behavior change for legitimate callers once the property is set; behavior change (deny-all) only for the currently-dead placeholder path.
