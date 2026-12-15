import { HttpError } from "./protocol";

type Counter = { limit(input: { key: string }): Promise<{ success: boolean }> };
export interface RequestLimits {
  REQUIRE_REQUEST_LIMITS?: string;
  PPT_WRITE_LIMIT?: Counter;
  PPT_CHECKOUT_LIMIT?: Counter;
}

export async function checkRequestLimit(env: RequestLimits, account: string, lane: "write" | "checkout") {
  const counter = lane === "checkout" ? env.PPT_CHECKOUT_LIMIT : env.PPT_WRITE_LIMIT;
  if (!counter) {
    if (env.REQUIRE_REQUEST_LIMITS === "true") throw new HttpError(503, "request_limit_unavailable");
    return;
  }
  // Scope by verified account, never by a caller-chosen forwarded ID or raw credential.
  let allowed: boolean;
  try { allowed = (await counter.limit({ key: "ppt:" + lane + ":" + account })).success === true; }
  catch { throw new HttpError(503, "request_limit_unavailable"); }
  if (!allowed) throw new HttpError(429, "rate_limited");
}
