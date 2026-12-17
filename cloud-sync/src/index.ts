import { registerSignal, signalReport, pruneSignals, type SignalsConfig } from "./product-signals";
import { WorkerEntrypoint } from "cloudflare:workers";
import { authenticate } from "./auth";
import { eraseUsage, pruneUsage, usageOverview, usageVisit, type UsageConfig } from "./usage";
import { checkRequestLimit, type RequestLimits } from "./request-limits";
import { membership, billingAction, discardDraft, changePlan, billingPreflight, unlinkBilling, webhook, redeemVoucher } from "./billing";
import { upload, download, missing, sweep, erase } from "./blobs";
import { catalog, list, publish, read } from "./decks";
import { body, hashes, HttpError, json, manifest, type Env } from "./protocol";

// Only the verified account issuer may be bound to this named entrypoint.
// There is intentionally no HTTP deletion route.
export class SyncErasure extends WorkerEntrypoint<Env & UsageConfig> {
  async canEraseAccount(account: string): Promise<"allowed" | "subscription" | "retry"> {
    if (typeof account !== "string" || !/^[a-f0-9]{64}$/.test(account)) return "retry";
    return billingPreflight(this.env, account);
  }

  async eraseAccount(account: string): Promise<boolean> {
    if (typeof account !== "string" || !/^[a-f0-9]{64}$/.test(account)) return false;
    // Do not remove slides if cancellation is unresolved. The ledger fences
    // future billing first; retries of each stage must be idempotent.
    if (!await unlinkBilling(this.env, account)) return false;
    return await erase(this.env, account) && await eraseUsage(this.env, account);
  }
}

// Office can reach this only through an app-specific private binding. It must
// authorize the PPT operator before calling; there is no HTTP read route.
export class PptAnalyticsRead extends WorkerEntrypoint<Env & UsageConfig> {
  overview() { return usageOverview(this.env); }
}

// Isolated, read-only service binding. This is not a public HTTP report route.
export class PptSignalsRead extends WorkerEntrypoint<SignalsConfig> {
  signals() { return signalReport(this.env); }
}

async function sync(req: Request, env: Env & RequestLimits & UsageConfig & SignalsConfig) {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;
  if (path === "/v1/analytics/signals") return registerSignal(req, env);
  if (path === "/v1/analytics/visit" && method === "POST" && !url.search) return usageVisit(req, env);
  if (path === "/v1/billing/webhook" && method === "POST" && !url.search) return webhook(req, env);
  if (env.SYNC_ENABLED !== "true") throw new HttpError(503, "unavailable");
  const session = path === "/v1/session" && method === "GET";
  const account = await authenticate(req, env, session);
  const change = path === "/v1/billing/upgrade-preview" ? "upgrade-preview"
    : path === "/v1/billing/upgrade" ? "upgrade" : null;
  const redeem = path === "/v1/billing/redeem" && method === "POST";
  if (redeem && (env.PPT_BILLING_ENV !== "sandbox" || env.PPT_SUBSCRIPTION_OFFICE !== "staged-v1" || !env.PPT_VOUCHER_REDEEMER))
    throw new HttpError(404, "not_found");
  if ((redeem || path === "/v1/billing/checkout" || path === "/v1/billing/discard-draft" || change) && method === "POST") {
    await checkRequestLimit(env, account, "checkout");
  } else if ((method === "PUT" && /^\/v1\/blobs\/[a-f0-9]{64}$/.test(path)) ||
      (method === "POST" && (path === "/v1/blobs/missing" || /^\/v1\/decks\/[a-zA-Z0-9_-]{1,128}\/revisions$/.test(path)))) {
    await checkRequestLimit(env, account, "write");
  }
  const state = await env.DB.prepare("SELECT used_bytes, erased FROM accounts WHERE account_id = ?")
    .bind(account).first<{ used_bytes: number; erased: number }>();
  if (state?.erased) throw new HttpError(401, "unauthorized");

  const history = /^\/v1\/decks\/([a-zA-Z0-9_-]{1,128})\/revisions$/.exec(path);
  if (url.search && !(history && method === "GET" && /^\?before=[1-9][0-9]{0,15}$/.test(url.search))) {
    throw new HttpError(400, "invalid_query");
  }
  const usedBytes = state?.used_bytes ?? 0;
  if (session) {
    const { billing, quotaBytes, voucher } = await membership(env, account);
    return json({ accountId: account, canWrite: quotaBytes > 0 && usedBytes <= quotaBytes,
      quotaBytes, usedBytes, billing, ...(voucher && { voucher }) });
  }
  if (redeem) return redeemVoucher(req, env, account);
  if (change && method === "POST") return changePlan(req, env, account, change);
  if (path === "/v1/billing/checkout" && method === "POST") return billingAction(req, env, account, "checkout");
  if (path === "/v1/billing/discard-draft" && method === "POST") return discardDraft(req, env, account);
  if (path === "/v1/billing/manage" && method === "POST") return billingAction(req, env, account, "manage");
  if (path === "/v1/blobs/missing" && method === "POST") return missing(env, account, hashes(await body(req)));
  const blob = /^\/v1\/blobs\/([a-f0-9]{64})$/.exec(path);
  if (blob && (method === "GET" || method === "HEAD")) return download(env, account, blob[1]!, method === "HEAD");
  if (path === "/v1/decks" && method === "GET") return catalog(env, account);
  if (history && method === "GET") {
    const before = Number(url.searchParams.get("before") ?? Number.MAX_SAFE_INTEGER);
    if (!Number.isSafeInteger(before)) throw new HttpError(400, "invalid_query");
    return list(env, account, history[1]!, before);
  }
  const deck = /^\/v1\/decks\/([a-zA-Z0-9_-]{1,128})(?:\/revisions\/([1-9][0-9]{0,15}))?$/.exec(path);
  if (deck && method === "GET") {
    const revision = deck[2] ? Number(deck[2]) : undefined;
    if (revision && !Number.isSafeInteger(revision)) throw new HttpError(400, "invalid_revision");
    return read(env, account, deck[1]!, revision);
  }
  if ((blob && method === "PUT") || (history && method === "POST")) {
    const { quotaBytes } = await membership(env, account);
    if (!quotaBytes) throw new HttpError(403, "subscription_required");
    if (usedBytes > quotaBytes) throw new HttpError(413, "quota_exceeded");
    if (blob) return upload(req, env, account, blob[1]!, quotaBytes);
    return publish(env, account, history![1]!, manifest(await body(req)), quotaBytes);
  }
  throw new HttpError(404, "not_found");
}

export default {
  async fetch(req, env) {
    try {
      return await sync(req, env);
    } catch (error) {
      if (error instanceof HttpError) {
        const response = json({ error: error.message }, error.status);
        if (error.status === 429) response.headers.set("Retry-After", "60");
        return response;
      }
      // Never reflect driver errors, deck content, tokens or account details.
      return json({ error: "unavailable" }, 503);
    }
  },
  async scheduled(_controller, env) {
    await Promise.all([env.SYNC_ENABLED === "true" ? sweep(env) : undefined, pruneUsage(env), pruneSignals(env)]);
  },
} satisfies ExportedHandler<Env & RequestLimits & UsageConfig & SignalsConfig>;
