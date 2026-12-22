import { body, bytes, type Env, HttpError, json, privateHeaders } from "./protocol";

const productUrl = "https://entitlements.internal/v1/decko_ppt/";
const billingUrl = "https://billing.internal/v1/";
const voucherUrl = "https://ppt-subscriptions.internal/v1/redeem";
const closeId = /^[a-f0-9]{64}$/;
const canonicalDate = (value: unknown): value is string => typeof value === "string" && value.length === 24 &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const tiers = { "10gb": 10_000_000_000, "50gb": 50_000_000_000, "100gb": 100_000_000_000 } as const;
type Tier = keyof typeof tiers;
const prices: Record<Tier, number> = { "10gb": 2900, "50gb": 5900, "100gb": 9900 };
type Change = "upgrade-preview" | "upgrade";

function liveDate(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 30) return false;
  const ts = Date.parse(value);
  return Number.isFinite(ts) && ts > Date.now() && new Date(ts).toISOString() === value;
}
function validQuoteId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function tier(value: unknown): value is Tier {
  return typeof value === "string" && Object.hasOwn(tiers, value);
}

function configured(env: Env) {
  return env.BILLING_ENABLED === "true" && !!env.BILLING
    && (env.PPT_BILLING_ENV === "live" || env.PPT_BILLING_ENV === "sandbox");
}

export function voucherEnabled(env: Env) {
  return ((env.PPT_BILLING_ENV === "sandbox" && env.PPT_SUBSCRIPTION_OFFICE === "staged-v1") ||
    (env.PPT_BILLING_ENV === "live" && env.PPT_SUBSCRIPTION_OFFICE === "invites-v1")) &&
    !!env.PPT_VOUCHER_REDEEMER;
}
type Voucher = { redeemAvailable: boolean; grant?: { tier: Tier; until: string } };

export async function redeemVoucher(req: Request, env: Env, account: string) {
  if (!voucherEnabled(env)) throw new HttpError(404, "not_found");
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") throw new HttpError(400, "voucher_invalid");
  const input = await body(req, 128);
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length !== 1 ||
    !("code" in input) || typeof input.code !== "string" || !/^DP-G-[A-F0-9]{48}$/.test(input.code))
    throw new HttpError(400, "voucher_invalid");
  // Recognition of the private binding alone does not authorize code redemption on an account.
  const state = await membership(env, account);
  if (!state.voucher || (!state.voucher.redeemAvailable && !state.voucher.grant))
    throw new HttpError(404, "voucher_invalid");
  const response = await env.PPT_VOUCHER_REDEEMER!.fetch(voucherUrl, {
    method: "POST", redirect: "manual", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accountId: account, code: input.code }),
  });
  if (response.status === 404) throw new HttpError(404, "voucher_invalid");
  if (response.status === 429) throw new HttpError(429, "rate_limited");
  if (response.status !== 200) throw new HttpError(503, "voucher_unavailable");
  const accepted = await response.json<{ active?: unknown }>();
  if (accepted.active !== true) throw new HttpError(503, "voucher_unavailable");
  return json({ active: true });
}

// Only a bound, authenticated billing ledger can grant a tier. Fail closed
// on old annual grants, missing fields, bad account/price mappings, or expiry.
export async function membership(env: Env, account: string) {
  const result: { quotaBytes: number; voucher?: Voucher; billing: {
    tier: Tier | null; checkoutEnabled: boolean; manageEnabled: boolean; availableTiers?: Tier[];
    paidUntil?: string; checkoutChecking?: boolean; pendingTier?: Tier; pendingUntil?: string;
    upgradeTiers?: Tier[]; upgradePending?: boolean; upgradeScheduled?: { tier: Tier; startsAt: string }; upgradeBlocked?: "billing_past_due" | "billing_renewal_lock" | "billing_no_renewal";
  } } = { quotaBytes: 0, billing: { tier: null, checkoutEnabled: false, manageEnabled: false } };
  const response = await env.ENTITLEMENTS.fetch(productUrl + account, { redirect: "manual" });
  if (response.status === 404) return result;
  if (response.status !== 200) throw new HttpError(503, "subscription_unavailable");
  const value = await response.json<Record<string, unknown>>();
  if (value.accountId !== account || value.product !== "decko_ppt") return result;
  if (value.status === "active" && tier(value.tier) && tiers[value.tier] === value.quotaBytes
    && typeof value.expiresAt === "string") {
    const expiry = Date.parse(value.expiresAt);
    if (Number.isFinite(expiry) && new Date(expiry).toISOString() === value.expiresAt && expiry > Date.now()) {
      result.billing.tier = value.tier;
      result.quotaBytes = tiers[value.tier];
      result.billing.paidUntil = value.expiresAt;
    }
  }
  if (configured(env)) {
    result.billing.checkoutEnabled = value.status === "inactive" && value.checkoutEnabled === true;
    result.billing.manageEnabled = value.manageEnabled === true;
    // A hint only. The billing ledger must reserve capacity atomically when
    // creating checkout. Never return inventory or other accounts' usage.
    if (Object.hasOwn(value, "availableTiers")) {
      const list = value.availableTiers;
      const allowed = Array.isArray(list) && list.every(tier) ? new Set<Tier>(list) : new Set<Tier>();
      result.billing.availableTiers = Object.keys(tiers).filter(tier).filter(id => allowed.has(id));
      if (!result.billing.availableTiers.length) result.billing.checkoutEnabled = false;
    }
    if (value.status === "inactive" && !result.billing.tier && !result.billing.manageEnabled) {
      if (value.checkoutChecking === true) {
        result.billing.checkoutChecking = true;
        result.billing.checkoutEnabled = false;
        result.billing.availableTiers = [];
      }
      if (tier(value.pendingTier)) {
        result.billing.pendingTier = value.pendingTier;
        if (canonicalDate(value.pendingUntil)) result.billing.pendingUntil = value.pendingUntil;
      }
    }
    const { billing } = result;
    if (value.upgradeBlocked === "billing_renewal_lock" || value.upgradeBlocked === "billing_past_due" || value.upgradeBlocked === "billing_no_renewal") {
      billing.upgradeBlocked = value.upgradeBlocked;
      billing.checkoutEnabled = false;
    }
    const from = billing.tier;
    if (from && value.upgradePending === false && value.upgradeScheduled && typeof value.upgradeScheduled === "object") {
      const schedule = value.upgradeScheduled as Record<string, unknown>;
      if (tier(schedule.tier) && tiers[schedule.tier] > tiers[from] && liveDate(schedule.startsAt) && schedule.startsAt === billing.paidUntil)
        billing.upgradeScheduled = { tier: schedule.tier, startsAt: schedule.startsAt };
    }
    if (typeof value.upgradePending === "boolean" && (from || value.upgradePending)) {
      billing.upgradePending = value.upgradePending;
      const choices = value.upgradeTiers;
      if (from && Array.isArray(choices) && choices.every(tier) && !billing.upgradePending && !billing.upgradeBlocked && !billing.upgradeScheduled) {
        billing.upgradeTiers = Object.keys(tiers).filter(tier).filter(t => tiers[t] > tiers[from] && choices.includes(t));
      }
    }
  }
  if (voucherEnabled(env) && value.voucher && typeof value.voucher === "object") {
    const code = value.voucher as Record<string, unknown>;
    if (typeof code.redeemAvailable === "boolean") {
      result.voucher = { redeemAvailable: code.redeemAvailable };
      if (code.grant && typeof code.grant === "object") {
        const grant = code.grant as Record<string, unknown>;
        if (tier(grant.tier) && grant.quotaBytes === tiers[grant.tier] && liveDate(grant.until)) {
          result.quotaBytes = Math.max(result.quotaBytes, tiers[grant.tier]);
          result.voucher.grant = { tier: grant.tier, until: grant.until };
          result.voucher.redeemAvailable = false;
          // The temporary quota is not a billing tier, renewal or pending purchase.
          if (!result.billing.tier && !result.billing.pendingTier) {
            result.billing.checkoutEnabled = false;
            result.billing.availableTiers = [];
          }
        }
      }
    }
  }
  return result;
}

function internal(env: Env, action: "can-erase" | "erase" | "checkout" | "manage" | "discard-draft" | Change, data: object) {
  if (!env.BILLING) throw new HttpError(503, "billing_unavailable");
  return env.BILLING.fetch(billingUrl + action, {
    method: "POST", redirect: "manual", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

// No HTTP path reaches this preflight. It must never authorize an erase by
// itself: the ledger checks again atomically when unlinking the account.
export async function billingPreflight(env: Env, accountId: string): Promise<"allowed" | "subscription" | "retry"> {
  try {
    const result = await internal(env, "can-erase", { accountId });
    if (result.status === 200) return "allowed";
    if (result.status === 409) return "subscription";
  } catch {
    // No state change on provider failure or a missing service binding.
  }
  return "retry";
}

// No HTTP path reaches this operation. The issuer calls the dedicated RPC
// only for explicit account erasure. This is not a subscription cancellation.
export async function unlinkBilling(env: Env, accountId: string) {
  return (await internal(env, "erase", { accountId })).status === 200;
}

export async function billingAction(req: Request, env: Env, accountId: string, action: "checkout" | "manage") {
  if (!configured(env)) throw new HttpError(503, "billing_unavailable");
  const data = await body(req, 1024);
  const checkout = action === "checkout";
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "invalid_billing_request");
  const count = Object.keys(data).length;
  if (checkout ? !("tier" in data) || !tier(data.tier) ||
    (count !== 1 && (count !== 2 || !("closeOnExit" in data) || typeof data.closeOnExit !== "boolean")) : count !== 0) {
    throw new HttpError(400, "invalid_billing_request");
  }
  const closeOnExit = checkout && "closeOnExit" in data && data.closeOnExit === true;
  const { billing } = await membership(env, accountId);
  if (checkout && billing.checkoutChecking) throw new HttpError(409, "billing_pending");
  if (!(checkout ? billing.checkoutEnabled : billing.manageEnabled)) throw new HttpError(409, "billing_not_available");
  if (checkout && billing.availableTiers && !billing.availableTiers.includes((data as { tier: Tier }).tier)) {
    throw new HttpError(409, "billing_not_available");
  }
  const response = await internal(env, action, { ...data, accountId });
  if (response.status === 409 || response.status === 422) {
    const value = response.status === 409 && checkout ? await response.json<{ error?: unknown }>().catch(() => null) : null;
    throw new HttpError(response.status, value?.error === "billing_pending" ? "billing_pending" : "billing_not_available");
  }
  if (response.status !== 200) throw new HttpError(503, "billing_unavailable");
  const { url, closeToken } = await response.json<{ url: unknown; closeToken?: unknown }>();
  const pattern = checkout ? /^https:\/\/decko\.party\/checkout\/\?_ptxn=txn_[a-z0-9]{26}$/
    : env.PPT_BILLING_ENV === "sandbox"
      ? /^https:\/\/sandbox-customer-portal\.paddle\.com\/cpl_[a-z0-9]{26}$/
      : /^https:\/\/customer-portal\.paddle\.com\/cpl_[a-z0-9]{26}$/;
  if (typeof url !== "string" || !pattern.test(url)) throw new HttpError(503, "billing_unavailable");
  if (closeToken !== undefined && (!closeOnExit || typeof closeToken !== "string" || !closeId.test(closeToken)))
    throw new HttpError(503, "billing_unavailable");
  return json(closeOnExit && closeToken !== undefined ? { url, closeToken } : { url });
}

export async function discardDraft(req: Request, env: Env, accountId: string) {
  if (!configured(env)) throw new HttpError(503, "billing_unavailable");
  const data = await body(req, 1024);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "invalid_billing_request");
  const count = Object.keys(data).length;
  const proof = count === 1 && "closeToken" in data && typeof data.closeToken === "string" && closeId.test(data.closeToken)
    ? { closeToken: data.closeToken }
    : count === 2 && "tier" in data && tier(data.tier) && "pendingUntil" in data && canonicalDate(data.pendingUntil)
      ? { tier: data.tier, pendingUntil: data.pendingUntil } : null;
  if (!proof) throw new HttpError(400, "invalid_billing_request");
  // The ledger, not a transient session read, owns presenter's identity and
  // replay decisions. A replay can observe a terminal state without a write.
  const response = await internal(env, "discard-draft", { ...proof, accountId });
  if (response.status === 409) throw new HttpError(409, "billing_changed");
  const status = response.status;
  if (status === 200 || status === 202) {
    const value = await response.json<{ discarded?: unknown; pending?: unknown }>();
    if (status === 200 && value.discarded === true) return json({ discarded: true });
    if (status === 202 && value.pending === true) return json({ pending: true }, 202);
  }
  throw new HttpError(503, "billing_unavailable");
}

// No client-supplied amount, subscription ID, account or arbitrary price goes
// to the billing service. It owns quote matching, payment and reconciliation.
export async function changePlan(req: Request, env: Env, accountId: string, action: Change) {
  if (!configured(env)) throw new HttpError(503, "billing_unavailable");
  const data = await body(req, 1024);
  if (!data || typeof data !== "object" || Array.isArray(data) || !("tier" in data) || !tier(data.tier)
    || Object.keys(data).length !== (action === "upgrade-preview" ? 1 : 2)) {
    throw new HttpError(400, "invalid_billing_request");
  }
  const target = data.tier;
  const { billing } = await membership(env, accountId);
  const mismatch = new HttpError(409, "billing_changed");
  const invalid = new HttpError(400, "invalid_billing_request");
  const unavailable = new HttpError(503, "billing_unavailable");
  const input: { accountId: string; tier: Tier; quoteId?: string } = { accountId, tier: target };
  if (billing.upgradeBlocked) throw new HttpError(409, billing.upgradeBlocked);
  if (!billing.tier || billing.upgradePending !== false || !billing.upgradeTiers?.includes(target)) throw mismatch;
  if (action === "upgrade") {
    if (!("quoteId" in data) || !validQuoteId(data.quoteId)) throw invalid;
    input.quoteId = data.quoteId;
  }
  const res = await internal(env, action, input);
  if (res.status === 409) {
    const body = await res.json<{ error?: unknown }>().catch(() => null);
    if (body?.error === "billing_renewal_lock" || body?.error === "billing_past_due" || body?.error === "billing_no_renewal") throw new HttpError(409, body.error);
    throw mismatch;
  }
  if (res.status === 422) throw mismatch;
  if (res.status !== 200) throw unavailable;
  const reply = await res.json<Record<string, unknown>>();
  if (action === "upgrade" && reply.pending === true) return json({ pending: true });
  if (action === "upgrade-preview") {
    const { quoteId, fromTier, tier: to, mode, nowKrw, nextKrw, nextBilledAt, expiresAt } = reply;
    if (validQuoteId(quoteId) && fromTier === billing.tier && tier(fromTier) && to === target
      && mode === "next-renewal" && nowKrw === 0 && nextBilledAt === billing.paidUntil
      && nextKrw === prices[target] && liveDate(nextBilledAt) && liveDate(expiresAt)
      && Date.parse(expiresAt) < Date.parse(nextBilledAt)) {
      return json({ quoteId, fromTier, tier: target, mode, nowKrw, nextKrw, nextBilledAt, expiresAt });
    }
  }
  throw unavailable;
}

// Revocations and refunds must continue even during a sync or checkout pause.
// No bearer, cookie, identity assertion or other client header is forwarded.
// The private billing worker verifies Paddle's signature over the original bytes.
export async function webhook(req: Request, env: Env) {
  const signature = req.headers.get("Paddle-Signature");
  if (!signature || signature.length > 2048) throw new HttpError(401, "invalid_signature");
  if (!env.BILLING) throw new HttpError(503, "billing_unavailable");
  const response = await env.BILLING.fetch(billingUrl + "webhook", {
    method: "POST", redirect: "manual",
    headers: { "Content-Type": "application/json", "Paddle-Signature": signature },
    body: await bytes(req, 256 * 1024),
  });
  const code = [200, 400, 401, 413].includes(response.status) ? response.status : 503;
  return new Response(null, { status: code, headers: privateHeaders });
}
