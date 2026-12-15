import { test } from "node:test";
import assert from "node:assert/strict";
import { id, paid, iso } from "./local.mjs";
import { eventually, fixture, sandbox } from "./provider.mjs";

test("monthly checkout binds a single server transaction and opens only a matching gateway", async t => {
	const { config, state, checkout, account, post, remote, apply } = await fixture(t);
	assert.equal((await state(account)).checkoutEnabled, true);
	assert.equal((await apply(paid(id()))).status, 503);
	assert.equal((await checkout("annual")).status, 422);
	const results = await Promise.all([checkout(), checkout(), checkout()]);
	assert.ok(results.some(r => r.status === 200));
	assert.equal(remote.requests.length, 1);
	assert.equal((await checkout("50gb")).status, 409);
	const data = remote.requests[0];
	assert.equal(data.custom_data.product, "decko_ppt");
	assert.match(data.custom_data.orderId, /^[0-9a-f]{64}$/);
	assert.ok(!JSON.stringify(data).includes(account));
	assert.deepEqual(data.items, [{ price_id: config.PPT_PRICE_10GB, quantity: 1 }]);
	assert.deepEqual(await (await checkout()).json(), { url: "https://decko.party/checkout/?_ptxn=" + remote.txn });
	const proof = { transactionId: remote.txn, priceId: config.PPT_PRICE_10GB, orderId: data.custom_data.orderId, subscriptionId: null };
	assert.deepEqual(await (await post("verify", proof)).json(), { verified: true });
	for (const bad of [{ transactionId: remote.maintenance }, { priceId: config.PPT_PRICE_50GB }, { orderId: id() }, { subscriptionId: remote.sub }])
		assert.equal((await post("verify", { ...proof, ...bad })).status, 403);
	assert.equal((await state(account)).quotaBytes, 0);
	assert.equal((await post("erase", { accountId: account })).status, 409);
});

test("webhook signatures bind raw bytes, freshness and environment; client-shaped fake success never grants", async t => {
	const { state, account, webhook, remote, checkout } = await fixture(t);
	await checkout();
	const valid = remote.signal();
	assert.equal((await webhook({ ...valid, body: valid.body + " " })).status, 401);
	assert.equal((await webhook(remote.signal(undefined, undefined, -60))).status, 401);
	assert.equal((await webhook(remote.signal(undefined, undefined, 60))).status, 401);
	assert.equal((await webhook({ ...valid, body: "a".repeat(262145) })).status, 413);
	assert.equal((await webhook(remote.signal("transaction.completed", { id: remote.maintenance, account, paid: true }))).status, 200);
	assert.equal((await webhook(valid)).status, 200);
	await eventually(() => remote.calls.includes("GET /transactions/" + remote.txn));
	assert.equal((await state(account)).status, "inactive");
});

test("catalog drift, checkout mismatch and disabled configuration cannot create a usable checkout", async t => {
	const { checkout, remote } = await fixture(t);
	for (const change of [{ billing_cycle: { interval: "year", frequency: 1 } }, { product_id: "wrong" },
		{ tax_mode: "external" }, { unit_price_overrides: [{}] }, { quantity: { minimum: 1, maximum: 3 } },
		{ unit_price: { amount: "9900", currency_code: "KRW" } }]) {
		remote.badPrice = change;
		assert.equal((await checkout()).status, 503);
	}
	assert.equal(remote.requests.length, 0);
	remote.badPrice = {};
	remote.badCheckout = { checkout: { url: "https://invalid.example/" } };
	assert.equal((await checkout()).status, 503);
	const blocked = await fixture(t, { ...sandbox(), PPT_CHECKOUT_ENABLED: "false" });
	assert.equal((await blocked.checkout()).status, 409);
	assert.equal((await blocked.state(blocked.account)).checkoutEnabled, false);
	assert.equal(blocked.remote.calls.length, 0);
});

test("renewal, plan change, adverse events, replay, past-due maintenance and account removal", async t => {
	const { checkout, state, remote, account, config, poll, webhook, post } = await fixture(t);
	const owner = { accountId: account };
	assert.equal((await post("can-erase", owner)).status, 200);
	assert.equal((await checkout("100gb")).status, 200);
	assert.equal((await post("can-erase", owner)).status, 409);
	remote.pay();
	const first = remote.signal();
	assert.equal((await webhook(first)).status, 200);
	await poll(s => s.tier === "100gb" && s.quotaBytes === 100_000_000_000);
	assert.equal((await state(id())).quotaBytes, 0);
	assert.equal((await checkout()).status, 409);
	assert.equal((await post("can-erase", owner)).status, 409);
	assert.equal((await post("erase", owner)).status, 409);
	assert.equal((await post("manage", { accountId: id() })).status, 409);
	assert.deepEqual(await (await post("manage", owner)).json(), { url: "https://sandbox-customer-portal.paddle.com/" + config.PPT_PORTAL_ID });
	// 예약된 다음 요금제가 현재 구독에 먼저 표시되어도 이미 낸 기간의 용량과 만료일은 유지한다.
	const scheduled = iso(20 * 86400000);
	remote.subscription.scheduled_change = { action: "cancel", effective_at: scheduled };
	remote.subscription.items[0].price = remote.price(config.PPT_PRICE_10GB);
	await webhook(remote.signal("subscription.updated", { id: remote.sub }));
	await poll(s => s.expiresAt === scheduled && s.tier === "100gb");
	remote.subscription.scheduled_change = null;
	remote.subscription.items[0].price = remote.price(config.PPT_PRICE_100GB);
	remote.subscription.status = "past_due";
	await webhook(remote.signal("subscription.past_due", { id: remote.sub }));
	await poll(s => !s.tier && s.manageEnabled);
	const proof = { transactionId: remote.maintenance, priceId: config.PPT_PRICE_100GB, subscriptionId: remote.sub };
	assert.equal((await post("verify", proof)).status, 200);
	remote.wrongCustomer = "ctm_" + id().slice(0, 26);
	assert.equal((await post("verify", proof)).status, 403);
	assert.equal((await post("can-erase", owner)).status, 409);
	assert.equal((await post("erase", owner)).status, 409);
	remote.subscription.status = "active";
	remote.renew(config.PPT_PRICE_50GB);
	await webhook(remote.signal("subscription.updated", { id: remote.sub }));
	await poll(s => s.tier === "50gb" && s.quotaBytes === 50_000_000_000);
	const txn = remote.history[0].id;
	remote.changes.push({ transaction_id: txn, action: "refund", status: "approved" });
	await webhook(remote.signal("adjustment.updated", { transaction_id: txn, subscription_id: remote.sub }));
	await poll(s => s.quotaBytes === 0);
	await webhook(first);
	assert.equal((await state(account)).status, "inactive");
	remote.subscription.status = "canceled";
	await webhook(remote.signal("subscription.canceled", { id: remote.sub }));
	await poll(s => !s.manageEnabled && s.checkoutEnabled);
	assert.equal((await post("erase", owner)).status, 200);
	assert.equal((await post("erase", owner)).status, 200);
	assert.equal((await checkout()).status, 409);
	assert.equal((await state(account)).checkoutEnabled, false);
});

test("no incorrect transaction, future date, missing receipt or wrong payer can extend the current period", async t => {
	const { checkout, remote, config, poll, webhook } = await fixture(t);
	await checkout();
	remote.pay();
	await webhook();
	await poll(s => s.quotaBytes === 10_000_000_000);
	for (const breakSnapshot of [
		() => { remote.history[0].payments[0].amount = "2900"; },
		() => { remote.subscription.current_billing_period.ends_at = iso(38 * 86400000); },
		() => { remote.history[0].customer_id = "ctm_" + id().slice(0, 26); },
		() => { remote.history = []; },
		() => { remote.history[0].billing_period = { starts_at: iso(-86400000), ends_at: iso(29 * 86400000) }; },
		() => { remote.history[0].details.totals.balance = "100"; },
		() => { remote.history[0].origin = "subscription_payment_method_change"; },
	]) {
		remote.renew(config.PPT_PRICE_100GB);
		breakSnapshot();
		await webhook();
		await poll(s => s.quotaBytes === 0);
		remote.renew(config.PPT_PRICE_100GB);
		await webhook();
		await poll(s => s.tier === "100gb");
	}
});

test("provider outage after a chargeback keeps access blocked; durable replay does not reopen it", async t => {
	const { checkout, remote, account, state, poll, webhook } = await fixture(t);
	await checkout();
	remote.pay();
	const before = remote.signal();
	await webhook(before);
	await poll(s => s.tier === "10gb");
	remote.down = true;
	await webhook(remote.signal("adjustment.created", { transaction_id: remote.txn, subscription_id: remote.sub }));
	await poll(s => !s.tier);
	remote.down = false;
	await webhook(remote.signal("adjustment.updated", { transaction_id: remote.txn, subscription_id: remote.sub }));
	await poll(s => s.tier === "10gb");
	remote.changes = [{ action: "chargeback", transaction_id: remote.txn, status: "approved" }];
	const denied = remote.signal("adjustment.updated", { transaction_id: remote.txn, subscription_id: remote.sub });
	await webhook(denied);
	await poll(s => !s.tier);
	await webhook(denied);
	// 이전 결제에 대한 유효한 새 신호도 승인된 환불을 뒤집을 수 없다.
	const count = () => remote.calls.filter(c => c === "GET /adjustments").length;
	const n = count();
	await webhook();
	await eventually(() => count() > n);
	assert.equal((await state(account)).quotaBytes, 0);
});
