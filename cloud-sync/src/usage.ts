import { authenticate } from "./auth";
import { body, HttpError, privateHeaders, type Env } from "./protocol";

export interface UsageConfig {
  PPT_USAGE_ENABLED?: string;
  PPT_USAGE_START?: string; // First complete/partial measurement day in Asia/Seoul.
  PPT_USAGE_PEPPER?: string; // Dedicated 32-byte secret, separate from billing/identity.
  PPT_USAGE_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> };
}
const DAY = 86_400_000, KST = 9 * 3_600_000, WINDOW = 30, RETAIN = 35, MIN_COHORT = 5;
const encode = new TextEncoder();
export function usageDay(now: number) {
  return new Date(now + KST).toISOString().slice(0, 10);
}
function startDay(env: UsageConfig) {
  const start = env.PPT_USAGE_START;
  if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
  const time = Date.parse(start + "T00:00:00Z");
  return Number.isFinite(time) && usageDay(time) === start ? start : null;
}
async function usageKey(env: UsageConfig) {
  const hex = env.PPT_USAGE_PEPPER;
  if (!hex || !/^[a-f0-9]{64}$/.test(hex)) return null;
  const bytes = Uint8Array.from(hex.match(/../g)!, byte => parseInt(byte, 16));
  return crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
async function dailySubject(key: CryptoKey, day: string, account: string) {
  const value = await crypto.subtle.sign("HMAC", key, encode.encode("decko_ppt/usage/v1/" + day + "/" + account));
  return Array.from(new Uint8Array(value), x => x.toString(16).padStart(2, "0")).join("");
}
type Platform = "macos" | "windows" | "linux" | "other";

export async function usageVisit(req: Request, env: Env & UsageConfig, now = Date.now()) {
  const start = startDay(env), day = usageDay(now);
  if (env.PPT_USAGE_ENABLED !== "true" || !start || start > day) throw new HttpError(404, "not_found");
  const key = await usageKey(env);
  if (!key) throw new HttpError(503, "unavailable");
  const account = await authenticate(req, env, true);
  const data = await body(req, 256);
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      Object.keys(data).sort().join(",") !== "platform,version" ||
      !("platform" in data && typeof data.platform === "string" &&
          ["macos", "windows", "linux", "other"].includes(data.platform)) ||
      !("version" in data && typeof data.version === "string" &&
          /^(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})$|^other$/.test(data.version))) {
    throw new HttpError(400, "invalid_usage");
  }
  // Independent lane. A missing or broken counter must not degrade to
  // unbounded D1 writes, and analytics never consumes sync or checkout quota.
  let permitted: boolean;
  try {
    if (!env.PPT_USAGE_LIMIT) throw new Error("missing limiter");
    permitted = (await env.PPT_USAGE_LIMIT.limit({ key: "ppt:usage:" + account })).success === true;
  } catch {
    throw new HttpError(503, "request_limit_unavailable");
  }
  if (!permitted) throw new HttpError(429, "rate_limited");
  // The tombstone predicate is part of the insert, preventing a late request
  // from reviving a deleted row after erasure.
  const subject = await dailySubject(key, day, account);
  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO ppt_usage_day
      SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE account_id=? AND erased=1)
      `).bind(day, subject, data.platform, data.version, account),
    env.DB.prepare(`INSERT OR IGNORE INTO ppt_usage_observed (day)
      SELECT ? WHERE EXISTS (SELECT 1 FROM ppt_usage_day WHERE day=? AND daily_subject=?)`).bind(day, day, subject),
  ]);
  return new Response(null, { status: 204, headers: privateHeaders });
}

export async function usageOverview(env: Env & UsageConfig, now = Date.now()) {
  const { DB } = env, today = usageDay(now);
  const start = startDay(env);
  const trackingSince = start && start <= today ? start : null;
  const days: { day: string; activeAccounts: number }[] = [];
  const base = { timeZone: "Asia/Seoul" as const, windowDays: WINDOW, today, trackingSince, days };
  if (!trackingSince) return { ...base, breakdownDay: null, platforms: [], versions: [] };
  const from = [trackingSince, usageDay(now - (WINDOW - 1) * DAY)].sort()[1]!;
  const beforeToday = usageDay(now - DAY);
  const observed = await DB.prepare(`SELECT observed.day, count(usage.daily_subject) AS activeAccounts
    FROM ppt_usage_observed observed LEFT JOIN ppt_usage_day usage ON observed.day = usage.day
    WHERE observed.day BETWEEN ? AND ? GROUP BY observed.day ORDER BY observed.day`)
    .bind(from, today).all<{day: string; activeAccounts: number}>();
  days.push(...observed.results);
  const breakdownDay = days.some(row => row.day === beforeToday) ? beforeToday : null;
  if (!breakdownDay) return { ...base, breakdownDay, platforms: [], versions: [] };
  // Only one static day, no custom date ranges, filters, or platform-version
  // cross-tab. Small groups are omitted rather than exposing individual rows.
  const platformQuery = DB.prepare(`SELECT platform, count(*) AS activeAccounts FROM ppt_usage_day
    WHERE day = ? GROUP BY platform HAVING count(*) >= ? ORDER BY activeAccounts DESC, platform`);
  const versionQuery = DB.prepare(`SELECT version, count(*) AS activeAccounts FROM ppt_usage_day
    WHERE day = ? GROUP BY version HAVING count(*) >= ? ORDER BY activeAccounts DESC, version LIMIT 12`);
  const [platforms, versions] = await Promise.all([
    platformQuery.bind(breakdownDay, MIN_COHORT).all<{ platform: Platform; activeAccounts: number }>(),
    versionQuery.bind(breakdownDay, MIN_COHORT).all<{ version: string; activeAccounts: number }>(),
  ]);
  return { ...base, breakdownDay, platforms: platforms.results, versions: versions.results };
}

export async function pruneUsage(env: Env & UsageConfig, now = Date.now()) {
  if (!startDay(env)) return;
  const cutoff = usageDay(now - (RETAIN - 1) * DAY);
  // A clock tick does not prove that authenticated ingest was reachable.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM ppt_usage_day WHERE day < ?").bind(cutoff),
    env.DB.prepare("DELETE FROM ppt_usage_observed WHERE day < ?").bind(cutoff),
  ]);
}

// Only after existing PPT-account erasure has set the D1 tombstone. This is
// also called when collection is paused to remove previously retained rows.
export async function eraseUsage(env: Env & UsageConfig, account: string, now = Date.now()) {
  if (!startDay(env)) return true;
  const key = await usageKey(env);
  if (!key) return false;
  const days = Array.from({length: RETAIN}, (_, i) => usageDay(now - i * DAY));
  const refs = await Promise.all(days.map(async day => [day, await dailySubject(key, day, account)] as const));
  await env.DB.batch(refs.map(([day, subject]) => env.DB
    .prepare("DELETE FROM ppt_usage_day WHERE day=? AND daily_subject=?").bind(day, subject)));
  return true;
}
