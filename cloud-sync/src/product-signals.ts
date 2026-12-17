import { body, HttpError, privateHeaders } from "./protocol";

// Only a direct-distribution desktop client uses this route. It never uses a
// session, cookies, a customer's account or the document storage binding.
export interface SignalsConfig {
  PPT_SIGNALS?: string;
  PPT_SIGNALS_DB?: D1Database;
  PPT_SIGNALS_KEY?: string;
  PPT_SIGNALS_BUILDS?: string;
  PPT_SIGNALS_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> };
}
const dayMs = 86_400_000;
const dayOf = (now: number) => Math.floor((now + 32_400_000) / dayMs);
const iso = (d: number) => new Date(d * dayMs).toISOString().slice(0, 10);
const features = new Set([
  "active.all", "active.guest", "release", "platform.macos", "platform.windows", "platform.linux",
  "editor.interact", "slide.add", "present.start", "pptx.start", "pptx.complete", "pptx.failed",
  "pptx.held", "pptx.retry", "pdf.start", "pdf.fallback", "pdf.complete", "pdf.failed",
  "export.fast", "export.medium", "export.slow", "onboarding.create",
]);
const allowedVersion = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const mark = /^[a-f0-9]{64}$/;
function enabled(env: SignalsConfig) {
  const builds = env.PPT_SIGNALS_BUILDS?.split(",");
  return env.PPT_SIGNALS === "reviewed-direct-v1" && env.PPT_SIGNALS_DB && env.PPT_SIGNALS_LIMIT &&
    env.PPT_SIGNALS_KEY && mark.test(env.PPT_SIGNALS_KEY) && builds && builds.length <= 8 &&
    builds.every(v => allowedVersion.test(v)) ? builds : null;
}
type Packet = { v: 1; metric: string; day: number; build: string; token: string };
function valid(row: unknown, builds: string[], day: number): row is Packet {
  if (!row || typeof row !== "object" || Object.keys(row).sort().join(",") !== "build,day,metric,token,v") return false;
  const data = row as Packet;
  return data.v === 1 && data.day === day && builds.includes(data.build) &&
    features.has(data.metric) && typeof data.token === "string" && mark.test(data.token);
}
async function proof(secret: string, input: string) {
  const e = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", e.encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const bytes = await crypto.subtle.sign("HMAC", key, e.encode(input));
  return [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,"0")).join("");
}

export async function registerSignal(req: Request, env: SignalsConfig, now = Date.now()) {
  const builds = enabled(env);
  if (!builds || !env.PPT_SIGNALS_DB || !env.PPT_SIGNALS_LIMIT || !env.PPT_SIGNALS_KEY ||
      req.url !== "https://sync.decko.party/v1/analytics/signals" || req.method !== "POST")
    throw new HttpError(404, "not_found");
  const done = () => new Response(null, {status:204, headers:privateHeaders});
  if (req.headers.get("DNT") === "1" || req.headers.get("Sec-GPC") === "1") return done();
  if (["cookie","authorization","origin","referer","upgrade"].some(h=>req.headers.has(h)) ||
      req.headers.get("content-type") !== "application/json") throw new HttpError(400, "invalid_signal");
  const day = dayOf(now);
  const data = await body(req, 256);
  if (!valid(data, builds, day)) throw new HttpError(400, "invalid_signal");
  if (!(await env.PPT_SIGNALS_LIMIT.limit({key:"ppt-signals-v1"})).success) throw new HttpError(429, "rate_limited");
  const id = data.metric === "release" ? "release." + data.build.split(".").slice(0,2).join(".") : data.metric;
  const active = id === "active.all" || id === "active.guest";
  const key = await proof(env.PPT_SIGNALS_KEY,`ppt/signals/v1/${active ? "rolling" : day}/${id}/${data.token}`);
  const db = env.PPT_SIGNALS_DB;
  // D1 batches are atomic. Record a daily total only if the independent
  // once-per-metric proof (or the audience's last day) is new. No event log.
  const distinct = active
    ? "NOT EXISTS(SELECT 1 FROM signal_activity WHERE audience=? AND mark=? AND last>=?)"
    : "NOT EXISTS(SELECT 1 FROM signal_marks WHERE mark=?)";
  await db.batch([
    db.prepare(`INSERT INTO signal_counts SELECT ?,?,1 WHERE ${distinct}
      ON CONFLICT(day,metric) DO UPDATE SET n=n+1`).bind(day,id,...(active?[id,key,day]:[key])),
    active ? db.prepare(`INSERT INTO signal_activity VALUES(?,?,?)
      ON CONFLICT(audience,mark) DO UPDATE SET last=excluded.last WHERE last<excluded.last`).bind(id,key,day)
      : db.prepare("INSERT OR IGNORE INTO signal_marks VALUES(?,?)").bind(key,day),
  ]);
  return done();
}

export async function signalReport(env: SignalsConfig, now = Date.now()) {
  const db = env.PPT_SIGNALS_DB;
  if (!db || !enabled(env)) return null;
  const day = dayOf(now);
  const [coverage,counts,features] = await db.batch<Record<string,number|string>>([
    db.prepare("SELECT count(*) AS n FROM signal_counts WHERE metric='active.all' AND day BETWEEN ? AND ?").bind(day-29,day),
    db.prepare("SELECT audience,sum(last=?) AS dau,count(*) AS mau FROM signal_activity WHERE last BETWEEN ? AND ? GROUP BY audience").bind(day,day-29,day),
    db.prepare(`SELECT day,metric,n FROM signal_counts WHERE day BETWEEN ? AND ?
      AND metric NOT IN ('active.all','active.guest') AND n>=5 ORDER BY day,metric`).bind(day-7,day-1),
  ]);
  const observedDays = Number(coverage!.results[0]!.n);
  const active = (id:string) => {
    const row = counts!.results.find(v=>v.audience===id);
    return {dau: Number(row?.dau)||null,mau:observedDays===30 && row ? Number(row.mau):null};
  };
  return {version:1,app:"decko_ppt",asOf:new Date(now).toISOString(),day:iso(day),observedDays,
    all:active("active.all"),guest:active("active.guest"),
    rows:features!.results.map(r=>({day:iso(Number(r.day)),metric:r.metric,count:r.n}))};
}

// Pausing ingestion cannot pause erasure. A separate binding and a KST-midnight
// cleanup trigger are prerequisites for rollout.
export async function pruneSignals(env: SignalsConfig, now = Date.now()) {
  const db = env.PPT_SIGNALS_DB;
  if (!db) return;
  const day = dayOf(now);
  await db.batch([
    db.prepare("DELETE FROM signal_marks WHERE day<?").bind(day),
    db.prepare("DELETE FROM signal_counts WHERE day<?").bind(day-29),
    db.prepare("DELETE FROM signal_activity WHERE last<?").bind(day-29),
  ]);
}
