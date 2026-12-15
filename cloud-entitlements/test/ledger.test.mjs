import { test } from "node:test";
import assert from "node:assert/strict";
import { base, enroll, id, iso, local, paid, settings, signed, stop } from "./local.mjs";

test("the issuer binds an account once; paid renewals have a finite, canonical UTC expiry", async t => {
	const { read, state, apply } = await local(t);
	const account = id(), other = id(), sub = id();
	const inactive = { accountId: account, product: "decko_ppt", status: "inactive", tier: null, quotaBytes: 0, checkoutEnabled: false, availableTiers: [], manageEnabled: false, expiresAt: null };
	assert.deepEqual(await state(account), inactive);
	const payment = paid(sub);
	assert.equal((await apply(payment)).status, 409);
	assert.equal((await apply(enroll(sub, account))).status, 204);
	assert.deepEqual(await state(account), inactive);
	assert.equal((await apply(enroll(sub, other))).status, 409);
	assert.equal((await apply(payment)).status, 204);
	assert.deepEqual(await state(account), { ...inactive, status: "active", tier: "10gb", quotaBytes: 10000000000, expiresAt: payment.expiresAt });
	assert.equal((await state(other)).status, "inactive");
	const next = { ...paid(sub, 2), expiresAt: iso(27 * 86400000) };
	assert.equal((await apply(next)).status, 204);
	assert.equal((await state(account)).expiresAt, next.expiresAt);
	assert.equal((await read(account)).headers.get("cache-control"), "no-store");
	assert.equal((await read(account)).headers.get("access-control-allow-origin"), null);
});

test("the public worker is inert; bindings separate reads and writes, including signed requests", async t => {
	const { read, apply, mf, state, client, config } = await local(t);
	const sub = id(), account = id();
	const valid = signed(enroll(sub, account), config);
	assert.equal((await mf.dispatchFetch(base + account)).status, 404);
	assert.equal((await mf.dispatchFetch(base + "receipts", valid)).status, 404);
	assert.equal((await read("receipts", valid)).status, 404);
	assert.equal((await client.fetch(base + account)).status, 404);
	for (const suffix of ["bad", "A".repeat(64), account + "?user=other", account + "/"])
		assert.equal((await read(suffix)).status, 404);
	assert.equal((await read(account, { method: "POST" })).status, 404);
	assert.equal((await client.fetch("https://other.invalid/v1/decko_ppt/" + account,
		{ headers: { "x-fixture": "reader" } })).status, 404);
	assert.equal((await apply(paid(sub))).status, 409);
	assert.equal((await state(account)).status, "inactive");
});

test("timestamp, body, environment and key are authenticated before intake", async t => {
	const { apply, client, config } = await local(t);
	const sub = id(), event = enroll(sub, id());
	assert.equal((await apply(event, { headers: { "x-decko-signature": "" } })).status, 401);
	assert.equal((await apply(event, { timestamp: Math.floor(Date.now() / 1000) - 321 })).status, 401);
	assert.equal((await apply(event, { timestamp: Math.floor(Date.now() / 1000) + 321 })).status, 401);
	assert.equal((await apply(event, { body: JSON.stringify(event) + " " })).status, 401);
	assert.equal((await client.fetch(base + "receipts", signed(event, settings()))).status, 401);
	assert.equal((await client.fetch(base + "receipts", signed(event, { ...config, PPT_BILLING_ENV: "live" }))).status, 401);
	assert.equal((await apply(event, { headers: { "content-type": "text/plain" } })).status, 415);
	assert.equal((await apply("{")).status, 400);
	assert.equal((await apply("x".repeat(4097))).status, 413);
	assert.equal((await apply(paid(sub))).status, 409);
});

test("local toggles, other games, trial, lifetime, wrong amount and client subject cannot unlock", async t => {
	const { state, apply } = await local(t);
	const sub = id(), account = id();
	await apply(enroll(sub, account));
	for (const bad of [
		{ product: "deckoland" }, { product: "decko_ppt_pro" }, { kind: "active" }, { kind: "trial" },
		{ sku: "lifetimePro" }, { currency: "USD" }, { amount: "17500" }, { amount: 9900 }, { amount: 17500 }, { amount: 0 },
		{ revision: 0 }, { revision: 1.1 }, { revision: Number.MAX_SAFE_INTEGER + 1 },
		{ accountId: account }, { setPro: true }, { expiresAt: null }, { expiresAt: "never" },
		{ startsAt: iso(3600_000) }, { expiresAt: iso(367 * 86400000) }, { expiresAt: iso(-86400000) },
	]) assert.equal((await apply({ ...paid(sub), ...bad })).status, 422);
	assert.equal((await state(account)).status, "inactive");
});

test("only the highest ordered billing snapshot matters; event ids cannot transfer or double-apply", async t => {
	const { state, apply } = await local(t);
	const sub = id(), account = id();
	const grant = paid(sub);
	await apply(enroll(sub, account));
	const results = await Promise.all(Array.from({ length: 5 }, () => apply(grant)));
	assert.ok(results.every(r => r.status === 204));
	const original = await state(account);
	assert.equal((await apply({ ...grant, revision: 2, expiresAt: iso(150000) })).status, 409);
	assert.deepEqual(await state(account), original);
	const changes = ["refunded", "chargeback", "paused", "past_due", "revoked", "canceled", "expired"];
	for (const [index, kind] of changes.entries()) {
		const revision = 10 + index * 10;
		assert.equal((await apply(stop(sub, revision, kind))).status, 204);
		assert.equal((await apply(grant)).status, 204);
		assert.equal((await apply(paid(sub, revision - 1))).status, 204);
		assert.equal((await state(account)).status, "inactive");
		assert.equal((await apply(paid(sub, revision + 1))).status, 204);
		assert.equal((await state(account)).status, "active");
	}
});

test("expiry is checked on read; two subscriptions and new payments survive old reversals independently", async t => {
	const { state, apply } = await local(t);
	const account = id(), one = id(), two = id();
	await apply(enroll(one, account));
	await apply(enroll(two, account));
	const elapsed = { ...paid(one), expiresAt: iso(-1000) };
	assert.equal((await apply(elapsed)).status, 204);
	assert.equal((await state(account)).status, "inactive");
	await apply(paid(two));
	await apply(stop(one, 2));
	assert.equal((await state(account)).status, "active");
	await apply(stop(two, 2));
	assert.equal((await state(account)).status, "inactive");
});

test("conflicting equal revisions converge to inactive regardless of delivery order", async t => {
	const { state, apply } = await local(t);
	for (const reversed of [true, false]) {
		const account = id(), sub = id();
		await apply(enroll(sub, account));
		const snapshots = [paid(sub, 3), stop(sub, 3)];
		if (reversed) snapshots.reverse();
		assert.equal((await apply(snapshots[0])).status, 204);
		assert.equal((await apply(snapshots[1])).status, 409);
		assert.equal((await apply(snapshots[1])).status, 409);
		assert.equal((await apply({ ...paid(sub, 20), eventId: snapshots[1].eventId })).status, 409);
		assert.equal((await state(account)).status, "inactive");
		await apply(paid(sub, 4));
		assert.equal((await state(account)).status, "active");
	}
});

test("erasure destroys the association and prevents stale enrollments and renewals from reviving it", async t => {
	const { state, apply } = await local(t);
	const account = id(), sub = id(), first = enroll(sub, account);
	await apply(first);
	await apply(paid(sub));
	assert.equal((await state(account)).status, "active");
	const erase = { product: "decko_ppt", kind: "erase", accountId: account, eventId: id() };
	assert.equal((await apply(erase)).status, 204);
	assert.equal((await apply(erase)).status, 204);
	await apply(first);
	await apply(paid(sub, 100));
	assert.equal((await apply(enroll(sub, id()))).status, 409);
	assert.equal((await apply(enroll(id(), account))).status, 409);
	assert.equal((await state(account)).status, "inactive");
});

test("configuration is closed by default and absent writer keys cannot mutate grants", async t => {
	const closed = await local(t, {});
	assert.equal((await closed.read(id())).status, 503);
	assert.equal((await closed.apply(enroll(id(), id()))).status, 503);
	const partial = await local(t, { ...settings(), PPT_RECEIPT_SECRET: "" });
	assert.equal((await partial.apply(enroll(id(), id()))).status, 503);
	assert.equal((await partial.read(id())).status, 503);
});
