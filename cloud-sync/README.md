# Decko PPT Cloud Sync (Worker)

An opt-in desktop service, separate from Deckoland saves and entitlements. This directory is independent of the Vite/Tauri app. No credentials, live routes, enabled production bindings or network deployment commands are included.

## Local verification

Node 24+, from this directory:

```sh
npm ci
npm run typecheck
npm test
```

Tests use the bundled Worker in local Miniflare with temporary D1/R2 and fake service bindings. No user files or production services are needed. To run a native-client fixture, run `node test/fixture.mjs` and pass the printed loopback origin to a **test build only**. Synthetic bearer `ppt.aa.` followed by 64 `a` characters yields account `a` repeated 64 times. Use `b` instead for a second account. The fixture stops on SIGINT or in 15 minutes. Never deploy the fixture.

## Private staging gate

With Wrangler 4.172.1 on PATH run `npm run rehearse`. It checks the private-only example configuration, performs `wrangler deploy --dry-run` (no upload), then tests the generated bundle against disposable Miniflare D1/R2 and synthetic account/billing services. A passing bundle hash is a build result, not a running staging or production URL.

The service names in `wrangler.example.jsonc` are **example staging aliases**, not evidence that bindings exist. Use an isolated staging account and sandbox-only billing service. Do not copy live customer data or secrets into staging. The sample has no public routes, disables both switches and omits a real D1 identifier. An issuer deployed to a different Worker name still has to accept the bound PPT request origin shown below. To avoid a circular initialization dependency, first stage disabled services without mutual bindings, then connect their named entrypoints and run the private smoke test. Do not trust a public Worker URL as a substitute for either binding.

## Wiring (off by default)

Start with `wrangler.example.jsonc`; keep actual environment identifiers out of source control. Validate the following in an isolated staging environment before activation:

1. Bind a dedicated non-public R2 bucket as `BLOBS` (no public domain, r2.dev, lifecycle deletion, or other writers) and a dedicated D1 as `DB`. Apply `migrations/0001_sync.sql` and then `migrations/0002_r2_budget.sql` before enabling requests. Do not route the bucket through the static app.
2. Bind `IDENTITY` to the audited Decko Party issuer that serves `GET https://land.decko.party/auth/ppt/me` through its service binding. Only the native PPT bearer is forwarded. Expected response: `{account: "<64 lowercase hex>"}`. Cookies, web requests and game tokens are rejected. Do not enable against an issuer missing product scoping or session revocation.
3. Bind `ENTITLEMENTS` to the private `EntitlementReader` entrypoint on the Decko PPT billing service. It receives only `GET https://entitlements.internal/v1/decko_ppt/<accountId>`. Only a matching account, product `decko_ppt`, status `active`, a recognized matching tier and byte quota, and future UTC `expiresAt` in ISO format with milliseconds allow a write. No local Pro flag or lifetime game purchase is accepted. Expired/inactive subscribers can list and download existing versions; a service outage cannot authorize a write.
4. Bind `BILLING` to the **same environment** as the reader, entrypoint `PptBilling`. The sync service must not receive Paddle API keys, webhook verification secrets, product/price IDs or a merchant bearer. The bound service alone checks confirmed prices, account mapping and signatures. Enable `BILLING_ENABLED` only after a provider sandbox round-trip; `PPT_BILLING_ENV` must be `sandbox` there, and the bound billing ledger must also report handoffs enabled. For a new service, validate cancellation and portal access *before* accepting new purchases. To pause selling, turn off the **billing service's checkout switch** so existing subscribers can still manage plans.
5. The **only** service that should hold a binding to `SyncErasure` is the account issuer, after explicit confirmation to erase cloud presentations. This RPC is separate from logging out, cancelling a plan or deleting a game world. The issuer must bind `PPT_SYNC_ERASER` to `SyncErasure` and enable product-scoped `DECKO_PPT_LOGIN=1` only after isolation, sign-out and session revocation checks. Before account removal and **before revoking PPT sessions**, call the read-only `canEraseAccount(accountId)` RPC. On `subscription`, keep access to Decko → Settings → Plan → Manage subscription and explain that pending checkout or active billing must resolve first. On `retry`, preserve access and retry later. Only `allowed` passes the preflight. A race can still block the actual unlink: if it fails, repeat preflight to distinguish a billing blocker from unfinished cleanup. Keep a cancellation path accessible until provider clearance. `eraseAccount(accountId)` first asks the private ledger to unlink and permanently fence this account. Non-200 clearance, including pending checkout or uncancelled subscription, prevents local erasure. A cleared account is tombstoned in sync before purging metadata and objects. Neither the client nor this RPC silently cancels a subscription. Retry on exception/false (in-flight upload or more than 500 objects per pass); only true means cleanup has finished. A pseudonymous tombstone remains. D1 time-travel backups have provider-controlled retention; restore procedures must preserve erasure fences.
6. Keep `SYNC_ENABLED` off until the above bindings, HTTPS-only route `sync.decko.party`, desktop configuration, rate limits, log redaction and backup/retention policies have been verified. Enable the scheduled cleanup handler. The native app must trust only the configured origin; do not pass bearer tokens to a redirect, browser page or R2 URL.

7. Test a fresh product login and account mismatch, signed sandbox purchase, changed files on a second device, stale revision, plan downgrade, expired read-only export, cancellation, erasure and replay. The inbound event route `POST /v1/billing/webhook` is provider-only, not a native endpoint. It forwards at most 256 KiB of original request bytes and `Paddle-Signature` for verification, with no session headers. **Refund and revocation events remain available when sync or handoffs are paused.** Do not send live events to staging or route traffic before the verifier is configured.

## Native API v1

All endpoints require `Authorization: Bearer <native PPT session>`. All except session discovery require `X-Decko-Account` exactly matching the authenticated account. No browser CORS. Responses are private and not cacheable.

| Request | Result |
| --- | --- |
| GET /v1/session | `{accountId, canWrite, quotaBytes, usedBytes, billing:{tier,checkoutEnabled,manageEnabled,availableTiers?}}` |
| POST /v1/billing/checkout | `{tier}` only; returns `{url}` for approved Decko Party checkout. A redirect does **not** grant access. |
| POST /v1/billing/manage | `{}` only; returns an allowlisted customer portal URL without bearer credentials. |
| GET /v1/decks | `{decks:[{deckId, title, revision, updatedAt}]}`, newest first |
| GET /v1/decks/:id | Head summary plus `files:[{path,sha256,size}]` |
| GET /v1/decks/:id/revisions?before=N | Up to 100 summaries, newest first; `nextBefore` exclusive cursor or null. Omit query for first page. |
| GET /v1/decks/:id/revisions/:revision | Exact immutable manifest, identical shape to the head |
| POST /v1/blobs/missing | `{hashes:[...]}` → `{missing:[...]}` within this account only |
| PUT /v1/blobs/:sha256 | Raw bytes, verified SHA-256. 201 stored, 200 already present |
| HEAD or GET /v1/blobs/:sha256 | Metadata or byte stream. Client must verify length and hash before import |
| POST /v1/decks/:id/revisions | `{requestId,baseRevision,title,files}` → 201 manifest, or 200 on exact replay |

When present, `billing.availableTiers` contains only eligible tier names, never global capacity. Treat it as a hint, not an authorization: `checkoutEnabled: false` always wins. A competing checkout can take the last slot after a session check; refresh the session after 409, never retry a different tier automatically.

Use `baseRevision: 0` to create a deck. Upload only missing blobs, then commit. Reuse the same request ID **and ordered file list** on an uncertain result. A stale base returns 409 `conflict`; fetch the new head and merge or fork explicitly. Never force a stale update. On 409 `missing_blobs` (including size mismatch), recheck the manifest and staging. On `upload_in_progress` retry after backoff. Request IDs are unique per account. 401 means an invalid session, 403 account mismatch or subscription required, 413 quota/size, 503 a service/storage failure. Responses have an `error` code, never raw provider errors.

Deck/request IDs: 1–128 ASCII letters, digits, `-` or `_`. Titles: 1–200 non-control characters, not all whitespace. JSON ≤1 MiB, ≤2,048 files or hashes, ≤16 MiB per blob, ≤1 GB per logical deck, independent of the plan. Required `deck.json` (≤1 MiB) and `theme.css`. Optional `slides/<id>.html`, `layouts/<id>.html`, `components/<id>.html` and supported image/font/audio/video files under `assets/`. No absolute paths, hidden files, traversal, reserved Windows names or conflicting filenames. The server validates paths, sizes and bytes, not embedded slide references or HTML safety: the native client must independently validate the deck and treat imported HTML as untrusted.

413 errors distinguish `file_too_large`, `manifest_too_large`, `deck_too_large`, `history_quota_exceeded` and `quota_exceeded`. Multipart uploads and self-service history pruning are **not** supported. A capacity upgrade cannot resolve a file, deck or history limit. Do not advise account deletion to free space.

## Optional private R2 byte ceiling

Install 0002 as a single [D1 transaction](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) while writes and garbage collection are paused. The migration seeds the ledger from **all** existing blob rows, not just current decks. Compare the private bucket inventory with D1 first: an object without a reservation is outside this guard. Resolve any mismatch before enabling writes or restoring a backup. Use one database per isolated bucket, no alternate writers, no unrelated data and no public object route. If sharding, allocate a separate budget to each shard.

The operator, never a client, can set a reviewed integer byte limit with a bound statement on the private D1 database:

```sql
UPDATE r2_budget SET cap_bytes = ? WHERE id = 1;
```

The default is SQL NULL (not activated). Zero freezes new objects, including empty objects. Reducing the limit below existing usage never deletes anything. Verify one row was updated and privately reconcile `reserved_bytes` with `SELECT COALESCE(SUM(size), 0) FROM blobs`; do not expose either result over HTTP. The insert trigger serializes concurrent reservations and rolls back the whole insertion before R2 PUT when full. Existing deduplication retries do not reserve twice. Retained revisions, pending/staged objects and in-progress purges remain charged until [R2 confirms deletion](https://developers.cloudflare.com/r2/reference/consistency/) and the row removal commits. A blocked new reservation returns the ordinary 503 `unavailable`, not a larger-plan upsell. Keep reads, exports, cancellation and cleanup available.

This limits managed bytes, **not the invoice**. It does not cap [billable operations or other services](https://developers.cloudflare.com/r2/pricing/) and does not reserve space promised to new subscribers. Maintain separate admission control at checkout. Monitor capacity, purge failures and operation counts privately. Rate-limit uploads and checkout attempts per verified account, with separate edge abuse protection for unauthenticated requests. Honor backoff, keep authenticated reads and payment revocations independent. [Workers rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) are approximate per location, not strict global counters.

## Accounting and recovery

A D1 reservation charges unique bytes **per account** before the R2 write. A random generation in each private object key makes delayed cleanup safe. D1 admits only staged/saved hashes of the right size when executing an atomic revision compare-and-swap. A trigger publishes the head, marks referenced blobs permanent and accounts metadata in the same transaction. Timed-out leases (1h) and unreferenced uploads (48h) are reclaimed by the hourly job in batches of 500. Quota is released only after R2 deletion succeeds.

Monthly PPT grants use decimal storage, not GiB: `10gb` = 10,000,000,000 bytes (₩2,900); `50gb` = 50,000,000,000 bytes (₩5,900); `100gb` = 100,000,000,000 bytes (₩9,900). Only a verified ledger response with the exact tier/bytes grants access; no configured fallback, client parameter or game purchase can increase storage. An expired or invalid grant gives zero writable quota. A downgrade below current usage blocks uploads and revision publication without deleting data. A valid renewal with sufficient capacity restores writes. Existing versions stay readable/exportable by the authenticated owner.

Usage includes old versions and in-flight reservations; no cross-account deduplication. Separate abuse ceilings per account: 100,000 blobs, 1,000 decks, 32 MiB of revision metadata. There is no automatic pruning of committed history or user-facing revision deletion in v1. Plan D1 capacity and sharding, operational alerting on failed cleanup/metadata limits, and a user-visible retention policy before scaling. Data is not end-to-end encrypted. This is snapshot synchronization, not live collaborative editing or a backup of Git history, source decks or release archives.
