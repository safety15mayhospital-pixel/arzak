# ARZAK Security and Data Integrity Review

Review date: 2026-12-18
Working branch: `fix/security-data-protection`

## Changes applied in this branch

1. Disabled the legacy `/api/erp-state` endpoint. It previously allowed unauthenticated reads and writes to one shared JSON database and accepted requests from arbitrary origins. It now returns HTTP 410 and does not read or write application data.
2. Removed the hard-coded `1234` administrator PIN from `/api/license/generate`. License generation now requires the server environment variable `ARZAQ_LICENSE_ADMIN_SECRET`, compares the supplied secret using `crypto.timingSafeEqual`, and fails closed when the secret is not configured.

## Critical issues still requiring implementation

- **Tenant authentication:** `/api/tenants/login` validates a PIN but does not issue a signed session/token. `/api/data` currently resolves tenant identity from request headers; a store code is not proof of identity.
- **Tenant admin endpoints:** `/api/tenants/list` and `/api/tenants/toggle-status` still use the legacy hard-coded administrator PIN and must be migrated to server-side credentials/sessions.
- **Registration abuse:** `/api/tenants/register` is public and has no rate limit or abuse protection.
- **Firebase isolation:** `storage.js` uses the single Firestore document `erp_stores/main` for all browser clients. It must not be used for multi-tenant customer data until Firebase Authentication and per-tenant Firestore Security Rules are implemented and verified.
- **Sync conflict/data loss:** whole-database last-write-wins sync can overwrite newer changes from another device. A revision/ETag protocol, conflict handling, and append-only transaction records are needed.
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
