# Capital Ledger — YAM Group Free Edition
No R2, no paid OpenAI calls. Keep Workers and D1 on free plans; do not upgrade. Free quotas may cause requests to fail until reset. No guarantee of future provider pricing. Existing site unchanged.

1. Cloudflare dashboard > Storage & databases > D1 > Create database `capital-ledger-free`. Database ID is preconfigured in wrangler.toml. Worker name is the-capital-ledger.
2. Initialize D1: in the database console run the contents of migrations/0001_schema.sql. Alternatively run `npx wrangler d1 migrations apply capital-ledger-free --remote` from this folder after npm install and wrangler login.
3. Upload extracted contents to private GitHub repository root, preserving folders. Build npm install; deploy npx wrangler deploy. Keep Cloudflare Access all traffic with exact email allowlist.
4. In Worker Settings > Variables and Secrets set OWNER_PASSWORD (random minimum 24 chars), TELEGRAM_PAIRING_KEY (random 64 hex characters), PUBLIC_ORIGIN (actual HTTPS origin), TELEGRAM_BOT_USERNAME (separate new bot). Never commit secrets. Username owner. Single-owner application, shared watchlist for people sharing password.
5. Import historical snapshot only into an empty database: `node scripts/seed.mjs --empty-database-confirmed` from local folder after npm install and npx wrangler login. Do not repeat on active data.
6. Pair new bot via /telegram; enable device notifications. Verify live delivery. Browser news and notification refresh every 60 seconds while visible, intelligence every 5 minutes; Telegram command processing every 15 minutes. Outgoing alerts on publication. No webhook.
7. Paid AI research is disabled in code even if an API key is present. No automated external feed collector is included in this release. Verified news can be published manually by authenticated owner via POST /api/edition (same origin, JSON {stories:[seven-field story arrays]}). Company and market datasets are historical until updated. Do not present historical data as live.
8. Run npm test for existing local tests. D1 adapter and SQL seed also tested locally; actual Cloudflare deployment and notifications require live verification.
