# Controlled rollout

This is an update to an existing installation. Configuration points to the original production Worker and database. Keep the repository private. No credentials, backup or seed data are supplied. Do not merge into an auto-deploy branch until release gates pass.

## Local checks

Use Node 24 and Python 3.11 or later in this directory.

```sh
export QA_DIR="$(mktemp -d)"
node --test tests/qa.mjs
python -B tests/backup_test.py
python tests/browser.py
```

The last command requires Playwright and its Chromium browser. Set CHROMIUM to a supported binary if necessary. Network requests are intercepted in that test. For public read-only source checks, run the commands below. They use real network requests. The two database tests use disposable SQLite and do not supply a Tavily key or any Telegram pairing. Inspect the JSON results for partial failures.

```sh
node ops/live-check.mjs
node tests/live-shadow.mjs
node tests/market-live.mjs
```

## Local Worker runtime test

The test uses the bundled Worker, in-memory Miniflare D1 and intercepted feed requests. In a disposable checkout, use Wrangler 4.176.0, Miniflare 4.20260730.0 and the Linux workerd 2026-12-16 binary included with that Wrangler. The older binary bundled with Miniflare 4 cannot emulate the configured compatibility date. Use the platform-specific workerd path if different.

```sh
npm install --no-save --ignore-scripts wrangler@4.176.0 miniflare@4.20260730.0
./node_modules/.bin/wrangler deploy --dry-run --outdir bundle
MINIFLARE_WORKERD_PATH="$PWD/node_modules/@cloudflare/workerd-linux-64/bin/workerd" node tests/platform.mjs bundle/index.js
```

## Before production

1. Compare the supplied source snapshot with the authenticated default branch and the deployed Worker version. Preserve any newer changes. Record current version ID, routes, bindings, limits, trigger, secrets by name only and a rollback version. Check the D1 database ID. Never paste secrets into chat, logs or Git.
2. Use an isolated staging Worker and isolated staging D1 with a sanitized schema. Give staging a different name, database ID and hostname. Strip production users, watchlists, subscriptions, pairing and tokens. Disable Telegram. Test with the same platform plan and limits. Check the owner and viewer login, protected writes, saved stories, sorting, install, offline access and service worker upgrade. Run a full 12-tick rotation plus a rollover and simulate failures. Confirm no lost rows or stalled cursor and inspect CPU, memory, requests, D1 size and query counts, including push and maintenance. Test one real Tavily request only with a controlled key and reconcile usage. Never send trial alerts to production users.
3. Choose one executor after staging. The original Worker cron is configured every five minutes. Local CPU measurements exceed 10 ms on some workloads. Do not deploy heavy work to a Free cron without proof. An alternative for a private host is below. Keep the existing owner password, session storage, pairing key and any previously configured secrets intact.
4. Before production writes, use an authenticated Wrangler CLI and a private encrypted directory outside the checkout. Run `python -B ops/backup.py /absolute/private/new-directory`. It reads remote counts, exports D1, rechecks counts, restores SQL into temporary SQLite, checks integrity, foreign keys and chunk continuity, and writes a hash and counts to verified.json only after passing. Confirm the database ID and hash independently. Store a protected second copy. The export contains personal information. No production restore, table migration or deletion is part of deployment. Stop on any error. Test the export in an isolated restore target first.
5. Deploy only after the above checks through the authenticated deployment workflow. Monitor the new version ID, HTTP status and content type at /, /desk-review, /api/independent/status, /api/edition, /api/archive and /api/intelligence, and cron outcomes over 12 ticks. Compare backups, viewer counts and saved data. Inspect v10-status.json, v10-state.json and v10-publications/ in ledger_documents via the application storage reader, which understands chunks. The old pending document remains intact. V10 imports it once when no V10 state exists. Legacy status documents no longer drive the UI.
6. If a gate fails, pause the new executor and use the previous Worker version and configuration. Keep all V10 keys, audit rows and the original D1 in place. Do not restore an old backup over new user activity. Reconcile any update window in an isolated database before additive repair. Recheck the old queue against archive IDs before restarting the old scheduler.

## Optional private Node executor

After testing the alternate integration in staging, configure V10_EXECUTOR as external on the web Worker. This disables its automatic and manual research triggers. The external scheduler assumes responsibility for maintenance. Use a private authenticated Node host with a locally pinned Wrangler installation supporting getPlatformProxy and remote bindings. Match runner.toml to the verified database only. For staging replace its binding too. Configure V10_RUN as enabled, V10_BACKUP_DIRECTORY to the protected verified export folder, and optionally TAVILY_API_KEY, TAVILY_MONTHLY_CAP and Telegram settings through the host's secret manager. Schedule `node ops/runner.mjs` from this directory every five minutes with overlap disabled. Monitor nonzero exits and missed starts. This runner uses real remote D1 after checking the backup hash. It has only been syntax-checked here. Remote proxy and authentication require a live staging test before use.

## Storage and operating notes

The engine reuses ledger_documents, the existing lease and Tavily budget counters. It writes V10 state, per-hour search receipts, publications and health diagnostics. Visible article retention remains 14 days. Outgoing rows are preserved under v10-retained/ and superseded observations under v10-history/. Monitor D1 capacity, especially the history journals. Per-user saves and offline keys keep their existing formats. Source excerpts are attributed to feeds. Tier 1 and Tier 2 bypass the editorial score and corroboration checks. The domain check, privacy filter and timestamp policy always apply.
