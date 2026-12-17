import assert from "node:assert/strict";
import { test } from "node:test";
import { agePending, id, iso, testLedger } from "./local.mjs";
import { fixture, sandbox } from "./provider.mjs";

const tiers = ["10gb", "50gb", "100gb"];
const patches = remote => remote.calls.filter(c => c.startsWith("PATCH "));
const pending = async res => {
	assert.equal(res.status, 202);
	assert.deepEqual(await res.json(), { pending: true });
};
const discarded = async res => {
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { discarded: true });
};

async function opened(t, initial = true, config = { ...sandbox(), PPT_ADMISSION_MODE: "metered", PPT_PROMISED_BYTES_LIMIT: "0" }) {
	const f = await fixture(t, config, { agingFixture: true });
	const { remote, state, account: accountId, post, checkout } = f;
	const open = (mode = true, tier = "10gb") => checkout(tier, accountId, mode);
	const start = await open(initial);
	assert.equal(start.status, 200);
	assert.equal(start.headers.get("cache-control"), "no-store");
	const first = await start.json();
	assert.equal(first.url, "https://decko.party/checkout/?_ptxn=" + remote.txn);
	if (initial) assert.match(first.closeToken, /^[0-9a-f]{64}$/);
	else assert.deepEqual(first, { url: first.url });
	const read = () => state(accountId);
	const close = (closeToken = first.closeToken, owner = accountId) => post("discard-draft", { accountId: owner, closeToken });
	const verify = () => post("verify", { transactionId: remote.txn, priceId: remote.first.items[0].price.id,
		orderId: remote.first.custom_data.orderId, subscriptionId: null });
	const ref = await read();
	const manual = changes => post("discard-draft", { accountId, tier: ref.pendingTier, pendingUntil: ref.pendingUntil, ...changes });
	const recheck = async () => (await testLedger(f.mf)).recheck(remote.txn);
	const cancel = () => { remote.first.status = "canceled"; return remote.first; };
	assert.equal(ref.pendingTier, "10gb");
	assert.deepEqual(ref.availableTiers, ["10gb"]);
	if (initial) assert.equal(ref.pendingUntil, undefined);
	else assert.ok(Date.parse(ref.pendingUntil) > Date.now());
	assert.equal(JSON.stringify(ref).includes(first.closeToken ?? "impossible"), false);
	assert.doesNotMatch(JSON.stringify(ref), /txn_|ctm_|sub_/);
	return { ...f, first, open, read, close, verify, ref, manual, recheck, cancel };
}

test("latest presenter only, cross-account denial, exact single transaction; browser and legacy reopens revoke the native lease", async t => {
	const f = await opened(t);
	const { remote, first, open, close, read, manual, checkout, post, account: accountId, cancel } = f;
	assert.equal((await close(first.closeToken, id())).status, 409);
	assert.equal((await close(id())).status, 409);
	assert.equal((await close("forged")).status, 400);
	assert.equal((await manual({ pendingUntil: iso(10000) })).status, 409);
	assert.equal((await post("discard-draft", { accountId, closeToken: first.closeToken, tier: "10gb" })).status, 400);
	assert.equal((await post("checkout", { accountId, tier: "10gb", closeOnExit: null })).status, 400);
	assert.equal((await post("checkout", { accountId, tier: "10gb", closeOnExit: true, extra: true })).status, 400);
	const second = await (await open()).json();
	assert.equal(first.url, second.url);
	assert.notEqual(first.closeToken, second.closeToken);
	assert.equal((await close()).status, 409);
	assert.deepEqual(await (await open(false)).json(), { url: first.url });
	assert.equal((await close(second.closeToken)).status, 409);
	const third = await (await open()).json();
	assert.deepEqual(await (await checkout()).json(), { url: first.url });
	assert.equal((await close(third.closeToken)).status, 409);
	assert.equal(remote.requests.length, 1);
	assert.deepEqual(patches(remote), []);
	const latest = await (await open()).json();
	remote.onCancel = cancel;
	await discarded(await close(latest.closeToken));
	await discarded(await close(latest.closeToken)); // idempotent outcome, no second PATCH
	assert.deepEqual((await read()).availableTiers, tiers);
	const replacement = await (await open()).json();
	assert.notEqual(replacement.url, latest.url);
	assert.equal((await close(latest.closeToken)).status, 409);
	assert.equal((await read()).pendingUntil, undefined);
	assert.equal(patches(remote).length, 1);
	assert.equal(remote.requests.length, 2);
});

test("same-tier legacy hold uses its exact version; explicit selection never creates the next transaction on discard", async t => {
	const { remote, manual, open, read, ref, cancel } = await opened(t, false);
	assert.equal((await manual({ pendingUntil: "2026-12-17" })).status, 400);
	assert.equal((await manual({ tier: "50gb" })).status, 409);
	assert.equal((await manual({ pendingUntil: iso(10000) })).status, 409);
	assert.deepEqual(patches(remote), []);
	remote.first.status = "ready";
	remote.first.payments = [{ status: "error", captured_at: null }];
	remote.onCancel = cancel;
	await discarded(await manual());
	await discarded(await manual());
	assert.equal(remote.requests.length, 1);
	assert.equal((await read()).pendingTier, undefined);
	assert.deepEqual((await read()).availableTiers, tiers);
	assert.equal((await open(false)).status, 200);
	assert.notEqual((await read()).pendingUntil, ref.pendingUntil);
	assert.equal((await manual({ pendingUntil: iso(10000) })).status, 409);
	assert.equal((await open(false, "50gb")).status, 409);
	assert.equal((await read()).pendingTier, "10gb");
	assert.equal(patches(remote).length, 1);
});

test("newly bound account with no verified draft cannot be automatically canceled from its price or an invented token", async t => {
	const { remote, close, open, post, account: accountId } = await opened(t);
	assert.equal((await post("discard-draft", { accountId, pendingUntil: iso(6000), tier: "10gb" })).status, 409);
	assert.equal((await open(true, "50gb")).status, 409);
	assert.equal((await close(id())).status, 409);
	assert.deepEqual(patches(remote), []);
});

test("while PATCH awaits, concurrent close replays are pending, SQL blocks checkout and gateway; cancellation is released once", async t => {
	const { remote, cancel, close, read, open, verify, manual, post, account: accountId } = await opened(t);
	const entered = Promise.withResolvers(), finish = Promise.withResolvers();
	remote.onCancel = async () => { entered.resolve(); await finish.promise; return cancel(); };
	const first = close();
	try {
		await entered.promise;
		for (const r of await Promise.all([close(), close(), close()])) await pending(r);
		const s = await read();
		assert.equal(s.checkoutChecking, true);
		assert.equal(s.checkoutEnabled, false);
		assert.deepEqual(s.availableTiers, []);
		assert.equal((await open()).status, 409);
		assert.equal((await open(false)).status, 409);
		assert.equal((await open(true, "100gb")).status, 409);
		assert.equal((await verify()).status, 403);
		assert.equal((await manual({ pendingUntil: iso(10000) })).status, 409);
		assert.equal((await post("can-erase", { accountId })).status, 409);
	} finally { finish.resolve(); }
	await discarded(await first);
	await discarded(await close());
	assert.deepEqual((await read()).availableTiers, tiers);
	assert.equal(patches(remote).length, 1);
	assert.equal(remote.requests.length, 1);
});

test("payment arriving during the stale preflight read wins before the cancel PATCH can begin", async t => {
	const f = await opened(t);
	const { remote, close, poll, webhook, read } = f;
	const entered = Promise.withResolvers(), finish = Promise.withResolvers();
	remote.onFirst = async () => { remote.onFirst = null; entered.resolve(); await finish.promise; };
	const first = close();
	try {
		await entered.promise;
		await pending(await close());
		remote.pay();
		await webhook();
		await poll(s => s.tier === "10gb");
	} finally { finish.resolve(); }
	await pending(await first);
	const s = await read();
	assert.equal(s.quotaBytes, 10_000_000_000);
	assert.equal(s.checkoutChecking, undefined);
	assert.equal((await close()).status, 409);
	assert.deepEqual(patches(remote), []);
});

test("draft/ready is not sufficient: nonterminal payment, billing or shape mismatch prevents cancellation and reopening", async t => {
	for (const [label, make] of [
		["authorized", r => { r.first.payments = [{ status: "authorized", captured_at: null }]; }],
		["risk authorization", r => { r.first.payments = [{ status: "authorized_flagged", captured_at: null }]; }],
		["3DS action required", r => { r.first.payments = [{ status: "action_required", captured_at: null }]; }],
		["bank pending", r => { r.first.payments = [{ status: "pending_no_action_required", captured_at: null }]; }],
		["unknown attempt", r => { r.first.payments = [{ status: "future_status", captured_at: null }]; }],
		["captured", r => { r.first.payments = [{ status: "captured", captured_at: iso(-1000) }]; }],
		["error with a capture", r => { r.first.payments = [{ status: "error", captured_at: iso(-1000) }]; }],
		["legacy missing captured field", r => { r.first.payments = [{ status: "error" }]; }],
		["bad captured field", r => { r.first.payments = [{ status: "error", captured_at: "" }]; }],
		["missing payments", r => { delete r.first.payments; }],
		["missing billed field", r => { delete r.first.billed_at; }],
		["billed", r => { r.first.billed_at = iso(-1000); }],
		["paid not yet processed, no subscription", r => { r.first.status = "paid"; }],
		["completed malformed", r => { r.first.status = "completed"; }],
		["newly attached subscription", r => { r.first.subscription_id = r.sub; }],
		["wrong owned order", r => { r.first.custom_data.orderId = id(); }],
		["wrong product", r => { r.first.items[0].price.product_id = id(); }],
		["wrong SKU", r => { r.first.items[0].price.id = r.config.PPT_PRICE_50GB; }],
		["discounted", r => { r.first.discount_id = "dsc_" + id().slice(0, 26); }],
		["different ID", r => { r.first.id = r.maintenance; }],
	]) {
		await t.test(label, async example => {
			const { remote, close, read, recheck, verify, open } = await opened(example);
			remote.first.status = "ready";
			make(remote);
			await pending(await close());
			await recheck();
			assert.equal((await verify()).status, 403);
			assert.deepEqual(patches(remote), []);
			assert.equal((await read()).checkoutChecking, true);
			assert.equal((await open()).status, 409);
			assert.equal((await open(true, "50gb")).status, 409);
		});
	}
});

test("uncertain PATCH is durable across restart and expiry; already canceled behind the lost response recovers read-only", async t => {
	const { remote, close, read, reload, open, recheck, mf, cancel } = await opened(t);
	remote.onCancel = () => 503;
	await pending(await close());
	await reload({});
	await agePending(mf, remote.txn);
	await recheck();
	assert.equal((await read()).checkoutChecking, true);
	assert.equal((await open()).status, 409);
	await pending(await close());
	assert.equal(patches(remote).length, 1);
	// Even a terminal-looking GET cannot release if any captured attempt exists.
	remote.first.status = "canceled";
	remote.first.payments = [{ status: "canceled", captured_at: iso(-1000) }];
	await recheck();
	assert.deepEqual((await read()).availableTiers, []);
	assert.equal((await read()).checkoutChecking, true);
	remote.first.payments = [];
	cancel();
	await recheck();
	await discarded(await close());
	assert.deepEqual((await read()).availableTiers, tiers);
	assert.equal(patches(remote).length, 1);
});

test("a cancel response can look successful while a payment wins; paid capture reconciles, never opens a replacement", async t => {
	const { remote, close, webhook, poll, read, open } = await opened(t);
	remote.onCancel = () => { remote.pay(); return { id: remote.txn, status: "canceled" }; };
	await pending(await close());
	await webhook();
	await poll(s => s.quotaBytes === 10_000_000_000);
	assert.equal((await open(true, "50gb")).status, 409);
	assert.equal((await read()).manageEnabled, true);
	assert.equal((await close()).status, 409);
	assert.equal(patches(remote).length, 1);
	assert.equal(remote.requests.length, 1);
});

test("timeout before PATCH retains only a pending cancellation; a fresh clean GET completes it once", async t => {
	const { remote, close, read, open, recheck, cancel, reload } = await opened(t);
	remote.down = true;
	await pending(await close());
	assert.equal((await read()).checkoutChecking, true);
	assert.equal((await open()).status, 409);
	assert.deepEqual(patches(remote), []);
	await reload({});
	remote.down = false;
	remote.onCancel = cancel;
	await recheck();
	await discarded(await close());
	assert.deepEqual((await read()).availableTiers, tiers);
	assert.equal(patches(remote).length, 1);
});

test("manual recovery becomes available when the lease is old; current native X still works while the draft is fresh", async t => {
	const { remote, close, read, open, manual, cancel, mf } = await opened(t);
	const ledger = await testLedger(mf);
	assert.equal(await ledger.expirePresenter(remote.txn), 1);
	const legacyVersion = (await read()).pendingUntil;
	assert.ok(Date.parse(legacyVersion) > Date.now());
	const newer = await (await open()).json();
	assert.equal((await read()).pendingUntil, undefined);
	assert.equal((await manual({ pendingUntil: legacyVersion })).status, 409);
	assert.equal((await close()).status, 409);
	assert.equal(await ledger.expirePresenter(remote.txn), 1);
	assert.equal((await read()).pendingUntil, legacyVersion);
	remote.onCancel = cancel;
	await discarded(await close(newer.closeToken));
	assert.equal(patches(remote).length, 1);
	assert.equal((await open()).status, 200);
	assert.equal(await ledger.expirePresenter(remote.txn), 1);
	const {pendingTier, pendingUntil} = await read();
	assert.notEqual(pendingUntil, legacyVersion);
	await discarded(await manual({ tier: pendingTier, pendingUntil }));
	assert.equal(patches(remote).length, 2);
});

test("a production-shaped addressless draft issues and verifies without totals, then only its valid unpaid X can cancel it", async t => {
	const { remote, close, verify, open, cancel } = await opened(t);
	delete remote.first.details;
	assert.equal((await verify()).status, 200);
	remote.onCancel = cancel;
	await discarded(await close());
	remote.badCheckout = { details: null };
	const next = await open();
	assert.equal(next.status, 200);
	assert.equal((await verify()).status, 200);
	const { closeToken } = await next.json();
	await discarded(await close(closeToken));
	assert.equal(patches(remote).length, 2);
});

test("expiry uses the same payment checks and never mutates an in-flight transaction", async t => {
	const { remote, mf, read, recheck, close } = await opened(t);
	remote.first.status = "ready";
	remote.first.payments = [{ status: "pending_no_action_required", captured_at: null }];
	await agePending(mf, remote.txn);
	await recheck();
	await recheck();
	assert.equal((await read()).checkoutChecking, true);
	assert.equal((await close()).status, 409); // unclaimed native token of an expired draft
	assert.deepEqual(patches(remote), []);
});

test("valid same-order payment notification blocks a stale ready GET and retry, but cannot grant entitlement", async t => {
	const { remote, close, read, webhook, recheck, reload, poll, open } = await opened(t);
	await webhook(remote.signal("transaction.paid", { id: remote.txn }));
	await poll(s => s.checkoutChecking);
	assert.equal((await read()).quotaBytes, 0);
	await reload({});
	await recheck(); // Paddle still returns a clean draft during replication lag
	await pending(await close());
	assert.equal((await open()).status, 409);
	assert.deepEqual(patches(remote), []);
	remote.pay();
	await webhook();
	await poll(s => s.tier === "10gb");
	assert.equal((await read()).checkoutChecking, undefined);
	assert.deepEqual(patches(remote), []);
});

test("observed paid without a subscription is never cancelable even if a later provider replica reports clean", async t => {
	const { remote, close, recheck, read, open } = await opened(t);
	remote.first.status = "paid";
	await pending(await close());
	remote.first.status = "ready";
	await recheck();
	assert.equal((await read()).checkoutChecking, true);
	assert.equal((await read()).quotaBytes, 0);
	assert.equal((await open()).status, 409);
	await pending(await close());
	assert.deepEqual(patches(remote), []);
});
