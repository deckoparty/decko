import assert from "node:assert/strict";
import { test } from "node:test";
import { id, iso, testLedger } from "./local.mjs";
import { fixture, sandbox } from "./provider.mjs";

const day = 86400000;
const metered = () => ({ ...sandbox(), PPT_ADMISSION_MODE: "metered", PPT_PROMISED_BYTES_LIMIT: "0" });
const fakeId = prefix => prefix + "_" + id().slice(0, 26);

async function enrolled(t, initial = "10gb", config = {}, options = { agingFixture: true }) {
	const f = await fixture(t, { ...metered(), PPT_UPGRADES_ENABLED: "renewal", ...config }, options);
	const { account: accountId, post, checkout, webhook, remote, poll, state } = f;
	assert.equal((await checkout(initial)).status, 200);
	remote.pay();
	remote.subscription.first_billed_at = remote.first.billed_at = remote.subscription.current_billing_period.starts_at = iso(-14 * day);
	remote.subscription.next_billed_at = remote.subscription.current_billing_period.ends_at = iso(14 * day);
	await webhook();
	await poll(s => s.tier === initial);
	const read = () => state(accountId);
	const preview = (tier = "50gb", extra) => post("upgrade-preview", { accountId, tier, ...extra });
	const quote = async tier => {
		const res = await preview(tier);
		assert.equal(res.status, 200);
		return res.json();
	};
	const confirm = ({ quoteId, tier }, extra) => post("upgrade", { accountId, tier, quoteId, ...extra });
	const changed = () => webhook(remote.signal("subscription.updated", { id: remote.sub }));
	const paid = txn => webhook(remote.signal("transaction.completed", { id: txn.id, subscription_id: remote.sub }));
	const renew = async (tier, shift = 0) => {
		const start = Date.now() - 1000, end = start + 30 * day;
		const ledger = await testLedger(f.mf);
		assert.equal(await ledger.testRenewal(remote.sub, start, end), 1);
		const date = instant => new Date(instant).toISOString();
		return remote.renew(f.config["PPT_PRICE_" + tier.toUpperCase()], { starts_at: date(start + shift), ends_at: date(end + shift) });
	};
	return { ...f, read, preview, quote, confirm, changed, paid, renew };
}

for (const [fromTier, tier, monthly, before, after] of [
	["10gb", "50gb", 5900, 10e9, 50e9], ["10gb", "100gb", 9900, 10e9, 100e9], ["50gb", "100gb", 9900, 50e9, 100e9],
]) test(fromTier + " → " + tier + " charges nothing now, keeps old storage, applies after one verified monthly renewal", async t => {
	const f = await enrolled(t, fromTier), { remote } = f;
	const periodEnd = (await f.read()).expiresAt;
	const q = await f.quote(tier);
	assert.deepEqual(q, { quoteId: q.quoteId, fromTier, tier, mode: "next-renewal", nowKrw: 0,
		nextKrw: monthly, nextBilledAt: periodEnd, expiresAt: q.expiresAt });
	assert.ok(new Date(q.expiresAt) > new Date() && Date.parse(q.expiresAt) <= Date.now() + 120_000);
	assert.doesNotMatch(JSON.stringify(q), /txn_|sub_|ctm_|pri_/);
	assert.equal((await f.read()).quotaBytes, before);

	const entered = Promise.withResolvers(), release = Promise.withResolvers();
	remote.onUpdate = async () => { entered.resolve(); await release.promise; };
	const confirm = f.confirm(q);
	try {
		await entered.promise;
		assert.equal((await f.read()).upgradePending, true);
		assert.equal((await f.read()).quotaBytes, before);
		assert.equal((await f.confirm(q)).status, 409);
		assert.equal((await f.preview(tier)).status, 409);
	} finally { release.resolve(); }
	assert.deepEqual(await (await confirm).json(), { pending: true });
	assert.deepEqual(remote.updates, [{ items: [{ price_id: f.config["PPT_PRICE_" + tier.toUpperCase()], quantity: 1 }],
		proration_billing_mode: "do_not_bill" }]);
	assert.equal(remote.history.length, 0);
	await f.changed(); // signed change events are not receipts or access grants
	await f.poll(s => !!s.upgradeScheduled);
	assert.deepEqual((await f.read()).upgradeScheduled, { tier, startsAt: periodEnd });
	assert.equal((await f.read()).quotaBytes, before);
	assert.equal((await f.checkout(tier)).status, 409);
	assert.equal((await f.post("manage", { accountId: f.account })).status, 200);
	const renewal = await f.renew(tier);
	await f.paid(renewal);
	await f.poll(s => s.tier === tier && s.quotaBytes === after && !s.upgradeScheduled && !s.upgradePending);
	assert.equal(remote.requests.length, 1);
	assert.equal(remote.updates.length, 1);
});

test("quote cannot be replayed or transferred to another account, amount, start, or lower tier", async t => {
	const f = await enrolled(t);
	assert.equal((await f.preview("10gb")).status, 409);
	const first = await f.quote("50gb"), q = await f.quote("100gb");
	for (const [quote, data, code] of [
		[first, {}, 409], [q, { accountId: id() }, 409], [q, { tier: "50gb" }, 409],
		[q, { quoteId: id() }, 409], [q, { quoteId: "short" }, 400], [q, { nextKrw: 1 }, 400],
	]) assert.equal((await f.confirm(quote, data)).status, code);
	assert.equal(f.remote.updates.length, 0);
	assert.equal(await (await testLedger(f.mf)).expireQuote(q.quoteId), 1);
	assert.equal((await f.confirm(q)).status, 409);
	const fresh = await f.quote("100gb");
	f.remote.onPreview = preview => { preview.next_transaction.billing_period.ends_at = iso(43 * day); };
	assert.equal((await f.confirm(fresh)).status, 409);
	assert.equal(f.remote.updates.length, 0);
	assert.equal((await f.read()).tier, "10gb");
});

test("rejects an immediate charge, deferred surcharge, wrong provider payer, and altered renewal before mutation", async t => {
	const f = await enrolled(t);
	for (const alter of [
		p => { p.immediate_transaction = {}; }, p => { delete p.immediate_transaction; },
		p => { p.update_summary = { charge: { amount: "1" } }; }, p => { p.next_transaction.details.totals.total = "5901"; },
		p => { p.next_transaction.details.totals.currency_code = "USD"; }, p => { p.next_transaction.details.totals.discount = "99"; },
		p => { p.next_transaction.details.totals.credit_to_balance = "1"; },
		p => { p.next_transaction.adjustments = [{ action: "additional_charge" }]; },
		p => { p.next_transaction.details.line_items[0].proration.rate = "0.99"; },
		p => { p.next_transaction.details.line_items[0].quantity = 2; },
		p => { p.recurring_transaction_details.line_items[0].product.id = fakeId("pro"); },
		p => { p.next_transaction.billing_period.starts_at = iso(13 * day); },
		p => { p.customer_id = fakeId("ctm"); },
		p => { p.scheduled_change = { action: "cancel" }; },
		p => { p.items[0].price.tax_mode = "external"; },
	]) {
		f.remote.onPreview = alter;
		assert.equal((await f.preview()).status, 409, String(alter));
	}
	assert.equal(f.remote.updates.length, 0);
	assert.equal((await f.read()).tier, "10gb");
});

test("a lost do_not_bill response or restart never replays the PATCH, including a stale provider read", async t => {
	const f = await enrolled(t), { remote } = f;
	const current = structuredClone(remote.subscription);
	const q = await f.quote();
	remote.uncertain = true;
	assert.equal((await f.confirm(q)).status, 200);
	const modified = remote.subscription;
	remote.subscription = current;
	await f.reload({});
	await (await testLedger(f.mf)).recheck(remote.sub);
	assert.equal((await f.read()).upgradePending, true);
	assert.equal((await f.read()).tier, "10gb");
	assert.equal((await f.confirm(q)).status, 409);
	assert.equal((await f.checkout("100gb")).status, 409);
	assert.equal(remote.updates.length, 1);
	remote.subscription = modified;
	await f.changed();
	await f.poll(s => s.upgradeScheduled?.tier === "50gb");
	assert.equal(remote.updates.length, 1);
});

test("an early, unsettled or mis-bound receipt can't grant scheduled quota; confirmed full renewal can", async t => {
	const f = await enrolled(t);
	assert.equal((await f.confirm(await f.quote())).status, 200);
	await f.poll(s => !!s.upgradeScheduled);
	const txn = await f.renew("50gb");
	const { remote } = f, ledger = await testLedger(f.mf);
	for (const alter of [
		r => { r.status = "paid"; }, r => { r.origin = "subscription_update"; },
		r => { r.customer_id = fakeId("ctm"); }, r => { r.subscription_id = fakeId("sub"); },
		r => { r.billing_period.starts_at = iso(30 * day); },
		r => { r.payments[0].captured_at = null; }, r => { r.payments[0].captured_at = iso(-day); },
		r => { r.payments[0].amount = "5899"; }, r => { r.payments.push({ status: "authorized" }); },
		r => { r.details.totals.discount = "1"; }, r => { r.details.totals.credit = "1"; },
		r => { r.details.totals.balance = "1"; },
		r => { remote.changesById.set(r.id, [{ transaction_id: r.id, status: "approved", action: "refund" }]); },
	]) {
		remote.history = [structuredClone(txn)];
		alter(remote.history[0]);
		await ledger.recheck(remote.sub);
		assert.notEqual((await f.read()).quotaBytes, 50e9, String(alter));
	}
	remote.changesById.clear();
	remote.history = [txn];
	await f.paid(txn);
	await f.poll(s => s.tier === "50gb");
});

test("renewal lock and overdue responses preserve old access and consume the quote only", async t => {
	const f = await enrolled(t);
	for (const [code, error] of [["subscription_locked_renewal", "billing_renewal_lock"], ["subscription_update_when_past_due", "billing_past_due"]]) {
		f.remote.refusal = code;
		const q = await f.quote();
		const response = await f.confirm(q);
		assert.equal(response.status, 409);
		assert.deepEqual(await response.json(), { error });
		assert.equal((await f.read()).tier, "10gb");
		assert.equal((await f.read()).upgradePending, false);
		assert.equal((await f.confirm(q)).status, 409);
	}
});

test("a canceled subscription releases the uncharged reservation and does not activate the planned tier", async t => {
	const f = await enrolled(t);
	assert.equal((await f.confirm(await f.quote())).status, 200);
	await f.poll(s => !!s.upgradeScheduled);
	f.remote.subscription.status = "canceled";
	await f.webhook(f.remote.signal("subscription.canceled", { id: f.remote.sub }));
	await f.poll(s => s.tier === null && !s.upgradeScheduled && !s.upgradePending && s.checkoutEnabled);
	assert.equal(f.remote.requests.length, 1);
	assert.equal(f.remote.history.length, 0);
});

test("feature flag leaves v1.0.89 first-purchase checkout and existing paid access unchanged", async t => {
	const f = await enrolled(t, "10gb", { PPT_UPGRADES_ENABLED: "false" });
	assert.equal((await f.read()).tier, "10gb");
	assert.equal((await f.read()).upgradeTiers, undefined);
	assert.equal((await f.preview()).status, 503);
	assert.equal(f.remote.updates.length, 0);
});
