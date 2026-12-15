import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("private staging template has no live grants, credentials, domains or billing authority", async () => {
  const config = JSON.parse(await readFile("wrangler.example.jsonc", "utf8"));
  assert.equal(config.name, "decko-ppt-sync-staging");
  assert.equal(config.main, "src/index.ts");
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.observability.enabled, false);
  for (const key of ["route", "routes", "account_id", "assets", "env"]) assert(!Object.hasOwn(config, key));
  assert.deepEqual(config.vars, { SYNC_ENABLED: "false", BILLING_ENABLED: "false", PPT_USAGE_ENABLED: "false", PPT_BILLING_ENV: "sandbox" });
  assert.deepEqual(config.d1_databases, [{
    binding: "DB", database_name: "decko-ppt-sync-staging",
    database_id: "REPLACE_WITH_PRIVATE_STAGING_D1_ID", migrations_dir: "migrations",
  }]);
  assert.deepEqual(config.r2_buckets, [{ binding: "BLOBS", bucket_name: "decko-ppt-sync-staging" }]);
  assert.deepEqual(config.services, [
    { binding: "IDENTITY", service: "decko-ppt-issuer-staging" },
    { binding: "ENTITLEMENTS", service: "decko-ppt-entitlements-staging", entrypoint: "EntitlementReader" },
    { binding: "BILLING", service: "decko-ppt-entitlements-staging", entrypoint: "PptBilling" },
  ]);
});
