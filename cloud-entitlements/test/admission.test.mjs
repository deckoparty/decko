import { test } from "node:test";
import assert from "node:assert/strict";
import { agePending, id } from "./local.mjs";
import { eventually, fixture, sandbox } from "./provider.mjs";

const limit = value => ({ PPT_PROMISED_BYTES_LIMIT: String(value) });
const capped = (t, bytes = 100_000_000_000) => fixture(t, { ...sandbox(), ...limit(bytes) });

test("empty, malformed, unsafe and one-byte-short limits stop checkout before the provider", async t => {
	const config = sandbox();
	delete config.PPT_PROMISED_BYTES_LIMIT;
	const { checkout, remote, state, account, reload } = await fixture(t, config);
	assert.equal((await checkout()).status, 409);
	for (const raw of ["", "0", "9999999999", "1e12", "-1", " 10000000000", "9007199254740992"]) {
		await reload(limit(raw));
		assert.deepEqual((await state(account)).availableTiers, []);
		assert.equal((await checkout()).status, 409);
	}
	await reload(limit(99_999_999_999));
	assert.deepEqual((await state(account)).availableTiers, ["10gb", "50gb"]);
	assert.equal((await checkout("100gb")).status, 409);
	assert.equal(remote.calls.length, 0);
});

test("parallel 100 GB checkouts atomically reserve the final slot, including in-flight issuance", async t => {
	const { checkout, remote, state, post, account, config } = await capped(t);
	const begun = Promise.withResolvers(), finish = Promise.withResolvers();
	remote.onCreate = async () => { begun.resolve(); await finish.promise; };
	const first = checkout("100gb");
	await begun.promise;
	try {
		const competitors = await Promise.all(Array.from({ length: 8 }, () => checkout("100gb", id())));
		assert.ok(competitors.every(r => r.status === 409));
		assert.equal((await state(id())).checkoutEnabled, false);
		assert.equal((await post("can-erase", {accountId: account})).status, 409);
	} finally { finish.resolve(); }
	assert.equal((await first).status, 200);
	assert.equal((await checkout("100gb")).status, 200);
	assert.deepEqual((await state(account)).availableTiers, ["100gb"]);
	assert.equal(remote.requests.length, 1);
	const proof = { transactionId: remote.txn, priceId: config.PPT_PRICE_100GB,
		orderId: remote.requests[0].custom_data.orderId, subscriptionId: null };
	assert.equal((await post("verify", proof)).status, 200);
});

test("failed price lookup frees its hold; an ambiguous transaction POST survives worker restart and cron", async t => {
	const { checkout, state, account, reload, remote, post, mf } = await capped(t);
	remote.down = true;
	assert.equal((await checkout("100gb")).status, 503);
	assert.equal((await state(account)).checkoutEnabled, true);
	remote.down = false;
	remote.createFailure = true;
	assert.equal((await checkout("100gb")).status, 503);
	await reload(limit(100_000_000_001));
	await (await mf.getWorker("decko-ppt-entitlements")).scheduled();
	assert.equal((await checkout("10gb", id())).status, 409);
	assert.equal((await checkout("100gb")).status, 409);
	assert.equal((await post("erase", {accountId: account})).status, 409);
	assert.equal(remote.requests.length, 1);
});

test("pending checkout cannot bypass a reduced cap; only a verified unpaid cancellation releases its hold", async t => {
	const { checkout, state, reload, remote, post, webhook, config } = await capped(t);
	assert.equal((await checkout("100gb")).status, 200);
	await reload(limit(99_999_999_999));
	const proof = { transactionId: remote.txn, priceId: config.PPT_PRICE_100GB,
		orderId: remote.requests[0].custom_data.orderId, subscriptionId: null };
	assert.equal((await post("verify", proof)).status, 403);
	const next = id();
	remote.first.status = "canceled";
	remote.first.payments = [{status: "captured"}];
	await webhook(remote.signal("transaction.canceled"));
	await eventually(() => remote.calls.includes("GET /transactions/" + remote.txn));
	assert.equal((await state(next)).checkoutEnabled, false);
	remote.first.payments = [];
	await webhook(remote.signal("transaction.canceled"));
	await eventually(async () => (await state(next)).checkoutEnabled);
	assert.deepEqual((await state(next)).availableTiers, ["10gb", "50gb"]);
});

test("a payment confirmed while a stale cancellation read is outstanding keeps its reservation", async t => {
	const { checkout, state, remote, webhook, poll } = await capped(t);
	assert.equal((await checkout("100gb")).status, 200);
	const entered = Promise.withResolvers(), release = Promise.withResolvers();
	remote.first.status = "canceled";
	remote.first.payments = [];
	remote.onFirst = async () => { remote.onFirst = undefined; entered.resolve(); await release.promise; };
	const old = webhook(remote.signal("transaction.canceled"));
	await entered.promise;
	try {
		remote.pay();
		await webhook(remote.signal());
		await poll(s => s.quotaBytes === 100_000_000_000);
	} finally { release.resolve(); }
	await old;
	await poll(s => s.quotaBytes === 100_000_000_000);
	assert.equal((await state(id())).checkoutEnabled, false);
});

test("lowering or closing the limit never blocks paid renewal; only confirmed downgrades make room", async t => {
	const { checkout, state, remote, webhook, poll, config, account, reload, post } = await capped(t);
	await checkout("100gb");
	remote.pay();
	await webhook();
	await poll(s => s.tier === "100gb");
	const start = (await state(account)).expiresAt;
	await reload(limit(0));
	assert.equal((await state(account)).tier, "100gb");
	remote.renew(config.PPT_PRICE_100GB);
	await webhook();
	await poll(s => s.tier === "100gb" && s.expiresAt !== start);
	assert.equal((await post("manage", {accountId: account})).status, 200);
	assert.equal((await checkout("10gb", id())).status, 409);
	await reload(limit(100_000_000_000));
	remote.subscription.items[0].price = remote.price(config.PPT_PRICE_10GB);
	remote.subscription.status = "past_due";
	await webhook(remote.signal("subscription.past_due", {id: remote.sub}));
	await poll(s => s.quotaBytes === 0);
	assert.equal((await state(id())).checkoutEnabled, false);
	remote.subscription.status = "active";
	remote.renew(config.PPT_PRICE_50GB);
	await webhook();
	await poll(s => s.tier === "50gb");
	assert.deepEqual((await state(id())).availableTiers, ["10gb", "50gb"]);
	// 외부에서 이미 결제된 갱신은 반영하되 약속이 한도를 넘으면 새 구매를 닫는다.
	await reload(limit(60_000_000_000));
	assert.equal((await checkout("100gb", account)).status, 409);
	remote.renew(config.PPT_PRICE_100GB);
	await webhook();
	await poll(s => s.tier === "100gb");
	assert.equal((await state(id())).checkoutEnabled, false);
});

test("expired local checkout and successful cancellation PATCH do not release the last slot until unpaid terminal GET", async t => {
	const { checkout, state, remote, mf, post, config } = await fixture(t, { ...sandbox(), ...limit(100_000_000_000) }, { agingFixture: true });
	const competitor = id();
	const original = await checkout("100gb");
	assert.equal(original.status, 200);
	const pending = { transactionId: remote.txn, priceId: config.PPT_PRICE_100GB,
		orderId: remote.requests[0].custom_data.orderId, subscriptionId: null };
	assert.equal((await post("verify", pending)).status, 200);
	const tick = async () => {
		await agePending(mf, remote.txn);
		const result = await (await mf.getWorker("decko-ppt-entitlements")).scheduled();
		assert.equal(result.outcome, "ok");
	};

	// The same transaction is still payable at Paddle, even after local expiry.
	remote.first.status = "ready";
	remote.onCancel = async () => ({ id: remote.txn, status: "canceled" });
	await tick();
	assert.deepEqual(remote.calls.filter(c => c.startsWith("PATCH")), ["PATCH /transactions/" + remote.txn]);
	assert.equal((await post("verify", pending)).status, 403);
	assert.equal((await checkout("100gb")).status, 409);
	assert.equal((await checkout("10gb", competitor)).status, 409);
	assert.deepEqual((await state(competitor)).availableTiers, []);
	assert.equal(remote.requests.length, 1);

	// Even a fresh terminal-looking GET must confirm no payment existed.
	remote.first.status = "canceled";
	remote.first.payments = [{ status: "captured" }];
	await tick();
	assert.deepEqual((await state(competitor)).availableTiers, []);
	assert.equal((await checkout("100gb", competitor)).status, 409);

	remote.first.payments = [];
	await tick();
	assert.equal((await state(competitor)).checkoutEnabled, true);
	assert.deepEqual((await state(competitor)).availableTiers, ["10gb", "50gb", "100gb"]);
});
