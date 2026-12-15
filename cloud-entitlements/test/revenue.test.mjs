import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { test } from "node:test";
import { Response } from "miniflare";
import { id, iso, local } from "./local.mjs";
import { eventually, internal, paddle, sandbox } from "./provider.mjs";

const exact = "https://office-revenue.internal/v1/decko_ppt";
const token = () => `pdl_live_apikey_${id().slice(0, 26)}_${id().slice(0, 22)}_tst`;
const providerId = prefix => prefix + "_" + id().slice(0, 26);

async function financeFixture(t, changes = {}) {
	const config = {
		...sandbox(), PPT_BILLING_ENV: "live", PPT_PADDLE_API_KEY: token(), PPT_REVENUE_READ_KEY: token(),
		PPT_REVENUE_COMPLETE_FROM: iso(-40 * 86400000), PPT_REVENUE_COMPLETE_THROUGH: iso(-2000), ...changes,
	};
	if (config.PPT_REVENUE_COMPLETE_THROUGH === undefined) delete config.PPT_REVENUE_COMPLETE_THROUGH;
	const remote = paddle(config), readCalls = [], adjustments = new Map(), transactions = new Map();
	const test = await local(t, config, async req => {
		const url = new URL(req.url);
		assert.equal(url.origin, "https://api.paddle.com", "all apparent live endpoints are intercepted by local fixture");
		if (req.headers.get("authorization") !== "Bearer " + config.PPT_REVENUE_READ_KEY)
			return remote.outbound(new Request("https://sandbox-api.paddle.com" + url.pathname + url.search, req));
		assert.equal(req.method, "GET");
		readCalls.push(url.pathname);
		if (url.pathname === "/transactions/" + remote.txn) return Response.json({ data: remote.first });
		if (url.pathname === "/transactions/" + remote.history[0]?.id) return Response.json({ data: remote.history[0] });
		if (url.pathname.startsWith("/transactions/") && transactions.has(url.pathname.slice("/transactions/".length)))
			return Response.json({ data: transactions.get(url.pathname.slice("/transactions/".length)) });
		if (url.pathname === "/adjustments" && url.searchParams.get("per_page") === "1") {
			const data = adjustments.get(url.searchParams.get("id"));
			return Response.json({ data: data ? [data] : [], meta: { pagination: { has_more: false } } });
		}
		throw Error("Unexpected reporting request");
	});
	const accountId = id();
	const checkout = (tier = "10gb") => test.client.fetch(internal + "checkout", {
		method: "POST", body: JSON.stringify({ accountId, tier }), headers: { "x-fixture": "billing" },
	});
	const read = (url = exact, args = {}) => test.client.fetch(url, { ...args, headers: { ...args.headers, "x-fixture": "revenue" } });
	const send = body => {
		const ts = Math.floor(Date.now() / 1000);
		const hash = createHmac("sha256", config.PPT_PADDLE_WEBHOOK_SECRET).update(ts + ":" + body).digest("hex");
		return test.client.fetch(internal + "webhook", {
			method: "POST", body, headers: { "x-fixture": "billing", "Paddle-Signature": "ts=" + ts + ";h1=" + hash },
		});
	};
	const signal = (event_type, data, happened = iso(-20000)) =>
		JSON.stringify({ event_id: providerId("evt"), event_type, occurred_at: happened, data });
	const markCapture = (r = remote.first) => {
		r.discount_id = null;
		r.payments[0].captured_at = iso(-25000);
		r.details.totals.credit = "0";
		r.details.totals.discount = "0";
	};
	const subtotal = (expected) => eventually(async () => {
		const response = await read();
		if (!response.ok) return false;
		const json = await response.json();
		return Object.entries(expected).every(([key, value]) => json.windows.d30[key] === value);
	});
	return { ...test, remote, read, send, checkout, signal, accountId, adjustments, transactions, readCalls, markCapture, subtotal };
}

test("signed PPT initial capture, renewal and refunded old charge only emit exact sanitized revenue aggregates", async t => {
	const f = await financeFixture(t);
	assert.equal((await f.read()).status, 503);
	assert.equal((await f.read(exact + "?accountId=x")).status, 404);
	assert.equal((await f.read(exact, { method: "POST" })).status, 404);
	assert.equal((await (await f.mf.getWorker("decko-ppt-entitlements")).fetch(exact)).status, 404);
	assert.equal((await f.checkout()).status, 200);
	f.remote.pay();
	f.markCapture();
	const event = f.signal("transaction.completed", { id: f.remote.txn, subscription_id: f.remote.sub });
	const unauthorized = await f.client.fetch(internal + "webhook", {
		method: "POST", body: event, headers: { "x-fixture": "billing" },
	});
	assert.equal(unauthorized.status, 401);
	assert.equal(f.readCalls.length, 0);
	assert.equal((await f.send(event)).status, 200);
	assert.equal((await f.send(event)).status, 200);
	await f.subtotal({ grossKrw: 2900, paidCount: 1, refundsKrw: 0, canceledCount: 0 });
	await eventually(async () => (await f.state(f.accountId)).status === "active");
	f.remote.renew(f.config.PPT_PRICE_50GB);
	const txn = f.remote.history[0];
	f.markCapture(txn);
	const renewal = f.signal("transaction.completed", { id: txn.id, subscription_id: f.remote.sub });
	assert.equal((await f.send(renewal)).status, 200);
	await f.subtotal({ grossKrw: 8800, paidCount: 2, refundsKrw: 0 });

	const adj = providerId("adj");
	f.adjustments.set(adj, {
		id: adj, status: "approved", action: "refund", transaction_id: txn.id,
		currency_code: "KRW", totals: { currency_code: "KRW", total: "560" },
	});
	// No subscription id on replay, association comes from the verified cash-only order link.
	const fields = { id: adj, transaction_id: txn.id, status: "approved", action: "refund" };
	assert.equal((await f.send(f.signal("adjustment.updated", fields))).status, 200);
	assert.equal((await f.send(f.signal("adjustment.created", fields, iso(-20100)))).status, 200);
	await f.subtotal({ grossKrw: 8800, paidCount: 2, refundsKrw: 560, canceledCount: 0 });
	const amount = await f.read();
	assert.equal(amount.headers.get("cache-control"), "no-store");
	const body = await amount.json();
	assert.equal(body.app, "decko_ppt");
	assert.doesNotMatch(JSON.stringify(body), /txn_|sub_|adj_|ctm_|pri_|capability|accountId/);
	assert.ok(!JSON.stringify(body).includes(f.accountId));
	if (process.env.REVENUE_REPORT_FIXTURE)
		await writeFile(process.env.REVENUE_REPORT_FIXTURE, JSON.stringify(body), { mode: 0o600 });

	// Actual signed data belonging to another product cannot access its records.
	const n = f.readCalls.length;
	await f.send(f.signal("transaction.completed", { id: providerId("txn"), subscription_id: providerId("sub") }));
	assert.equal(f.readCalls.length, n);
	await f.subtotal({ paidCount: 2, grossKrw: 8800, refundsKrw: 560 });
});

test("verified cancellation is counted without a paid sale and held historical coverage never looks like 0", async t => {
	const f = await financeFixture(t);
	assert.equal((await f.checkout()).status, 200);
	Object.assign(f.remote.first, { status: "canceled", discount_id: null, payments: [] });
	const event = f.signal("transaction.canceled", { id: f.remote.txn });
	assert.equal((await f.send(event)).status, 200);
	await f.subtotal({ grossKrw: 0, paidCount: 0, canceledCount: 1 });
	assert.equal((await f.state(f.accountId)).status, "inactive");

	const uncovered = await financeFixture(t, { PPT_REVENUE_COMPLETE_FROM: iso(-86400000) });
	await uncovered.checkout();
	uncovered.remote.pay();
	uncovered.markCapture();
	await uncovered.send(uncovered.signal("transaction.completed", { id: uncovered.remote.txn, subscription_id: uncovered.remote.sub }));
	await eventually(() => uncovered.readCalls.length > 0);
	assert.equal((await uncovered.read()).status, 503);
});

test("if a signed in-scope completion has an ambiguous payout, never report a credible all-zero window", async t => {
	const f = await financeFixture(t);
	await f.checkout();
	f.remote.pay();
	f.markCapture();
	f.remote.first.details.totals.grand_total = "2700";
	await f.send(f.signal("transaction.completed", { id: f.remote.txn, subscription_id: f.remote.sub }));
	await eventually(() => f.readCalls.length > 0);
	assert.equal((await f.read()).status, 503);
	assert.equal((await f.state(f.accountId)).status, "inactive");
});

test("no independent or only stale provider completeness checkpoint cannot look like a current total", async t => {
	for (const through of [undefined, iso(-16 * 60_000)]) {
		const f = await financeFixture(t, { PPT_REVENUE_COMPLETE_THROUGH: through });
		await f.checkout();
		f.remote.pay();
		f.markCapture();
		await f.send(f.signal("transaction.completed", { id: f.remote.txn, subscription_id: f.remote.sub }));
		await eventually(() => f.readCalls.length > 0);
		assert.equal((await f.read()).status, 503);
		await eventually(async () => (await f.state(f.accountId)).status === "active");
	}
});

test("an in-scope chargeback reversal cannot be silently netted or ignored", async t => {
	const f = await financeFixture(t);
	await f.checkout();
	f.remote.pay();
	f.markCapture();
	await f.send(f.signal("transaction.completed", { id: f.remote.txn, subscription_id: f.remote.sub }));
	await f.subtotal({ grossKrw: 2900, paidCount: 1 });
	assert.equal((await f.send(f.signal("adjustment.updated", {
		id: providerId("adj"), transaction_id: f.remote.txn, subscription_id: f.remote.sub,
		status: "approved", action: "chargeback_reverse",
	}))).status, 200);
	assert.equal((await f.read()).status, 503);
});

test("a different same-merchant catalog cannot appear in PPT Office even if a signed provider hint references a known subscription", async t => {
	const f = await financeFixture(t);
	await f.checkout();
	f.remote.pay();
	f.markCapture();
	await f.send(f.signal("transaction.completed", { id: f.remote.txn, subscription_id: f.remote.sub }));
	await f.subtotal({ grossKrw: 2900, paidCount: 1 });
	assert.equal((await (await f.mf.getWorker("decko-ppt-entitlements")).fetch(
		"https://office-revenue.internal/v1/deckoland")).status, 404);
	assert.equal((await f.read(exact, { headers: { Authorization: "Bearer ordinary-session" } })).status, 404);

	// Defense in depth for a product mismatch on a known binding. Do not surface
	// raw provider rows or reclassify this as a purchase, renewal or refund.
	f.remote.renew(f.config.PPT_PRICE_50GB);
	const foreign = f.remote.history[0];
	f.markCapture(foreign);
	foreign.items[0].price.product_id = providerId("pro");
	const hints = f.readCalls.length;
	await f.send(f.signal("transaction.completed", { id: foreign.id, subscription_id: f.remote.sub }));
	await eventually(() => f.readCalls.length > hints);
	const response = await f.read();
	assert.equal(response.status, 503);
	assert.equal(await response.text(), "");
});

async function paidFinanceFixture(t) {
	const f = await financeFixture(t);
	assert.equal((await f.checkout()).status, 200);
	f.remote.pay();
	f.markCapture();
	await f.send(f.signal("transaction.completed", { id: f.remote.txn, subscription_id: f.remote.sub }));
	await f.subtotal({ grossKrw: 2900, paidCount: 1, refundsKrw: 0, chargebacksKrw: 0, canceledCount: 0 });
	await eventually(async () => (await f.state(f.accountId)).status === "active");
	return f;
}

function zeroMethodChange(f) {
	const txn = {
		...structuredClone(f.remote.first),
		id: f.remote.maintenance, custom_data: null, origin: "subscription_payment_method_change",
		details: { totals: {
			currency_code: "KRW", subtotal: "0", tax: "0", discount: "0", total: "0",
			grand_total: "0", credit: "0", balance: "0", credit_to_balance: "0",
		} },
		payments: [],
	};
	f.transactions.set(txn.id, txn);
	return txn;
}

test("a verified zero-value payment method change settles no cash and leaves the window readable", async t => {
	const f = await paidFinanceFixture(t);
	const txn = zeroMethodChange(f);
	const event = f.signal("transaction.completed", { id: txn.id, subscription_id: f.remote.sub });
	assert.equal((await f.send(event)).status, 200);
	assert.equal((await f.send(event)).status, 200);
	await eventually(() => f.readCalls.includes("/transactions/" + txn.id));
	await f.subtotal({ grossKrw: 2900, paidCount: 1, refundsKrw: 0, chargebacksKrw: 0, canceledCount: 0 });
	assert.equal(f.readCalls.filter(path => path === "/transactions/" + txn.id).length, 1);
	assert.equal((await f.state(f.accountId)).status, "active");

	// Receipt replay state is kept, not a link treating the card update as an order.
	const seen = f.readCalls.length;
	await f.send(f.signal("adjustment.updated", {
		id: providerId("adj"), transaction_id: txn.id, status: "approved", action: "refund",
	}));
	assert.equal(f.readCalls.length, seen);
	await f.subtotal({ grossKrw: 2900, paidCount: 1, refundsKrw: 0, canceledCount: 0 });
});

test("zero method-change skip cannot hide an ambiguous capture, wrong currency, or mismatched subscription", async t => {
	for (const [label, mutate] of [
		["capture evidence", row => { row.payments = [{ status: "captured", amount: "1" }]; }],
		["undocumented zero-value capture attempt", row => { row.payments = [{ status: "captured", amount: "0" }]; }],
		["credit", row => { row.details.totals.credit_to_balance = "1"; }],
		["nonzero subtotal despite zero grand total", row => { row.details.totals.subtotal = "5900"; }],
		["other currency", row => { row.currency_code = row.details.totals.currency_code = "USD"; }],
		["wrong subscription", row => { row.subscription_id = providerId("sub"); }],
		["wrong product", row => { row.items[0].price.product_id = providerId("pro"); }],
	]) {
		await t.test(label, async subt => {
			const f = await paidFinanceFixture(subt);
			const txn = zeroMethodChange(f);
			mutate(txn);
			assert.equal((await f.send(f.signal("transaction.completed", { id: txn.id, subscription_id: f.remote.sub }))).status, 200);
			await eventually(() => f.readCalls.includes("/transactions/" + txn.id));
			const response = await f.read();
			assert.equal(response.status, 503);
			assert.equal(await response.text(), "");
		});
	}
});

test("a past-due recurring payment counts one capture; only approval counts one partial refund", async t => {
	const f = await paidFinanceFixture(t);
	f.remote.renew(f.config.PPT_PRICE_50GB);
	const txn = f.remote.history[0];
	f.markCapture(txn);
	const captured = txn.payments[0];
	const hint = { id: txn.id, subscription_id: f.remote.sub };
	txn.status = "past_due";
	txn.payments = [{ status: "error", amount: "5900", captured_at: null }];
	f.remote.subscription.status = "past_due";
	assert.equal((await f.send(f.signal("transaction.payment_failed", hint))).status, 200);
	await eventually(async () => (await f.state(f.accountId)).status === "inactive");
	await f.subtotal({ grossKrw: 2900, paidCount: 1, refundsKrw: 0 });

	// The payment-method workflow's past-due transaction actually captures
	// the missed renewal; old failed attempts do not prevent the new capture.
	f.remote.subscription.status = "active";
	txn.status = "completed";
	txn.payments.push(captured);
	assert.equal((await f.send(f.signal("transaction.completed", hint))).status, 200);
	assert.equal((await f.send(f.signal("transaction.completed", hint))).status, 200);
	await f.subtotal({ grossKrw: 8800, paidCount: 2, refundsKrw: 0 });

	const adj = providerId("adj");
	const fields = { id: adj, transaction_id: txn.id, subscription_id: f.remote.sub, action: "refund", type: "partial" };
	const adjustment = { ...fields, status: "pending_approval", currency_code: "KRW", totals: { currency_code: "KRW", total: "570" } };
	f.adjustments.set(adj, adjustment);
	assert.equal((await f.send(f.signal("adjustment.created", adjustment))).status, 200);
	assert.ok(!f.readCalls.includes("/adjustments"));
	await f.subtotal({ grossKrw: 8800, paidCount: 2, refundsKrw: 0 });

	adjustment.status = "approved";
	assert.equal((await f.send(f.signal("adjustment.updated", adjustment))).status, 200);
	assert.equal((await f.send(f.signal("adjustment.updated", adjustment))).status, 200);
	await f.subtotal({ grossKrw: 8800, paidCount: 2, refundsKrw: 570 });
});

test("an in-scope capture or approved adjustment with foreign currency never becomes a KRW total", async t => {
	for (const kind of ["capture", "adjustment"]) {
		await t.test(kind, async subt => {
			const f = await paidFinanceFixture(subt);
			const n = f.readCalls.length;
			if (kind === "capture") {
				f.remote.renew(f.config.PPT_PRICE_50GB);
				const txn = f.remote.history[0];
				f.markCapture(txn);
				txn.currency_code = txn.details.totals.currency_code = "USD";
				await f.send(f.signal("transaction.completed", { id: txn.id, subscription_id: f.remote.sub }));
			} else {
				const id = providerId("adj");
				const fields = { id, transaction_id: f.remote.txn, status: "approved", action: "refund", type: "partial" };
				f.adjustments.set(id, { ...fields, currency_code: "USD", totals: { currency_code: "USD", total: "570" } });
				await f.send(f.signal("adjustment.updated", fields));
				await eventually(() => f.readCalls.includes("/adjustments"));
			}
			await eventually(() => f.readCalls.length > n);
			const response = await f.read();
			assert.equal(response.status, 503);
			assert.equal(await response.text(), "");
		});
	}
});
