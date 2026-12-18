# PPT product counts v1 · disabled until approved

These are installation counts, not accounts, billing records or people. This is
a distinct path from signed-in daily usage. A build never runs both collectors.

## Contract

- A foreground action in a trusted, focused desktop window starts a day's
  activity. No home view, account check, polling, remote collaborator, hidden
  window or background sync. New installations default to sharing. The first notice offers
  “Don’t share” and “Keep sharing”. A saved refusal or old dismissal stays off. When account state is unresolved the installation
  still counts toward the total, but not the signed-out subset.
- The local on/off preference also covers signed-out use. A previous explicit
  refusal carries over; a prior opt-in cannot dismiss this new notice. DNT/GPC
  prevent sending. Switching off stops transport and removes the local secret.
  Never replay actions after a preference change or failed delivery.
- One metric per request to the fixed, no-cookie endpoint. Only the allowlisted
  metric, app build, KST day, version and scoped proof can be sent. Never send
  documents, paths, titles, prompts, account IDs, credentials, timestamps,
  errors or payment data. Do not log request bodies, client addresses or
  identifiers in diagnostics, traces, proxy or edge logs.
- DAU measures distinct active installations today (KST); MAU counts distinct
  installations in today and the preceding 29 KST days, never a sum of DAUs.
  The signed-out subset overlaps with the total. Switching accounts does not
  create another installation. Clearing local data or using another machine can.
  The server stores only the most recent day of each audience-specific HMAC.
  After 30 inactive dates the mark expires. The local random source never leaves
  the installation, and is replaced after a 30-day gap.
- The private report returns null when a cell cannot be established. MAU is
  withheld until all 30 days have at least one observed active installation.
  These days are evidence of use, not certification of uninterrupted uptime.
  Rebuild coverage after any namespace or key rotation. Anonymous signals are
  best-effort product indicators, never payment, fraud or identity evidence.
- Features are counts of installations per day with that event, not total
  events or ordered individual journeys. Independent marks expire daily.
  Editor interaction, deck creation, slide addition, presentation and export
  stages (including retries, held/fallback and failure) are separate. Export
  latency bands: under 3 s, 3–<15 s, at least 15 s. Platform family and major.minor
  release are unjoined. Only cells with at least five installations from the
  last seven complete days appear in the report.

## Deployment prerequisites (not configured by this change)

1. Review disclosure, retention, lawful basis, age and region by distribution.
   Only approve default-on where permitted. Keep ingestion off otherwise. Do not enable collection in store builds,
   for unidentified audiences or before approval. The client gate is build-wide,
   not a mechanism for geofencing. Verify transport logging and erasure first.
2. Use a dedicated PPT_SIGNALS_DB, not an existing account, usage, sync or
   billing database. Apply only signal-migrations/0001_product_counts.sql there.
   Schedule and monitor erasure at 15:00 UTC (KST midnight) independently of
   whether ingestion is enabled. Retain that binding while retiring the feature.
3. Require a dedicated 64-lowercase-hex PPT_SIGNALS_KEY, a PPT_SIGNALS_LIMIT
   rate limiter and PPT_SIGNALS_BUILDS (1–8 exact x.y.z builds, comma-separated).
   The worker only accepts PPT_SIGNALS=reviewed-direct-v1. The only report route
   is the private PptSignalsRead.signals() service binding. Wire separately to
   the signed decko-ppt-signals office importer. Never publish this service or
   a raw database export. Office checks role, suppression and audit separately.
4. Only for reviewed direct desktop distributions build both Rust and Vite with
   DECKO_PPT_SIGNALS_V1=reviewed-direct-default-on-v1, DECKO_PPT_USAGE_V1 disabled and
   DECKO_CLOUD_SYNC_URL=https://sync.decko.party. The release workflow takes
   these values from repository variables for tags and manual releases only.
   Leave the signals variable unset until default-on approval. Without this gate,
   desktop settings store the preference locally but no signals are sent. Test signed-out, prior refusal,
   opt-out during flight, privacy signals and midnight rollover before rollout.
   Disable worker ingestion first to pause, then retire clients without removing
   scheduled cleanup. Never deploy, rotate keys or provision paid resources as a
   side effect of testing.
