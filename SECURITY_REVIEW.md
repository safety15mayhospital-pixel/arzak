# ARZAK Security and Data Integrity Review

Review date: 2026-12-18
Working branch: `fix/security-data-protection`

## Changes applied in this branch

1. Disabled the legacy `/api/erp-state` endpoint. It previously allowed unauthenticated reads and writes to one shared JSON database and accepted requests from arbitrary origins. It now returns HTTP 410 and does not read or write application data.
2. Removed the hard-coded `1234` administrator PIN from `/api/license/generate`. License generation now requires the server environment variable `ARZAQ_LICENSE_ADMIN_SECRET`, compares the supplied secret using `crypto.timingSafeEqual`, and fails closed when the secret is not configured.

## Critical issues still requiring implementation

- **Tenant authentication:** /api/tenants/login now issues a 12-hour HMAC-signed bearer session when ARZAQ_SESSION_SECRET is configured. /api/data validates the session and enforces tenant matching. db-core.js has session-aware API helpers; however, the current index.html does not load db-core.js, so its login UI is not yet integrated.
- **Tenant admin endpoints:** `/api/tenants/list`, `/api/tenants/toggle-status`, and `/api/license/activate` now require the server-side `ARZAQ_ADMIN_SECRET`; license generation uses the separate `ARZAQ_LICENSE_ADMIN_SECRET`. The main store login requires `ARZAQ_MAIN_STORE_PIN`. Existing deployments must configure these values before using the protected endpoints.
- **Registration abuse:** `/api/tenants/register` now requires the server-side `ARZAQ_ADMIN_SECRET` and caps request bodies at 16 KiB. A distributed rate limit and audit log are still recommended.
- **Firebase isolation:** storage.js previously used the single Firestore document erp_stores/main for all browser clients. Its automatic reads/writes are now paused; local browser storage remains enabled. Firebase Authentication and per-tenant Firestore Security Rules are still required before cloud sync can resume.
- **Sync conflict/data loss:** the authenticated /api/data path now uses ETag/If-Match optimistic concurrency. Stale writes return HTTP 409 and are not accepted. The client emits arzaq-sync-conflict; a user-facing conflict-resolution screen and append-only transaction records are still needed.
- **Unsafe migrations:** `db-core.js` contains automatic deletion/filtering of records by IDs/prefixes and hard-coded balance corrections. These migrations must be replaced with explicit, versioned, backup-first migrations; no live financial data should be deleted automatically.
- **Split data stores:** `index.html` uses `arzaq_goods_dark_v5`, while `db-core.js` uses a tenant-specific key. The invoice and main app flows need a single verified data model and migration plan.
- **Client-side PINs and secrets:** default PIN values in browser-side data are not an access-control boundary.
- **Offline dependencies:** the main page loads core UI libraries from external CDNs; offline first-run and cache behavior need testing and local vendoring.

## Safety notes

- No customer/store data was modified by this review.
- No records were deleted or balances changed.
- The original `main` branch was not changed; all edits are on the working branch above.
- The two server changes are a containment step, not a complete authentication or multi-tenant security solution.
- Before deployment, configure `ARZAQ_LICENSE_ADMIN_SECRET` in the server environment if the license-generation endpoint is needed. Do not put this value in frontend code or commit it to the repository.

## Required verification before production

1. Test tenant login/session issuance and access denial for missing, expired, or mismatched sessions.
2. Verify each tenant can read/write only its own data.
3. Verify Firebase rules deny unauthenticated access and isolate each tenant.
4. Simulate two devices editing concurrently and confirm no update is silently lost.
5. Run backup/restore and migration tests against copies of real data.
6. Run syntax checks and end-to-end tests on desktop, Android browser/PWA, and offline mode.


## Additional changes in the authentication/sync phase

- Tenant sessions expire after 12 hours and are signed with HMAC-SHA256 using a server-only secret.
- The login endpoint rate-limits repeated attempts per source IP (in-process limiter; an edge/proxy rate limit is still recommended).
- The /api/data endpoint now requires a valid bearer session and exact tenant match.
- Server-side writes use ETag/If-Match. A stale client receives HTTP 409; a write without an ETag receives HTTP 428. The server does not silently overwrite a newer version.
- The db-core.js client stores the session token and server ETag per tenant and emits an arzaq-sync-conflict event for UI handling.
- The main index.html app still uses its own state store and does not load db-core.js. Integration of a login screen and a safe local-vs-server conflict recovery flow remains outstanding.
- Configure ARZAQ_SESSION_SECRET (at least 32 characters, preferably generated from 48 random bytes) in the server host before using the tenant login/API.

- The tenant database API now requires ETag/If-Match for writes and rejects stale updates with HTTP 409; missing revision tokens receive HTTP 428.


## Main app cloud-sync integration

- The primary `index.html` now exposes a cloud-login panel backed by `/api/tenants/login` and `/api/data`.
- Before changing the active tenant or replacing any state, the panel displays local and server summaries (inventory, sales, purchases, and cash drawer) and requires an explicit choice.
- Local snapshots are tenant-scoped in browser storage. The legacy main-store storage key remains unchanged; non-main stores use separate keys.
- Downloading the server snapshot first creates a timestamped local backup. Cancel leaves the active dataset unchanged.
- A saved session is resumed only when the local and server JSON snapshots match exactly. If they differ, automatic cloud upload stays disabled.
- On HTTP 409/428, automatic upload is stopped. The operator must sign in again, review both snapshots, and choose which complete snapshot to keep. This is not an automatic field-level merge.


## License signing update

- New license keys use the versioned `LIC2-` format, signed with the server-only `ARZAQ_LICENSE_SIGNING_SECRET` (minimum 32 characters).
- Existing `LIC-` keys remain verifiable for backward compatibility; this is a migration bridge, not equivalent cryptographic protection. Plan a controlled re-issue of legacy licenses after validating every deployed license file.
- The license-generation endpoint still requires the separate `ARZAQ_LICENSE_ADMIN_SECRET`; license activation remains protected by `ARZAQ_ADMIN_SECRET`.
- Do not delete or overwrite existing `data/license.json` files. Test legacy and new license flows on a disposable test installation before production rollout.
