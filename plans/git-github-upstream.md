# Plan: Initialize git repo with GitHub upstream

## Current state

- No git repository exists at `e:/AppsScript` (verified: `git status` fails with `no_working_directory`).
- The existing [.gitignore](../.gitignore) ignores everything (`*`) and re-allows only: `.gitignore`, `eslint.config.mjs`, `package.json`, `*.js`, `*.gs`, `*.ts`, `*.html`, `*.css`, `appsscript.json`.
- Consequence: the new `AGENTS.md`, `.roo/rules-*/AGENTS.md`, `plans/*.md`, `AppsScript.code-workspace`, `AppsScript.code-profile`, `package-lock.json`, and both `.clasp.json` files are currently **untracked by design** and would not be pushed unless the gitignore is extended.

## Division of labor

### MANUAL — user must do (cannot be automated safely)

1. **Create the empty GitHub repository** (no README/.gitignore/license — it must start empty so the first push is clean):
   - Web: https://github.com/new → name (e.g. `AppsScript`) → choose Private (recommended) or Public → Create repository. **Do not** initialize with any files.
   - Or via GitHub CLI if installed: `gh repo create <owner>/AppsScript --private --source=. --push` (skip steps 3–5 below if using this).
2. **Authenticate with GitHub** (one-time, pick one):
   - HTTPS + Git Credential Manager (default on Windows; prompts on first push), or
   - SSH: ensure an SSH key is added to the GitHub account and use the `git@github.com:...` remote URL.
3. **Provide the repo URL** to the agent (e.g. `https://github.com/<user>/AppsScript.git`), or the exact remote URL to use.

### AGENT — can be done with git tools once the GitHub repo exists

1. **Initialize**: `git init` at `e:/AppsScript` with initial branch `main` (matches GitHub default; avoids a main/master rename later).
2. **Extend `.gitignore`** so intended files are tracked and secrets are structurally excluded:
   - Add: `!*.md` (tracks `AGENTS.md`, `plans/`, `.roo/rules-*/AGENTS.md` — documentation is the point of this repo), `!.roo/` with `!.roo/**/AGENTS.md`, `!package-lock.json` (reproducible tooling installs), `!.clasp.json` (script IDs are public identifiers, and clasp workflows need them in-repo).
   - Keep ignored (verify with `git status`): `node_modules/` (already covered by `*`), `.clasprc.json` (clasp OAuth credentials — must NEVER be committed; add an explicit `!.clasprc.json`-blocking line only if ever created locally), `*.code-profile` (personal VS Code state — decide: track or ignore).
   - Note: `AppsScript.code-workspace` is trivial (single-folder workspace) — track or ignore is low-stakes; default to tracking with `!*.code-workspace`.
3. **Stage and commit**: `git add` the intended set; first commit message e.g. `Initial commit: clasp-managed GAS workspace (Computers_Sheet, Stocks) with eslint tooling and agent docs`.
4. **Add remote**: `git remote add origin <URL from user>`.
5. **Push**: `git push -u origin main` (sets upstream tracking).
6. **Verify**: `git status` clean, `git log --oneline` shows the commit, GitHub web UI shows the files; run the secret-scan greps once more against the staged tree to confirm nothing sensitive entered (expect only: scriptIds, library id, and the `THIS_NEEDS_A_GOOD_TOKEN` placeholder in `Computers_Sheet/WebEndpoint.js` until the PropertiesService plan is executed).
7. **Document**: add a short "Repo & upstream" section to root [`AGENTS.md`](../AGENTS.md) noting the remote, branch (`main`), and that `.clasprc.json` must never be committed.

## Open decisions (ask user)

1. **Repo visibility**: private (recommended — contains scriptIds and business data shape) vs public.
2. **Remote protocol**: HTTPS (Credential Manager, simplest on Windows) vs SSH (key-based, no prompt after setup).
3. **Track `AppsScript.code-profile`?** It's personal VS Code state; default recommendation: ignore it (add to gitignore) unless the user wants settings synced.
4. **Track `plans/` and `.roo/`?** Default recommendation: yes — they are the agent-documentation this repo now maintains; ignoring `*.md` would leave `AGENTS.md` untracked too.

## Risks

- Pushing a repo that was initialized on GitHub with files → non-fast-forward; avoided by requiring an EMPTY GitHub repo.
- Accidentally committing `.clasprc.json` if the user runs `clasp login --creds` inside this dir → mitigate with an explicit gitignore entry `**/.clasprc.json` and a post-push verification step.
- Line endings: Windows `core.autocrlf` may rewrite files; set `git config core.autocrlf true` (or use a `.gitattributes` with `* text=auto`) as part of init to keep GAS pushes via clasp byte-stable.
