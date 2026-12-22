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
| GET /v1/session | `{accountId, canWrite, quotaBytes, usedBytes, billing:{tier,checkoutEnabled,manageEnabled,availableTiers?,paidUntil?,pendingTier?,pendingUntil?,checkoutChecking?}}` |
| POST /v1/billing/checkout | `{tier,closeOnExit?}` → `{url,closeToken?}`. Only a native in-app handoff sends `closeOnExit:true`; browser and older clients omit or send false. A redirect does **not** grant access. |
| POST /v1/billing/discard-draft | `{closeToken}` (native X) or `{tier,pendingUntil}` (explicit legacy cleanup). 200 `{discarded:true}` only after verified unpaid cancellation; 202 `{pending:true}` while unresolved; 409 stale/changed. |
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

Checkout and discard use the same per-account billing request limit. Hold the optional close token in the native payment window's original account context only; opening checkout again invalidates the previous token on that order. While a native token is live, pending-tier display is available but the legacy manual recovery version `pendingUntil` is omitted for ten minutes. The current native token still works for its original draft until draft expiry. A surviving browser window must not send native close. Neither a window event, a draft expiry, nor a 202 response grants rights or means cancellation succeeded. If `billing.checkoutChecking` is true, keep new and resumed checkout disabled and refresh session; the ledger returns `billing_pending` for competing requests. `paidUntil` only represents the verified paid period. Never infer pending or canceled from unavailable tiers alone.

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

## Optional first-party PPT usage statistics

The desktop asks once per verified PPT account on this device with two equally available choices, without blocking deck work. Settings › General changes this account's local choice. Switching accounts does not carry over the old choice. No event is sent before an affirmative choice, after opt-out or sign-out, in hidden windows, from browser collaborators, or for time spent offline; there is no event queue or catch-up. A signed-in consenting user can count without a paid plan. New builds remain inactive unless both the existing pinned Decko sync origin and `DECKO_PPT_USAGE_V1=1` are deliberately compiled in. The release workflow sets the build flag to `0` and the Worker example sets `PPT_USAGE_ENABLED=false`. Enabling collection requires separate review of the app build flag, the database migration, the live Worker configuration, the privacy notice, and the private Office access binding. Shipping this code neither applies the migration nor enables collection.

`POST /v1/analytics/visit` accepts only native product authorization and a 256-byte JSON body `{platform,version}`, never an ID, IP, exact timestamp, email, title, content, file path or other app event. Platform is `macos|windows|linux|other`; version is the bounded public app version (no pre-release or build suffix), or `other`. The same account counts once per KST day across consenting devices, first platform/version wins. Use migration `0003_usage.sql` on the PPT-only database before opting in the service. The HMAC key `PPT_USAGE_PEPPER` must be a dedicated random 32-byte lowercase-hex secret, separate from identity and billing. The daily digest changes every day; nothing in these tables can group an account across days without the key. Do not log incoming bearer, request body, source IP or any digest at the edge.

Explicit provider configuration: `PPT_USAGE_ENABLED=true`, `PPT_USAGE_START=YYYY-MM-DD` (KST), the isolated analytics key, and a distinct `PPT_USAGE_LIMIT` per-account counter (e.g. 5 requests per minute per Cloudflare location), only after approval and privacy notice review. Analytics fails closed without its own limiter and cannot consume checkout or sync limits. The limiter is not a bill cap; add a separate edge guard for unauthenticated attempts before public activation. Keep the hourly Worker run to delete rows after 35 days. Only a successful consenting-account contribution marks a KST day observed. Never infer zero from an outage, disabled ingest or no valid traffic; erasing the last account’s contribution can leave an observed zero. Pausing ingestion does not prevent pruning. Account removal erases retained usage rows for the still-active secret after the existing tombstone, which prevents late pings from creating a new row. Keep the key on a collection pause. Do not rotate or discard it against retained usage without a privacy-reviewed wipe of the analytics tables; a lost key cannot re-identify previous daily rows. Provider backup retention also applies; do not restore expired snapshots into active statistics.

`PptAnalyticsRead.overview()` is a private named Worker entrypoint, not an HTTP read route. Bind only an Office server bridge that has separately authorized a PPT analytics role. It returns `timeZone: "Asia/Seoul"`, `windowDays:30`, `today`, `trackingSince`, `breakdownDay`, and aggregate `days`, `platforms`, `versions`. Measured day totals may be 0 or 1; dimensions are from yesterday only and show cohorts of at least 5. If yesterday wasn't observed, both breakdowns are empty. No admin account list, distinct multi-day users, event export, raw rows, per-account series, or cross-app data are available. Keep Deckoland analytics and credentials separate. A denied or unconfigured bridge must show unavailable, not synthetic counts.


### Same-subscription upgrade at renewal

The authenticated client can request `POST /v1/billing/upgrade-preview` with `{tier}` to receive an expiring quote with `mode:"next-renewal"`, `nowKrw:0`, and the exact monthly price and next billing date. `POST /v1/billing/upgrade` accepts only the reviewed `{tier,quoteId}`; its pending acknowledgment never grants storage or charges today. The session can then report `upgradePending` or `upgradeScheduled:{tier,startsAt}` independently of the current paid quota. Both routes share the authenticated checkout limiter and forward no account tokens or payment data.

### 클라우드 이용권 등록

운영에서는 `PPT_BILLING_ENV=live`와 `PPT_SUBSCRIPTION_OFFICE=invites-v1`, 시험에서는 `sandbox`와 `staged-v1`을 사용한다. 해당 환경의 [구독 원장](../cloud-entitlements/README.md#ppt-구독-초대권) `PptVoucherRedeemer`를 `PPT_VOUCHER_REDEEMER`로 연결한다. 앱은 주 창의 Decko 계정에서 등록하며, 네이티브 서비스 인증과 현재 계정의 세션을 다시 확인한다. 코드는 사용자 지정 계정, 요금, 수납 및 청구 정보와 함께 보낼 수 없다.

`GET /v1/session`의 `voucher`는 위 구성이 검증된 경우에만 나온다. `POST /v1/billing/redeem`은 해당 계정 한 번에 일회 코드를 확인하고, 실제 저장 공간은 다음 세션 조회에서만 확정된다. 구독과 이용권은 합산하지 않고 큰 용량만 사용한다. 계정의 유료 구독 및 갱신, 킥오프 주문, 취소나 기존 영수증과 분리된다. 등록일부터 30일 또는 90일 후 자동 결제 없이 끝난다.
