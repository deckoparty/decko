import assert from "node:assert/strict";
import { test } from "node:test";
import { Response } from "miniflare";
import { id, local } from "./local.mjs";
import { fixture, internal, paddle, sandbox } from "./provider.mjs";

const metered = { PPT_ADMISSION_MODE: "metered", PPT_PROMISED_BYTES_LIMIT: "0" };
const allTiers = ["10gb", "50gb", "100gb"];
const txnId = () => "txn_" + id().slice(0, 26);

test("metered must be explicitly selected, does not need a promised byte cap, and sales still pause", async t => {
	const config = sandbox();
	delete config.PPT_PROMISED_BYTES_LIMIT;
	const { checkout, remote, state, account, reload } = await fixture(t, config);
	assert.equal((await checkout()).status, 409);
	for (const mode of ["", "Metered", "open", "unknown"]) {
		await reload({ PPT_ADMISSION_MODE: mode, PPT_PROMISED_BYTES_LIMIT: "300000000000" });
		assert.deepEqual((await state(account)).availableTiers, []);
		assert.equal((await checkout()).status, 409);
	}
	assert.equal(remote.calls.length, 0);
	await reload({ PPT_ADMISSION_MODE: "metered" });
	assert.deepEqual((await state(account)).availableTiers, allTiers);
	for (const limit of ["0", "invalid", "1"]) {
		await reload({ PPT_ADMISSION_MODE: "metered", PPT_PROMISED_BYTES_LIMIT: limit });
		assert.deepEqual((await state(account)).availableTiers, allTiers);
	}
	await reload({ ...metered, PPT_CHECKOUT_ENABLED: "false" });
	assert.deepEqual((await state(account)).availableTiers, []);
	assert.equal((await checkout()).status, 409);
	assert.equal(remote.calls.length, 0);
});

test("multiple accounts may open 100 GB orders in metered mode, but each may have only one pending order", async t => {
	const remote = paddle({ ...sandbox(), ...metered, PPT_PROMISED_BYTES_LIMIT: "100000000000" });
	// The shared provider fixture hard-codes a single synthetic ID. Give each
	// new checkout its own provider-valid ID while using the real ledger/SQL.
	const outbound = async req => {
		const response = await remote.outbound(req);
		if (req.method !== "POST" || new URL(req.url).pathname !== "/transactions" || !response.ok) return response;
		const body = await response.json();
		body.data.id = txnId();
		body.data.checkout.url = "https://decko.party/checkout/?_ptxn=" + body.data.id;
		return Response.json(body);
	};
	const { client, state } = await local(t, remote.config, outbound);
	const checkout = (accountId, tier) => client.fetch(internal + "checkout", {
		method:"POST", headers: { "x-fixture": "billing" }, body: JSON.stringify({accountId,tier}),
	});
	const users = [id(), id(), id()];
	const orders = await Promise.all(users.map(account => checkout(account, "100gb")));
	assert.ok(orders.every(r => r.status === 200));
	const urls = await Promise.all(orders.map(async r => (await r.json()).url));
	assert.equal(new Set(urls).size, users.length);
	assert.equal(remote.requests.length, users.length);
	for (const [index,account] of users.entries()) {
		assert.deepEqual((await state(account)).availableTiers, ["100gb"]);
		assert.equal((await checkout(account, "10gb")).status, 409);
		const reopened = await checkout(account, "100gb");
		assert.equal(reopened.status, 200);
		assert.equal((await reopened.json()).url, urls[index]);
		assert.equal((await state(account)).quotaBytes, 0);
	}
	assert.equal(remote.requests.length, users.length);
	assert.deepEqual((await state(id())).availableTiers, allTiers);
});

test("paid entitlement and renewal survive a metered rollback; unknown orders and denied sales never grant", async t => {
	const { checkout, remote, state, post, account, config, reload, poll, webhook } =
		await fixture(t, { ...sandbox(), ...metered });
	assert.equal((await checkout("100gb")).status, 200);
	const proof = { transactionId: remote.txn, priceId: config.PPT_PRICE_100GB,
		orderId: remote.requests[0].custom_data.orderId, subscriptionId: null };
	assert.equal((await post("verify", {...proof, orderId:id()})).status, 403);
	assert.equal((await post("verify", {...proof, priceId:config.PPT_PRICE_50GB})).status, 403);
	assert.equal((await post("verify", proof)).status, 200);
	assert.equal((await state(account)).quotaBytes, 0);
	remote.pay();
	await webhook();
	await poll(s => s.status === "active" && s.quotaBytes === 100_000_000_000);
	const paidUntil = (await state(account)).expiresAt;
	await reload({ PPT_ADMISSION_MODE: "capped", PPT_PROMISED_BYTES_LIMIT: "0" });
	assert.equal((await state(account)).expiresAt, paidUntil);
	assert.equal((await checkout("100gb", id())).status, 409);
	assert.equal((await post("manage", {accountId: account})).status, 200);
	assert.equal((await post("can-erase", {accountId: account})).status, 409);
	remote.renew(config.PPT_PRICE_100GB);
	await webhook();
	await poll(s => s.quotaBytes === 100_000_000_000 && s.expiresAt !== paidUntil);
	assert.equal((await state(id())).checkoutEnabled, false);
	remote.changes = [{ status:"approved", action:"refund", transaction_id:remote.history[0].id }];
	await webhook(remote.signal("adjustment.updated", {transaction_id:remote.history[0].id, subscription_id:remote.sub}));
	await poll(s => s.quotaBytes === 0);
});
