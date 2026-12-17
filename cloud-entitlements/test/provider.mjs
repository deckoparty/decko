import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { Response } from "miniflare";
import { id, iso, local, settings } from "./local.mjs";

const fake = prefix => prefix + "_" + id().slice(0, 26);
export const internal = "https://billing.internal/v1/";
export const sandbox = () => ({
	...settings(), PPT_RECEIPT_SECRET: "", PPT_PADDLE_API_KEY: "pdl_sdbx_apikey_" + id(), PPT_PADDLE_WEBHOOK_SECRET: id(),
	PPT_PORTAL_ID: fake("cpl"), PPT_CHECKOUT_ENABLED: "true", PPT_PROMISED_BYTES_LIMIT: "300000000000",
});

export async function eventually(predicate) {
	for (let i = 0; i < 120; i++) {
		if (await predicate()) return;
		await setTimeout(20);
	}
	assert.fail("expected provider snapshot was not applied");
}

export function paddle(config = sandbox()) {
	const offers = new Map([[config.PPT_PRICE_10GB, "2900"], [config.PPT_PRICE_50GB, "5900"], [config.PPT_PRICE_100GB, "9900"]]);
	const cycle = { interval: "month", frequency: 1 };
	const price = sku => ({
		id: sku, product_id: config.PPT_PRODUCT_ID, status: "active", tax_mode: "internal", trial_period: null,
		unit_price: { amount: offers.get(sku), currency_code: "KRW" }, quantity: { minimum: 1, maximum: 1 },
		billing_cycle: cycle, unit_price_overrides: [],
	});
	const item = sku => ({ price: price(sku), quantity: 1, status: "active" });
	const draftTotals = sku => ({ totals: {
		currency_code: "KRW", subtotal: String(Math.round(Number(offers.get(sku)) / 1.1)),
		tax: String(Number(offers.get(sku)) - Math.round(Number(offers.get(sku)) / 1.1)),
		total: offers.get(sku), grand_total: offers.get(sku), discount: "0", credit: "0",
	} });
	const details = sku => ({ details: { totals: { currency_code: "KRW", grand_total: offers.get(sku), balance: "0" } },
		payments: [{ status: "captured", amount: offers.get(sku) }] });
	const customer = fake("ctm"), sub = fake("sub"), maintenance = fake("txn");
	let txn = fake("txn");
	const created = iso(-120000);
	const remote = {
		config, txn, sub, customer, maintenance, price, created, calls: [], requests: [], history: [], changes: [],
		pay() {
			const sku = remote.first.items[0].price.id;
			Object.assign(remote.first, { status: "completed", customer_id: customer, subscription_id: sub, billed_at: created, ...details(sku) });
			remote.subscription = { id: sub, customer_id: customer, status: "active", billing_cycle: cycle, items: [item(sku)],
				first_billed_at: created, currency_code: "KRW", collection_mode: "automatic",
				current_billing_period: { starts_at: created, ends_at: iso(28 * 86400000) } };
		},
		renew(sku) {
			const period = { starts_at: iso(-1000), ends_at: iso(30 * 86400000) };
			remote.subscription.first_billed_at = iso(-31 * 86400000);
			remote.first.billed_at = remote.subscription.first_billed_at;
			remote.subscription.items = [item(sku)];
			remote.subscription.current_billing_period = period;
			remote.history = [{ ...remote.first, id: fake("txn"), origin: "subscription_recurring", items: [item(sku)],
				billing_period: period, ...details(sku) }];
		},
		signal(type = "transaction.completed", data = { id: txn, subscription_id: sub }, offset = 0) {
			const stamp = Math.floor(Date.now() / 1000) + offset;
			const body = JSON.stringify({ event_id: fake("evt"), event_type: type, data });
			const hash = createHmac("sha256", config.PPT_PADDLE_WEBHOOK_SECRET).update(stamp + ":" + body).digest("hex");
			return { body, method: "POST", headers: { "Paddle-Signature": "ts=" + stamp + ";h1=" + hash, "Content-Type": "application/json" } };
		},
		async outbound(req) {
			const url = new URL(req.url);
			assert.equal(url.origin, "https://sandbox-api.paddle.com");
			assert.ok(req.headers.get("authorization") === "Bearer " + config.PPT_PADDLE_API_KEY);
			const path = url.pathname;
			remote.calls.push(req.method + " " + path);
			if (remote.down) return new Response(null, { status: 503 });
			const reply = data => Response.json({ data, meta: { pagination: { has_more: false } } });
			if (path.startsWith("/prices/")) return reply({ ...price(path.slice(8)), ...remote.badPrice });
			if (req.method === "POST" && path === "/transactions") {
				const body = await req.json();
				remote.requests.push(body);
				if (remote.onCreate) await remote.onCreate();
				if (remote.createFailure) return new Response(null, { status: 503 });
				if (remote.first?.status === "canceled") remote.txn = txn = fake("txn");
				remote.first = {
					id: txn, subscription_id: null, origin: "api", status: "draft", custom_data: body.custom_data,
					payments: [], billed_at: null, discount_id: null, details: draftTotals(body.items[0].price_id),
					checkout: { url: body.checkout.url + "?_ptxn=" + txn }, currency_code: "KRW", collection_mode: "automatic",
					items: [item(body.items[0].price_id)], ...remote.badCheckout,
				};
				return reply(remote.first);
			}
			if (path === "/transactions/" + txn && req.method === "PATCH") {
				assert.deepEqual(await req.json(), { status: "canceled" });
				assert.equal(typeof remote.onCancel, "function", "unexpected cancellation");
				const result = await remote.onCancel();
				return typeof result === "number" ? new Response(null, { status: result }) : reply(result);
			}
			if (path === "/transactions/" + txn && req.method === "GET") {
				const snapshot = structuredClone(remote.first);
				if (remote.onFirst) await remote.onFirst();
				return reply(snapshot);
			}
			if (path === "/transactions/" + maintenance) return reply({
				...remote.first, id: maintenance, status: "ready", origin: "subscription_payment_method_change",
				customer_id: remote.wrongCustomer ?? customer,
			});
			if (path === "/subscriptions/" + sub) return reply(remote.subscription);
			if (path === "/transactions" && url.searchParams.get("subscription_id") === sub) return reply(remote.history);
			if (path === "/adjustments" && url.searchParams.get("transaction_id")) return reply(remote.changes);
			throw Error("미등록 테스트 경로");
		},
	};
	return remote;
}

export async function fixture(t, config = sandbox(), options) {
	const remote = paddle(config);
	const test = await local(t, remote.config, remote.outbound, options);
	const account = id();
	const send = (action, init) => test.client.fetch(internal + action, {
		...init, headers: { ...init.headers, "x-fixture": action === "verify" ? "verify" : "billing" },
	});
	const post = (action, data) => send(action, { method: "POST", body: JSON.stringify(data) });
	const checkout = (tier = "10gb", accountId = account, closeOnExit) => post("checkout",
		closeOnExit === undefined ? { accountId, tier } : { accountId, tier, closeOnExit });
	const poll = check => eventually(async () => check(await test.state(account)));
	const webhook = (args = remote.signal()) => send("webhook", args);
	return { ...test, remote, account, checkout, poll, webhook, post };
}
