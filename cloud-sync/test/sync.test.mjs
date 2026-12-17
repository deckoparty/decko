import { createHash } from "node:crypto";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { account, local, token } from "./local.mjs";

let server;
before(async () => { server = await local(); });
after(async () => { await server?.mf.dispose(); });

function request(id, path, method = "GET", body, override = {}, target = server) {
  const headers = { authorization: "Bearer " + token(id), "x-decko-account": account(id), ...override };
  for (const [key, value] of Object.entries(headers)) if (value === null) delete headers[key];
  return target.mf.dispatchFetch("https://sync.decko.party/v1/" + path, {
    method, headers, body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
const sha = text => createHash("sha256").update(text).digest("hex");
const file = (text, path = "deck.json") => ({ path, sha256: sha(text), size: Buffer.byteLength(text) });
const put = (id, text) => request(id, "blobs/" + sha(text), "PUT", text);
const save = (id, data, deck = "demo") => request(id, "decks/" + deck + "/revisions", "POST", data);
const snapshot = (requestId, baseRevision, ...files) => ({ requestId, baseRevision, title: "덱코 · 2026", files: [...files, file("{}", "theme.css")] });
async function expect(response, status = 200, code) {
  const r = await response;
  const text = await r.text();
  assert.equal(r.status, status, text.slice(0, 300));
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  if (!text) return;
  if (!r.headers.get("content-type").includes("application/json")) return text;
  const data = JSON.parse(text);
  if (code) assert.deepEqual(data, { error: code });
  return data;
}

test("disabled by default; no identity request and no write", async t => {
  const off = await local({ enabled: false });
  t.after(() => off.mf.dispose());
  await expect(request("a", "session", "GET", undefined, {}, off), 503, "unavailable");
  assert.equal(off.serviceCalls.length, 0);
});

test("native bearer only, verified account pin, no credentials sent to billing", async () => {
  for (const headers of [
    { authorization: null }, { authorization: "Bearer " + token("a").slice(4) },
    { origin: "https://land.decko.party" }, { cookie: "session=game" }, { "sec-fetch-site": "none" },
  ]) await expect(request("a", "session", "GET", undefined, headers), 401);
  await expect(request("a", "decks", "GET", undefined, { "x-decko-account": null }), 403, "account_mismatch");
  await expect(request("a", "session", "GET", undefined, { "x-decko-account": account("b") }), 403);
  await expect(request("a", "session?token=bad"), 400);
  server.revoked.add("a");
  await expect(request("a", "session"), 401);
  server.revoked.clear();
  const state = await expect(request("a", "session", "GET", undefined, { "x-decko-account": null, "x-pro": "true" }));
  assert.deepEqual(state, { accountId: account("a"), canWrite: true, usedBytes: 0, quotaBytes: 10_000_000_000,
    billing: { tier: "10gb", checkoutEnabled: false, manageEnabled: false, paidUntil: "2099-01-01T00:00:00.000Z" } });
  for (const [name, req] of server.serviceCalls) {
    assert(!req.headers.has("x-pro"));
    assert(!req.headers.has("x-decko-account"));
    if (name === "entitlements") assert(!req.headers.has("authorization"));
  }
});

test("R2 dedupe, batched missing lookup, revision history and idempotency after head advances", async () => {
  const id = "b";
  const deck = file("{}");
  const page = file("첫 쪽", "slides/s1.html");
  await expect(request(id, "blobs/" + deck.sha256, "HEAD"), 404);
  await expect(put(id, "{}"), 201);
  await expect(put(id, "{}"), 200);
  await expect(request(id, "blobs/" + deck.sha256, "HEAD"));
  assert.deepEqual(await expect(request(id, "blobs/missing", "POST", { hashes: [deck.sha256, page.sha256, page.sha256] })),
    { missing: [page.sha256] });
  const initial = snapshot("initial", 0, deck, page);
  await expect(save(id, initial), 409, "missing_blobs");
  await expect(put(id, "첫 쪽"), 201);
  await expect(save(id, snapshot("bad_size", 0, { ...deck, size: 3 })), 409, "missing_blobs");
  const first = await expect(save(id, initial), 201);
  assert.deepEqual(first.files, initial.files);
  assert.equal(first.revision, 1);
  assert.equal(first.updatedAt, new Date(first.updatedAt).toISOString());
  const second = await expect(save(id, snapshot("second", 1, deck)), 201);
  assert.equal(second.revision, 2);
  assert.deepEqual(await expect(save(id, initial)), first);
  await expect(save(id, { ...initial, title: "collision" }), 409, "request_id_reused");
  await expect(save(id, initial, "other"), 409, "request_id_reused");
  await expect(save(id, snapshot("conflict", 0, deck)), 409, "conflict");
  assert.deepEqual(await expect(request(id, "decks/demo")), second);
  assert.deepEqual(await expect(request(id, "decks/demo/revisions/1")), first);
  assert.deepEqual((await expect(request(id, "decks/demo/revisions"))).revisions.map(r => r.revision), [2, 1]);
  assert.deepEqual((await expect(request(id, "decks/demo/revisions?before=2"))).revisions.map(r => r.revision), [1]);
  assert.equal((await expect(request(id, "decks"))).decks[0].revision, 2);
  assert.equal((await expect(request(id, "session"))).usedBytes, deck.size + page.size);
  assert.equal((await server.bucket.list({ prefix: "v1/" + account(id) })).objects.length, 2);
});

test("account isolation, no cross-account dedupe oracle or foreign blob references", async () => {
  const id = "c";
  const ref = file("{}");
  await expect(put("0", "{}"), 201);
  await expect(save("0", snapshot("initial", 0, ref)), 201);
  assert.deepEqual(await expect(request(id, "decks")), { decks: [] });
  await expect(request(id, "decks/demo"), 404);
  await expect(request(id, "decks/demo/revisions/1"), 404);
  await expect(request(id, "blobs/" + ref.sha256), 404);
  assert.deepEqual(await expect(request(id, "blobs/missing", "POST", { hashes: [ref.sha256] })), { missing: [ref.sha256] });
  await expect(save(id, snapshot("initial", 0, ref)), 409, "missing_blobs");
  await expect(put(id, "{}"), 201);
  await expect(save(id, snapshot("initial", 0, ref)), 201);
  assert.equal((await expect(request(id, "session"))).usedBytes, 2);
});

test("expiration/revocation stops writes, not export or history; game/lifetime entitlements fail closed", async () => {
  const id = "d";
  await expect(put(id, "{}"), 201);
  await expect(save(id, snapshot("id", 0, file("{}"))), 201);
  for (const plan of [
    { expiresAt: "2024-01-01T00:00:00.000Z" }, { expiresAt: null }, { product: "deckoland" },
    { accountId: account("b") }, { status: "inactive" }, { expiresAt: "invalid" }, 404,
  ]) {
    server.plans.set(account(id), plan);
    const state = await expect(request(id, "session"));
    assert.equal(state.canWrite, false);
    assert.equal(state.billing.paidUntil, undefined);
    await expect(put(id, "paid"), 403, "subscription_required");
    await expect(save(id, snapshot("bad", 1, file("{}"))), 403, "subscription_required");
  }
  server.plans.set(account(id), 503);
  await expect(put(id, "paid"), 503, "subscription_unavailable");
  assert.equal((await expect(request(id, "decks/demo/revisions/1"))).revision, 1);
  assert.equal(await expect(request(id, "blobs/" + sha("{}"))), "{}");
  server.revoked.add(id);
  await expect(request(id, "blobs/" + sha("{}")), 401);
});

test("parallel reservations cannot exceed quota and identical puts charge once", async () => {
  const id = "e";
  // Seed usage, not real multi-GB objects, to exercise the exact decimal quota boundary.
  await server.db.prepare("INSERT INTO accounts (account_id, used_bytes) VALUES (?,?)")
    .bind(account(id), 10_000_000_000 - 1000).run();
  const first = "a".repeat(300);
  const copies = await Promise.all([put(id, first), put(id, first)]);
  assert.deepEqual(copies.map(r => r.status).sort(), [200, 201]);
  const responses = await Promise.all([put(id, "b".repeat(700)), put(id, "c".repeat(700))]);
  assert.deepEqual(responses.map(r => r.status).sort(), [201, 413]);
  await expect(put(id, first), 200);
  assert.equal((await expect(request(id, "session"))).usedBytes, 10_000_000_000);
  assert.equal((await server.bucket.list({ prefix: "v1/" + account(id) })).objects.length, 2);
});

test("concurrent distinct saves have one winner; concurrent retry does not fork history", async () => {
  const id = "f";
  await expect(put(id, "{}"), 201);
  const race = await Promise.all(["a", "b"].map(key => save(id, snapshot(key, 0, file("{}")))));
  assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
  const duplicate = snapshot("next", 1, file("{}"));
  const results = await Promise.all([save(id, duplicate), save(id, duplicate)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 201]);
  assert.deepEqual(await results[0].json(), await results[1].json());
  assert.equal((await expect(request(id, "decks/demo"))).revision, 2);
});

test("hash, schema, size and portable path validation", async () => {
  const id = "1";
  await expect(request(id, "blobs/" + sha("other"), "PUT", "wrong"), 400, "hash_mismatch");
  await expect(request(id, "blobs/missing", "POST", "["), 400);
  await expect(request(id, "blobs/missing", "POST", { hashes: ["a"] }), 400);
  await expect(request(id, "blobs/missing", "POST", "x".repeat(1024 * 1024 + 1)), 413);
  const deck = file("{}");
  for (const path of ["ASSETS/up.png", "slides/한글.html", "assets/conin$.png", "assets/con .png", "../deck.json", ".git/config", "assets/a/../b.jpg", "/local", "assets/CON.png",
    "slides/.hidden.html", "assets/a:b.png", "assets/a\\b.jpg", "assets/a/.. /s.gif", "assets/hello.exe",
    "assets/a//b.jpg", "slides/more/a.html", "source/original.pptx", "live/notes.html"]) {
    await expect(save(id, snapshot("bad", 0, deck, file("test", path))), 400, "invalid_file");
  }
  for (const value of [
    { ...snapshot("bad", 0, deck), accountId: account("a") }, snapshot("bad", -1, deck), { ...snapshot("bad", 0, deck), files: [deck] }, snapshot("bad", 0),
    snapshot("bad", 0, deck, deck), snapshot("bad", 0, deck, file("a", "assets/A.png"), file("b", "assets/a.png")),
    snapshot("bad", 0, deck, file("a", "assets/a.png"), file("b", "assets/a.png/nested.png")),
    snapshot("bad", 0, { ...deck, size: -1 }),
    { ...snapshot("bad", 0, deck), title: " " }, snapshot("bad", 0, ...Array(2049).fill(deck)),
  ]) await expect(save(id, value), 400);
  assert.equal((await expect(request(id, "session"))).usedBytes, 0);
});

test("scheduled GC reclaims stale staging but protects immutable history", async () => {
  const id = "2";
  await expect(put(id, "{}"), 201);
  await expect(save(id, snapshot("saved", 0, file("{}"))), 201);
  await expect(put(id, "orphan"), 201);
  await server.db.prepare("UPDATE blobs SET created_at = 0 WHERE account_id = ?").bind(account(id)).run();
  await server.sweep();
  await expect(request(id, "blobs/" + sha("orphan")), 404);
  assert.equal(await expect(request(id, "blobs/" + sha("{}"))), "{}");
  assert.equal((await expect(request(id, "session"))).usedBytes, 2);
});

test("private erasure tombstones before purge, waits for leases, idempotent; HTTP cannot delete", async () => {
  const id = "3";
  await expect(put(id, "{}"), 201);
  await expect(save(id, snapshot("saved", 0, file("{}"))), 201);
  await expect(request(id, "decks/demo", "DELETE"), 404);
  await server.db.prepare("INSERT INTO blobs VALUES (?, ?, 10, 'pending-key', 'pending', ?)")
    .bind(account(id), sha("pending"), Date.now()).run();
  assert.equal(await server.erase(account(id)), false);
  await expect(request(id, "session"), 401);
  await expect(put(id, "again"), 401);
  assert.equal((await server.bucket.list({ prefix: "v1/" + account(id) })).objects.length, 0);
  await server.db.prepare("UPDATE blobs SET created_at = 0 WHERE account_id = ?").bind(account(id)).run();
  assert.equal(await server.erase(account(id)), true);
  assert.equal(await server.erase(account(id)), true);
  for (const name of ["blobs", "heads", "revisions"]) {
    assert.equal(await server.db.prepare("SELECT COUNT(*) AS n FROM " + name + " WHERE account_id = ?")
      .bind(account(id)).first("n"), 0);
  }
  assert.equal(await server.erase("invalid"), false);
  await expect(request("2", "decks"), 200);
});

test("empty blob, nested assets, and a maximum-file-count manifest round-trip", async () => {
  const id = "4";
  await expect(put(id, "{}"), 201);
  await expect(put(id, ""), 201);
  await expect(request(id, "blobs/" + sha("")));
  const assets = Array.from({ length: 2046 }, (_, i) => file("", "assets/새 폴더/" + i + ".png"));
  const data = snapshot("large", 0, file("{}"), ...assets);
  assert.equal((await expect(save(id, data), 201)).files.length, 2048);
  assert.deepEqual((await expect(request(id, "decks/demo"))).files, data.files);
  assert.equal((await expect(request(id, "session"))).usedBytes, 2);
});

test("deleted-before-first-upload remains fenced and metadata exhaustion cannot advance a head", async () => {
  assert.equal(await server.erase(account("5")), true);
  await expect(put("5", "{}"), 401);
  await expect(put("6", "{}"), 201);
  const data = snapshot("first", 0, file("{}"));
  await expect(save("6", data), 201);
  await server.db.prepare("UPDATE accounts SET manifest_bytes = 33554432 WHERE account_id = ?").bind(account("6")).run();
  await expect(save("6", snapshot("second", 1, file("{}"))), 413, "history_quota_exceeded");
  await expect(save("6", data), 200);
  assert.equal((await expect(request("6", "decks/demo"))).revision, 1);
});

test("missing or damaged R2 content is not served as a successful download", async () => {
  const id = "7";
  await expect(put(id, "{}"), 201);
  const { objects } = await server.bucket.list({ prefix: "v1/" + account(id) });
  await server.bucket.delete(objects[0].key);
  await expect(request(id, "blobs/" + sha("{}")), 503, "blob_unavailable");
});

test("only verified PPT tier/quota pairs grant storage; start, upgrade, downgrade, stop and renew", async () => {
  const id = "8";
  const set = data => server.plans.set(account(id), data);
  const session = () => expect(request(id, "session", "GET", undefined, { "x-pro": "true", "x-quota-bytes": "100000000000" }));
  for (const wrong of [
    { tier: "10gb", quotaBytes: 100_000_000_000 }, { tier: "invalid" }, { tier: "50gb", quotaBytes: "50000000000" },
    { tier: null, quotaBytes: null }, { status: "inactive" }, { product: "deckoland" },
  ]) {
    set(wrong);
    const state = await session();
    assert.equal(state.canWrite, false);
    assert.equal(state.quotaBytes, 0);
    assert.equal(state.billing.tier, null);
    await expect(put(id, "{}"), 403, "subscription_required");
  }
  for (const [tier, quotaBytes] of [["10gb", 10_000_000_000], ["50gb", 50_000_000_000], ["100gb", 100_000_000_000]]) {
    set({ tier, quotaBytes });
    const state = await session();
    assert.equal(state.quotaBytes, quotaBytes);
    assert.equal(state.billing.tier, tier);
    assert.equal(state.canWrite, true);
    await expect(put(id, tier), 201);
  }
  await expect(put(id, "{}"), 201);
  await expect(save(id, snapshot("trial", 0, file("{}"))), 201);
  await server.db.prepare("UPDATE accounts SET used_bytes = ? WHERE account_id = ?")
    .bind(50_000_000_001, account(id)).run();
  set({ tier: "50gb", quotaBytes: 50_000_000_000 });
  const over = await session();
  assert.equal(over.canWrite, false);
  assert.equal(over.usedBytes, 50_000_000_001);
  assert.equal(over.quotaBytes, 50_000_000_000);
  await expect(put(id, "overflow"), 413, "quota_exceeded");
  await expect(save(id, snapshot("again", 1, file("{}"))), 413, "quota_exceeded");
  assert.equal((await expect(request(id, "decks/demo/revisions/1"))).revision, 1);
  assert.equal(await expect(request(id, "blobs/" + sha("{}"))), "{}");
  set({ status: "inactive", tier: null, quotaBytes: 0 });
  assert.equal((await session()).quotaBytes, 0);
  await expect(put(id, "overflow"), 403);
  assert.equal(await expect(request(id, "blobs/" + sha("{}"))), "{}");
  set({ tier: "100gb", quotaBytes: 100_000_000_000 });
  assert.equal((await session()).canWrite, true);
  await expect(put(id, "overflow"), 201);
  await expect(save(id, snapshot("again", 1, file("{}"))), 201);
});

test("file, deck and manifest hard limits are independent of a 100GB subscription", async () => {
  const id = "9";
  server.plans.set(account(id), { tier: "100gb", quotaBytes: 100_000_000_000 });
  await expect(request(id, "blobs/" + sha("unused"), "PUT", "x".repeat(16 * 1024 * 1024 + 1)), 413, "file_too_large");
  await expect(save(id, snapshot("oversize", 0, { ...file("{}"), size: 1_048_577 })), 413, "file_too_large");
  await expect(save(id, "x".repeat(1024 * 1024 + 1)), 413, "manifest_too_large");
  const large = Array.from({ length: 60 }, (_, i) => ({ ...file("", "assets/" + i + ".mov"), size: 16_777_216 }));
  await expect(save(id, snapshot("large", 0, file("{}"), ...large)), 413, "deck_too_large");
  assert.equal((await expect(request(id, "session"))).usedBytes, 0);
});

test("checkout/manage are gated; backend receives only issuer account and approved tier, not client URLs", async t => {
  const id = "b";
  const fixture = await local({ billing: true });
  t.after(() => fixture.mf.dispose());
  const post = (action, body, headers) => request(id, "billing/" + action, "POST", body, headers, fixture);
  const checkout = "https://decko.party/checkout/?_ptxn=txn_" + "a".repeat(26);
  const manage = "https://sandbox-customer-portal.paddle.com/cpl_" + "b".repeat(26);
  fixture.replies.set("/v1/checkout", { url: checkout });
  fixture.replies.set("/v1/manage", { url: manage });
  fixture.plans.set(account(id), { status: "inactive", checkoutEnabled: true, tier: null, quotaBytes: 0 });
  const session = () => expect(request(id, "session", "GET", undefined, {}, fixture));
  assert.equal((await session()).billing.checkoutEnabled, true);
  await expect(request(id, "billing/checkout", "POST", { tier: "10gb" }), 503, "billing_unavailable");
  await expect(post("checkout", { tier: "10gb" }, { "x-decko-account": account("a") }), 403);
  await expect(post("checkout", { tier: "10gb", accountId: account("a") }), 400);
  await expect(post("checkout", { tier: "1000gb" }), 400);
  await expect(post("checkout", { tier: "10gb", price: 1 }), 400);
  await expect(post("manage", {}), 409);
  await expect(post("erase", {}), 404);
  assert.equal(fixture.billingCalls.length, 0);
  assert.deepEqual(await expect(post("checkout", { tier: "50gb" })), { url: checkout });
  const call = fixture.billingCalls[0];
  assert.equal(call.url, "https://billing.internal/v1/checkout");
  assert.equal(call.method, "POST");
  assert.deepEqual(JSON.parse(call.body), { tier: "50gb", accountId: account(id) });
  assert.equal(call.headers.get("authorization"), null);
  fixture.replies.set("/v1/checkout", { url: checkout + "&redirect=bad" });
  await expect(post("checkout", { tier: "10gb" }), 503);
  fixture.plans.set(account(id), { manageEnabled: true, checkoutEnabled: true });
  await expect(post("checkout", { tier: "50gb" }), 409);
  assert.equal((await session()).billing.manageEnabled, true);
  assert.deepEqual(await expect(post("manage", {})), { url: manage });
  fixture.replies.set("/v1/manage", { url: manage.replace("sandbox-", "") });
  await expect(post("manage", {}), 503);
  fixture.replies.set("/v1/manage", { url: manage + "?token=private" });
  await expect(post("manage", {}), 503);
});

test("refund webhooks survive paused sync, relay original bytes and signature, never private user headers", async t => {
  const off = await local({ enabled: false, billing: false });
  t.after(() => off.mf.dispose());
  const raw = ' { "a": "한글" , "b": 3 }\r\n';
  const signature = "ts=1234;h1=synthetic";
  const send = (content, headers = {}) => request("a", "billing/webhook", "POST", content, headers, off);
  await expect(send(raw), 401);
  await expect(send("a".repeat(256 * 1024 + 1), { "Paddle-Signature": signature }), 413);
  assert.equal(off.billingCalls.length, 0);
  await expect(send(raw, { "Paddle-Signature": signature }));
  const call = off.billingCalls[0];
  assert.equal(call.url, "https://billing.internal/v1/webhook");
  assert.equal(call.body, raw);
  assert.equal(call.headers.get("Paddle-Signature"), signature);
  assert.equal(call.headers.get("authorization"), null);
  assert.equal(call.headers.get("x-decko-account"), null);
  assert.equal(off.serviceCalls.length, 0);
  for (const code of [400, 401, 413, 503, 302]) {
    off.replies.set("/v1/webhook", code);
    await expect(send(raw, { "Paddle-Signature": signature }), code === 302 ? 503 : code);
  }
});

test("erasure requires private billing clearance before any slide is removed", async t => {
  const fixture = await local();
  t.after(() => fixture.mf.dispose());
  const access = () => request("c", "blobs/" + sha("{}"), "GET", undefined, {}, fixture);
  await expect(request("c", "blobs/" + sha("{}"), "PUT", "{}", {}, fixture), 201);
  for (const code of [409, 503]) {
    fixture.replies.set("/v1/erase", code);
    assert.equal(await fixture.erase(account("c")), false);
    assert.equal(await expect(access()), "{}");
  }
  fixture.replies.set("/v1/erase", 200);
  assert.equal(await fixture.erase(account("c")), true);
  await expect(access(), 401);
});

test("issuer-only billing preflight preserves data, blocks on error and rechecks concurrent checkout", async t => {
  const fixture = await local();
  t.after(() => fixture.mf.dispose());
  const id = account("d");
  const check = () => fixture.canErase(id);
  const pin = () => expect(request("d", "session", "GET", undefined, {}, fixture));
  await expect(request("d", "blobs/" + sha("{}"), "PUT", "{}", {}, fixture), 201);
  await expect(request("d", "billing/can-erase", "POST", {}, {}, fixture), 404);
  assert.equal(await fixture.canErase("malformed"), "retry");
  assert.equal(fixture.billingCalls.length, 0);
  for (const [status, result] of [[409, "subscription"], [503, "retry"], [404, "retry"], [302, "retry"], [200, "allowed"]]) {
    fixture.replies.set("/v1/can-erase", status);
    assert.equal(await check(), result);
    assert.equal((await pin()).usedBytes, 2);
    const last = fixture.billingCalls.at(-1);
    assert.equal(last.url, "https://billing.internal/v1/can-erase");
    assert.equal(last.method, "POST");
    assert.deepEqual(JSON.parse(last.body), { accountId: id });
  }
  assert.equal(fixture.billingCalls.length, 5);
  // Checkout began after a successful preflight. The unlink veto must still win.
  fixture.replies.set("/v1/erase", 409);
  fixture.replies.set("/v1/can-erase", 409);
  assert.equal(await fixture.erase(id), false);
  assert.equal(await check(), "subscription");
  assert.equal((await pin()).usedBytes, 2);
  fixture.replies.set("/v1/can-erase", 200);
  fixture.replies.set("/v1/erase", 200);
  assert.equal(await check(), "allowed");
  assert.equal(await fixture.erase(id), true);
  assert.equal(await check(), "allowed");
});

const budget = fixture => fixture.db.prepare("SELECT cap_bytes, reserved_bytes FROM r2_budget WHERE id = 1").first();
const cap = (fixture, bytes) => fixture.db.prepare("UPDATE r2_budget SET cap_bytes = ? WHERE id = 1").bind(bytes).run();
const upload = (fixture, id, text) => request(id, "blobs/" + sha(text), "PUT", text, {}, fixture);

test("aggregate byte admission serializes cross-account races, allows only dedupe retries at capacity", async t => {
  const fixture = await local();
  t.after(() => fixture.mf.dispose());
  assert.deepEqual(await budget(fixture), { cap_bytes: null, reserved_bytes: 0 });
  await cap(fixture, 7);
  // Identical plaintext in two accounts must still charge two independent R2 objects.
  const race = await Promise.all(["a", "b"].map(id => upload(fixture, id, "1234567")));
  assert.deepEqual(race.map(r => r.status).sort(), [201, 503]);
  const winner = race[0].status === 201 ? "a" : "b";
  const other = winner === "a" ? "b" : "a";
  await expect(race.find(r => r.status === 503), 503, "unavailable");
  await expect(upload(fixture, winner, "1234567"), 200);
  await expect(request(other, "blobs/" + sha("X"), "PUT", "X", { "x-r2-cap": "999999" }, fixture), 503, "unavailable");
  const loser = await expect(request(other, "session", "GET", undefined, {}, fixture));
  assert.deepEqual(loser, { accountId: account(other), canWrite: true, usedBytes: 0, quotaBytes: 10_000_000_000,
    billing: { tier: "10gb", checkoutEnabled: false, manageEnabled: false, paidUntil: "2099-01-01T00:00:00.000Z" } });
  assert.equal((await fixture.bucket.list()).objects.length, 1);
  assert.equal((await budget(fixture)).reserved_bytes, 7);
  await cap(fixture, 0);
  await expect(upload(fixture, other, ""), 503, "unavailable");
  await expect(upload(fixture, winner, "1234567"), 200);
  assert.equal(await expect(request(winner, "blobs/" + sha("1234567"), "GET", undefined, {}, fixture)), "1234567");
  assert.equal(await fixture.erase(account(winner)), true);
  assert.deepEqual(await budget(fixture), { cap_bytes: 0, reserved_bytes: 0 });
  assert.equal((await fixture.bucket.list()).objects.length, 0);
  await cap(fixture, 7);
  await expect(upload(fixture, other, "1234567"), 201);
  assert.equal((await budget(fixture)).reserved_bytes, 7);
});

test("budget backfill includes prior reservations, abandoned staging and unconfirmed deletes", async t => {
  const fixture = await local({ beforeBudget: async (db, bucket) => {
    for (const [id, state, size] of [["a", "pending", 5], ["b", "staged", 7], ["c", "saved", 11], ["d", "deleting", 13]]) {
      const text = id.repeat(size);
      await db.prepare("INSERT INTO accounts (account_id) VALUES (?)").bind(account(id)).run();
      await db.prepare("INSERT INTO blobs VALUES (?, ?, ?, ?, ?, ?)").bind(account(id), sha(text), size, id, state, Date.now()).run();
      if (state !== "pending") await bucket.put(id, text);
    }
  } });
  t.after(() => fixture.mf.dispose());
  assert.deepEqual(await budget(fixture), { cap_bytes: null, reserved_bytes: 36 });
  await cap(fixture, 36);
  await expect(upload(fixture, "e", "x"), 503, "unavailable");
  await assert.rejects(fixture.db.prepare("UPDATE blobs SET size = 0").run());
  await assert.rejects(fixture.db.prepare("DELETE FROM blobs WHERE state = 'saved'").run());
  await assert.rejects(fixture.db.prepare("DELETE FROM r2_budget").run());
  await assert.rejects(cap(fixture, -1));
  assert.equal((await budget(fixture)).reserved_bytes, 36);
  await fixture.sweep();
  assert.equal((await budget(fixture)).reserved_bytes, 23);
  assert.equal(await fixture.bucket.head("d"), null);
  await fixture.db.prepare("UPDATE blobs SET created_at = 0").run();
  await fixture.sweep();
  assert.equal((await budget(fixture)).reserved_bytes, 11);
  assert.equal((await fixture.bucket.list()).objects.length, 1);
  await expect(upload(fixture, "e", "e".repeat(26)), 503, "unavailable");
  await expect(upload(fixture, "e", "e".repeat(25)), 201);
});

test("new heads and downgrades cannot hide retained history from storage accounting", async t => {
  const fixture = await local();
  t.after(() => fixture.mf.dispose());
  const req = (path, method = "GET", body) => request("a", path, method, body, {}, fixture);
  await cap(fixture, 5);
  await expect(upload(fixture, "a", "{}"), 201);
  await expect(upload(fixture, "a", "old"), 201);
  await expect(req("decks/demo/revisions", "POST", snapshot("one", 0, file("{}"), file("old", "slides/old.html"))), 201);
  await expect(req("decks/demo/revisions", "POST", snapshot("two", 1, file("{}"))), 201);
  fixture.plans.set(account("a"), { status: "inactive" });
  await fixture.db.prepare("UPDATE blobs SET created_at = 0").run();
  await fixture.sweep();
  await cap(fixture, 1);
  assert.deepEqual(await budget(fixture), { cap_bytes: 1, reserved_bytes: 5 });
  await expect(upload(fixture, "b", "new"), 503, "unavailable");
  assert.equal((await expect(req("decks/demo/revisions/1"))).files[1].sha256, sha("old"));
  assert.equal(await expect(req("blobs/" + sha("old"))), "old");
  assert.equal(await fixture.erase(account("a")), true);
  await expect(upload(fixture, "b", "x"), 201);
});

test("only eligible tier names can be relayed; stale capacity loses to ledger reservation", async t => {
  const fixture = await local({ billing: true });
  t.after(() => fixture.mf.dispose());
  const plan = { status: "inactive", tier: null, quotaBytes: 0, checkoutEnabled: true };
  const read = async () => (await expect(request("e", "session", "GET", undefined, {}, fixture))).billing;
  const checkout = tier => request("e", "billing/checkout", "POST", { tier }, {}, fixture);
  for (const bad of [[], null, "50gb", ["100gb", "bad"], [123]]) {
    fixture.plans.set(account("e"), { ...plan, availableTiers: bad });
    assert.deepEqual(await read(), { tier: null, checkoutEnabled: false, manageEnabled: false, availableTiers: [] });
    await expect(checkout("100gb"), 409, "billing_not_available");
  }
  fixture.plans.set(account("e"), { ...plan, checkoutEnabled: false, availableTiers: ["10gb"] });
  assert.equal((await read()).checkoutEnabled, false);
  await expect(checkout("10gb"), 409);
  fixture.plans.set(account("e"), { ...plan, availableTiers: ["50gb", "10gb", "10gb"], reservedBytes: 888, capBytes: 999 });
  assert.deepEqual(await read(), { tier: null, checkoutEnabled: true, manageEnabled: false, availableTiers: ["10gb", "50gb"] });
  await expect(checkout("100gb"), 409);
  assert.equal(fixture.billingCalls.length, 0);
  fixture.replies.set("/v1/checkout", 409);
  await expect(checkout("50gb"), 409, "billing_not_available");
  assert.equal(fixture.billingCalls.length, 1);
});

test("uncertain purge keeps bytes reserved through confirmed cleanup, including account tombstones", async t => {
  const fixture = await local();
  t.after(() => fixture.mf.dispose());
  await cap(fixture, 4);
  await expect(upload(fixture, "a", "data"), 201);
  // Simulate a storage cleanup whose D1 acknowledgement was lost after
  // R2 deletion. The tombstone alone must never return budget to the pool.
  await fixture.db.prepare("CREATE TRIGGER lose_ack BEFORE DELETE ON blobs BEGIN SELECT RAISE(ABORT, 'test only'); END;").run();
  await assert.rejects(fixture.erase(account("a")));
  assert.equal((await fixture.bucket.list()).objects.length, 0);
  assert.equal((await budget(fixture)).reserved_bytes, 4);
  await expect(upload(fixture, "b", "test"), 503, "unavailable");
  await fixture.db.prepare("DROP TRIGGER lose_ack").run();
  assert.equal(await fixture.erase(account("a")), true);
  assert.equal((await budget(fixture)).reserved_bytes, 0);
  await expect(upload(fixture, "b", "test"), 201);
  assert.equal(await fixture.erase(account("a")), true);
  assert.equal((await budget(fixture)).reserved_bytes, 4);
});

test("upgrade previews and confirmation use the same subject, higher tier and an explicit live server quote", async t => {
  const target = await local({ billing: true });
  t.after(() => target.mf.dispose());
  const paidUntil = new Date(Date.now() + 86400000).toISOString();
  const plan = { tier: "50gb", quotaBytes: 50e9, expiresAt: paidUntil, upgradeTiers: ["10gb", "50gb", "100gb", "100gb"], upgradePending: false };
  target.plans.set(account("f"), plan);
  const read = () => expect(request("f", "session", "GET", undefined, {}, target));
  const post = (action, data, headers) => request("f", "billing/" + action, "POST", data, headers, target);
  const preview = "upgrade-preview", upgrade = "upgrade", tier = "100gb", quoteId = "a".repeat(64);
  const quote = { quoteId, fromTier: "50gb", tier, nowKrw: 0, mode: "next-renewal", nextKrw: 9900,
    nextBilledAt: paidUntil, expiresAt: new Date(Date.now() + 180000).toISOString() };
  assert.deepEqual((await read()).billing.upgradeTiers, [tier]);
  await expect(post(preview, { tier: "10gb" }), 409);
  await expect(post(preview, { tier: "50gb" }), 409);
  await expect(post(preview, { tier }, { origin: "https://decko.party" }), 401);
  await expect(post(upgrade, { tier, quoteId }, { "x-decko-account": account("a") }), 403);
  await expect(post(upgrade, { tier }), 400);
  await expect(post(upgrade, { tier, quoteId: "invalid" }), 400);
  await expect(post(upgrade, { tier, quoteId, price: 1 }), 400);
  assert.equal(target.billingCalls.length, 0);
  for (const bad of [{ nowKrw: -1 }, { nowKrw: 20000 }, { nowKrw: 3.2 }, { nextKrw: 5900 }, { tier: "50gb" },
    { mode: "prorated" }, { nextBilledAt: new Date(Date.now() + 172800000).toISOString() }, { fromTier: "10gb" }, { expiresAt: new Date(0).toISOString() }, { quoteId: "invalid" }]) {
    target.replies.set("/v1/" + preview, { ...quote, ...bad });
    await expect(post(preview, { tier }), 503);
  }
  target.replies.set("/v1/" + preview, { ...quote, customerId: "private" });
  assert.deepEqual(await expect(post(preview, { tier })), quote);
  assert.deepEqual(JSON.parse(target.billingCalls.at(-1).body), { tier, accountId: account("f") });
  target.replies.set("/v1/" + upgrade, 409);
  await expect(post(upgrade, { tier, quoteId }), 409, "billing_changed");
  target.replies.set("/v1/" + upgrade, { pending: true, tier, customerId: "private" });
  assert.deepEqual(await expect(post(upgrade, { tier, quoteId })), { pending: true });
  assert.deepEqual(JSON.parse(target.billingCalls.at(-1).body), { accountId: account("f"), tier, quoteId });
  assert.equal(target.billingCalls.at(-1).headers.has("authorization"), false);
  target.plans.set(account("f"), { ...plan, upgradePending: true });
  assert.equal((await read()).quotaBytes, 50e9);
  assert.equal((await read()).billing.upgradeTiers, undefined);
  await expect(post(upgrade, { tier, quoteId }), 409);
  await expect(post(preview, { tier }), 409);
  for (const upgradeBlocked of ["billing_renewal_lock", "billing_past_due"]) {
    target.plans.set(account("f"), { ...plan, upgradeBlocked });
    const result = await read();
    assert.equal(result.billing.upgradeBlocked, upgradeBlocked);
    assert.equal(result.billing.upgradeTiers, undefined);
    await expect(post(preview, { tier }), 409, upgradeBlocked);
    await expect(post(upgrade, { tier, quoteId }), 409, upgradeBlocked);
  }
  target.plans.set(account("f"), { ...plan, upgradeScheduled: { tier, startsAt: paidUntil } });
  assert.deepEqual((await read()).billing.upgradeScheduled, { tier, startsAt: paidUntil });
  assert.equal((await read()).quotaBytes, 50e9);
  assert.equal((await read()).billing.upgradeTiers, undefined);
  await expect(post(upgrade, { tier, quoteId }), 409);
  target.plans.set(account("f"), { tier: "50gb", quotaBytes: 50e9 });
  await expect(post(preview, { tier }), 409);
});
