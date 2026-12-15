// Loopback only. The fake services below are never imported by the Worker.
import { readFile, readdir } from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";

export const account = char => char.repeat(64);
export const token = char => "ppt." + char.repeat(2) + "." + char.repeat(64);

export async function local({ enabled = true, billing = false, beforeBudget } = {}) {
  const script = process.env.SYNC_REHEARSAL === "1"
    ? await readFile(".wrangler/rehearsal/index.js", "utf8")
    : (await build({
      entryPoints: ["src/index.ts"], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"],
    })).outputFiles[0].text;
  const plans = new Map();
  const billingCalls = [];
  const replies = new Map();
  const revoked = new Set();
  const serviceCalls = [];
  const mf = new Miniflare(convertV4MiniflareOptions({
    host: "127.0.0.1",
    cf: false,
    workers: [{
      name: "sync",
      compatibilityDate: "2026-12-01",
      modules: true,
      script,
      d1Databases: ["DB"],
      r2Buckets: ["BLOBS"],
      bindings: { SYNC_ENABLED: String(enabled), BILLING_ENABLED: String(billing), PPT_BILLING_ENV: "sandbox" },
      outboundService: () => { throw new Error("no external services permitted"); },
      serviceBindings: {
        BILLING: async req => {
          const path = new URL(req.url).pathname;
          billingCalls.push({ method: req.method, url: req.url, headers: req.headers, body: await req.text() });
          const result = replies.get(path) ?? 200;
          return typeof result === "number" ? new Response(null, { status: result }) : Response.json(result);
        },
        IDENTITY: async req => {
          serviceCalls.push(["identity", req]);
          if (req.url !== "https://land.decko.party/auth/ppt/me" || req.method !== "GET") {
            return new Response(null, { status: 404 });
          }
          const id = [..."abcdef0123456789"].find(c => "Bearer " + token(c) === req.headers.get("authorization"));
          if (!id || revoked.has(id)) return new Response(null, { status: 401 });
          return Response.json({ account: account(id) });
        },
        ENTITLEMENTS: async req => {
          serviceCalls.push(["entitlements", req]);
          if (!/^https:\/\/entitlements\.internal\/v1\/decko_ppt\/[a-f0-9]{64}$/.test(req.url) || req.method !== "GET") {
            return new Response(null, { status: 404 });
          }
          const accountId = req.url.split("/").pop();
          const plan = plans.get(accountId);
          if (typeof plan === "number") return new Response(null, { status: plan });
          return Response.json({
            accountId, product: "decko_ppt", status: "active", tier: "10gb", quotaBytes: 10_000_000_000, expiresAt: "2099-01-01T00:00:00.000Z", ...plan,
          });
        },
      },
    }, {
      name: "issuer", modules: true, compatibilityDate: "2026-12-01",
      script: `export default { async fetch(req, env) {
        const url = new URL(req.url);
        const account = url.pathname.slice(1);
        return Response.json(url.search === "?check"
          ? await env.ERASURE.canEraseAccount(account)
          : await env.ERASURE.eraseAccount(account));
      }}`,
      serviceBindings: { ERASURE: { name: "sync", entrypoint: "SyncErasure" } },
    }],
  }));
  try {
    const db = await mf.getD1Database("DB", "sync");
    const bucket = await mf.getR2Bucket("BLOBS", "sync");
    for (const name of (await readdir("migrations")).filter(f => f.endsWith(".sql")).sort()) {
      if (name === "0002_r2_budget.sql") await beforeBudget?.(db, bucket);
      const sql = await readFile("migrations/" + name, "utf8");
      const statements = sql.replace(/^--.*$/gm, "").trim().split(/;\s*(?=CREATE |INSERT INTO r2_budget |$)/).filter(Boolean);
      await db.batch(statements.map(stmt => db.prepare(stmt + ";")));
    }
    const issuer = await mf.getWorker("issuer");
    const erase = async id => (await issuer.fetch("https://issuer.test/" + id)).json();
    const canErase = async id => (await issuer.fetch("https://issuer.test/" + id + "?check")).json();
    const sweep = async () => (await mf.getWorker("sync")).scheduled();
    return { mf, db, bucket, plans, revoked, serviceCalls, billingCalls, replies, canErase, erase, sweep };
  } catch (error) {
    await mf.dispose();
    throw error;
  }
}
