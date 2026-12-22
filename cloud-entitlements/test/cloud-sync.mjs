// 두 Worker와 D1, R2, SQLite를 함께 실행한다. 외부 로그인·결제 서비스만 대역이다.
import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { agePending, entitlementWorker, harness, id, testLedger } from "./local.mjs";
import { eventually, paddle } from "./provider.mjs";

async function integrated(t, staged = false) {
	const folder = resolve(process.env.SYNC_PATH || "../cloud-sync");
	const remote = paddle();
	remote.config.PPT_PROMISED_BYTES_LIMIT = "100000000000";
	const config = remote.config;
	if (staged) Object.assign(config, { PPT_SUBSCRIPTION_OFFICE: "staged-v1", PPT_SUBSCRIPTION_CURSOR_SECRET: id(), PPT_INVITE_CODE_SECRET: id() });
	const service = await entitlementWorker(config, { agingFixture: true });
	service.outboundService = remote.outbound;
	const { outputFiles } = await build({
		entryPoints: [resolve(folder, "src/index.ts")], bundle: true, write: false,
		format: "esm", external: ["cloudflare:workers"],
	});
	const first = id(), second = id();
	const sessions = new Map([[first, "Bearer ppt.aa." + id()], [second, "Bearer ppt.bb." + id()]]);
	const options = (changes, syncChanges) => convertV4MiniflareOptions({
		host: "127.0.0.1", cf: false, workers: [{
			name: "sync", compatibilityDate: "2026-12-07", modules: true, script: outputFiles[0].text,
			d1Databases: ["DB"], r2Buckets: ["BLOBS"], bindings: {
				SYNC_ENABLED: "true", BILLING_ENABLED: "true", PPT_BILLING_ENV: "sandbox",
				...(staged && { PPT_SUBSCRIPTION_OFFICE: "staged-v1" }), ...syncChanges,
			},
			outboundService: () => { throw Error("외부 통신 금지"); },
			serviceBindings: {
				IDENTITY: async req => {
					const token = req.headers.get("authorization");
					const account = [...sessions.keys()].find(a => sessions.get(a) === token);
					return account && req.url === "https://land.decko.party/auth/ppt/me"
						? Response.json({ account }) : new Response(null, { status: 401 });
				},
				ENTITLEMENTS: harness.serviceBindings.READER, BILLING: harness.serviceBindings.BILLING,
				...(staged && { PPT_VOUCHER_REDEEMER: harness.serviceBindings.VOUCHER_REDEEM }),
			},
		}, { ...service, bindings: { ...config, ...changes } }, harness],
	});
	const mf = new Miniflare(options());
	t.after(() => mf.dispose());
	const database = () => mf.getD1Database("DB", "sync");
	const db = await database();
	const migrations = resolve(folder, "migrations");
	for (const name of (await readdir(migrations)).filter(n => n.endsWith(".sql")).sort()) {
		const sql = await readFile(resolve(migrations, name), "utf8");
		const statements = sql.replace(/^--.*$/gm, "").trim().split(/;\s*(?=CREATE |INSERT INTO r2_budget |$)/).filter(Boolean);
		await db.batch(statements.map(stmt => db.prepare(stmt + ";")));
	}
	const relay = async event => {
		const response = await mf.dispatchFetch("https://sync.decko.party/v1/billing/webhook", event);
		assert.equal(response.status, 200);
	};
	const request = (account, path, method = "GET", body, headers = {}) => mf.dispatchFetch("https://sync.decko.party/v1/" + path, {
		method, body, headers: { authorization: sessions.get(account), "x-decko-account": account, "x-pro": "true", ...headers },
	});
	const canWrite = async account => (await (await request(account, "session")).json()).canWrite;
	const file = { path: "deck.json", sha256: createHash("sha256").update("{}").digest("hex"), size: 2 };
	const path = "blobs/" + file.sha256;
	const write = account => request(account, path, "PUT", "{}");
	return { first, second, config, remote, request, relay, canWrite, mf, options, database, file, path, write };
}

for (const mode of ["sandbox", "live"]) test(`${mode} fixture: native storage grants do not create paid access or provider requests`, async t => {
	const { first, second, remote, request, write, mf, options } = await integrated(t, true);
	if (mode === "live") {
		const flags = { PPT_BILLING_ENV: "live", PPT_SUBSCRIPTION_OFFICE: "invites-v1" };
		await mf.setOptions(options({ ...flags, PPT_PADDLE_API_KEY: "pdl_live_apikey_" + id(), PPT_ADMISSION_MODE: "metered" }, flags));
	}
	const actor = { alias: "fixture-owner", key: id() };
	const office = (kind, body) => mf.getWorker("caller").then(worker => worker.fetch(
		"https://ppt-subscriptions.internal/v1/" + kind,
		{ method: "POST", headers: { "content-type": "application/json", "x-fixture": "office-" + kind }, body: JSON.stringify(body) },
	));
	const action = { action: "issue", tier: "50gb", grantDays: 30, confirm: true, requestId: randomUUID() };
	const issued = await (await office("write", { operator: actor, action })).json();
	assert.equal(issued.state, "issued");
	assert.ok(!("code" in issued));
	const reveal = { action: "reveal", id: issued.item.id };
	const {code: voucherCode} = await (await office("write", {operator: actor, action: reveal})).json();
	const redeem = (who, code, headers = {}, extra = {}) => request(who, "billing/redeem", "POST", JSON.stringify({ code, ...extra }),
		{ "content-type": "application/json", ...headers });
	const session = async who => (await request(who, "session")).json();
	assert.deepEqual((await session(first)).voucher, { redeemAvailable: true });
	assert.equal((await redeem(first, voucherCode, { "x-decko-account": second })).status, 403);
	assert.equal((await redeem(first, voucherCode, { origin: "https://unrelated.invalid" })).status, 401);
	assert.equal((await redeem(first, voucherCode, {}, { accountId: second })).status, 413);
	assert.equal((await redeem(first, "DL-G-" + "A".repeat(48))).status, 400);
	assert.equal((await redeem(first, voucherCode)).status, 200);
	assert.equal((await redeem(first, voucherCode)).status, 200);
	assert.equal((await redeem(second, voucherCode)).status, 404);
	const access = await session(first);
	assert.equal(access.canWrite, true);
	assert.equal(access.quotaBytes, 50_000_000_000);
	assert.equal(access.billing.tier, null);
	assert.equal(access.billing.manageEnabled, false);
	assert.equal(access.voucher.grant.tier, "50gb");
	assert.equal((await write(first)).status, 201);
	assert.equal((await write(second)).status, 403);
	const paid = await office("read", { action: "paid", cursor: null });
	if (mode === "live") assert.equal(paid.status, 404);
	else assert.equal((await paid.json()).items.length, 0);
	assert.equal((await (await office("write", {operator:actor,action:reveal})).json()).state, "conflict");
	assert.equal(remote.requests.length, 0);
	const revoke = { action: "revoke", id: issued.item.id, requestId: randomUUID(), confirm: true };
	assert.equal((await (await office("write", { operator: actor, action: revoke })).json()).state, "revoked");
	assert.equal((await session(first)).quotaBytes, 0);
	assert.equal((await redeem(first, voucherCode)).status, 404);
	await mf.setOptions(options({}, { PPT_BILLING_ENV: "live" }));
	assert.equal((await redeem(first, voucherCode)).status, 404);
	assert.equal(Object.hasOwn(await session(first), "voucher"), false);
	assert.equal(remote.requests.length, 0);
});

test("마지막 자리를 잡은 만료 주문의 실제 결제를 인정하고, 구매·저장 중지와 환불에도 덱을 내보낸다", async t => {
	const { first, second, config, remote, request, relay, canWrite, mf, options, database, file, path, write } = await integrated(t);
	assert.equal(await canWrite(first), false);
	const offered = async account => (await (await request(account, "session")).json()).billing.availableTiers;
	assert.deepEqual(await offered(second), ["10gb", "50gb", "100gb"]);
	const checkout = await request(first, "billing/checkout", "POST", JSON.stringify({tier:"100gb"}));
	assert.equal(checkout.status, 200);
	assert.deepEqual(await checkout.json(), { url: "https://decko.party/checkout/?_ptxn=" + remote.txn });
	assert.equal((await write(first)).status, 403);
	assert.deepEqual(await offered(second), []);
	assert.equal((await request(second, "billing/checkout", "POST", JSON.stringify({tier:"10gb"}))).status, 409);
	assert.equal(remote.requests.length, 1);

	// The local deadline expired while the last Paddle checkout could
	// still settle. Interleave paid completion with cancellation PATCH.
	remote.first.status = "ready";
	const entered = Promise.withResolvers(), allowConflict = Promise.withResolvers();
	remote.onCancel = async () => {
		entered.resolve();
		await allowConflict.promise;
		return 409;
	};
	await agePending(mf, remote.txn);
	const cron = (await mf.getWorker("decko-ppt-entitlements")).scheduled();
	try {
		await Promise.race([entered.promise, cron.then(() => assert.fail("expected cancellation attempt before reconciliation returns"))]);
		assert.deepEqual(await offered(first), []);
		assert.deepEqual(await offered(second), []);
		const competitor = () => request(second, "billing/checkout", "POST", JSON.stringify({ tier: "10gb" }));
		assert.equal((await competitor()).status, 409);
		remote.pay(); // the original customer completed the existing transaction
		assert.equal((await competitor()).status, 409);
		assert.equal((await write(first)).status, 403);
	} finally { allowConflict.resolve(); }
	assert.equal((await cron).outcome, "ok");
	assert.equal(remote.calls.filter(c => c === "PATCH /transactions/" + remote.txn).length, 1);
	assert.deepEqual(await offered(second), []);
	assert.equal((await request(second, "billing/checkout", "POST", JSON.stringify({ tier: "10gb" }))).status, 409);
	assert.equal(remote.requests.length, 1);

	const payment = remote.signal();
	await relay(payment);
	await eventually(() => canWrite(first));
	const manage = await request(first, "billing/manage", "POST", "{}");
	assert.equal(manage.status, 200);
	assert.deepEqual(await manage.json(), { url: "https://sandbox-customer-portal.paddle.com/" + config.PPT_PORTAL_ID });
	assert.equal(await canWrite(second), false);
	assert.equal((await write(second)).status, 403);
	assert.equal((await write(first)).status, 201);
	const snapshot = JSON.stringify({ requestId: id(), baseRevision: 0, title: "검증용 덱", files: [file, { ...file, path: "theme.css" }] });
	assert.equal((await request(first, "decks/demo/revisions", "POST", snapshot)).status, 201);

	// Pause all checkout admission and new R2 objects without disabling
	// the sync/read service or revocation webhook.
	await (await database()).prepare("UPDATE r2_budget SET cap_bytes=0 WHERE id=1").run();
	await mf.setOptions(options({ PPT_CHECKOUT_ENABLED: "false", PPT_PROMISED_BYTES_LIMIT: "0" }));
	assert.equal(await canWrite(first), true); // entitlement is intact, independent of the R2 circuit breaker
	assert.equal((await request(second, "billing/checkout", "POST", JSON.stringify({ tier: "10gb" }))).status, 409);
	const unavailable = await request(first, "blobs/" + createHash("sha256").update("new").digest("hex"), "PUT", "new");
	assert.equal(unavailable.status, 503);
	assert.deepEqual(await unavailable.json(), { error: "unavailable" });
	assert.deepEqual((await (await request(first, "decks")).json()).decks.map(x => x.deckId), ["demo"]);
	assert.equal((await request(first, "decks/demo/revisions/1")).status, 200);
	assert.equal(await (await request(first, path)).text(), "{}");
	assert.equal((await request(second, path)).status, 404);

	await mf.setOptions(options());
	await (await database()).prepare("UPDATE accounts SET used_bytes=? WHERE account_id=?").bind(10_000_000_001, first).run();
	remote.renew(config.PPT_PRICE_10GB);
	await relay(remote.signal("subscription.updated", {id: remote.sub}));
	await eventually(async () => (await (await request(first, "session")).json()).quotaBytes === 10_000_000_000);
	assert.equal(await canWrite(first), false);
	assert.equal((await write(first)).status, 413);
	assert.deepEqual(await offered(second), ["10gb", "50gb"]);
	assert.equal(await (await request(first, path)).text(), "{}");
	remote.changes = [{ status: "approved", transaction_id: remote.history[0].id, action: "refund" }];
	await relay(remote.signal("adjustment.updated", { subscription_id: remote.sub, transaction_id: remote.history[0].id }));
	await relay(payment);
	await eventually(async () => (await (await request(first, "session")).json()).quotaBytes === 0);
	assert.equal(await canWrite(first), false);
	assert.equal((await write(first)).status, 403);
	assert.equal((await request(first, "decks/demo/revisions/1")).status, 200);
	assert.equal(await (await request(first, path)).text(), "{}");
	assert.equal((await request(second, path)).status, 404);
});

test("authenticated desktop close is a server-confirmed draft cancellation, not a paid grant or a replay", async t => {
	const { config, first, second, remote, request, relay, write, mf, options } = await integrated(t);
	await mf.setOptions(options({ PPT_ADMISSION_MODE: "metered", PPT_PROMISED_BYTES_LIMIT: "0" }));
	const post = (name, args, account = first, headers) => request(account, "billing/" + name, "POST", JSON.stringify(args), headers);
	const session = async (account = first) => (await request(account, "session")).json();
	const open = options => post("checkout", { tier: "50gb", ...options });
	assert.deepEqual((await session()).billing.availableTiers, ["10gb", "50gb", "100gb"]);
	const initial = await open({ closeOnExit: true });
	assert.equal(initial.status, 200);
	assert.equal(initial.headers.get("cache-control"), "private, no-store");
	const checkout = await initial.json();
	assert.match(checkout.closeToken, /^[0-9a-f]{64}$/);
	assert.equal(checkout.url, "https://decko.party/checkout/?_ptxn=" + remote.txn);
	const firstDraft = (await session()).billing;
	assert.equal(firstDraft.pendingTier, "50gb");
	assert.equal(firstDraft.pendingUntil, undefined);
	assert.equal(JSON.stringify(firstDraft).includes(checkout.closeToken), false);
	assert.equal((await post("discard-draft", { closeToken: checkout.closeToken }, second)).status, 409);
	assert.equal((await post("discard-draft", { closeToken: checkout.closeToken }, first, { Origin: "https://decko.party" })).status, 401);
	assert.equal((await post("discard-draft", { closeToken: checkout.closeToken }, second, { "x-decko-account": first })).status, 403);
	assert.equal((await post("discard-draft", { closeToken: checkout.closeToken, accountId: first })).status, 400);
	assert.equal((await post("checkout", { tier: "50gb", closeOnExit: true, txn: remote.txn })).status, 400);
	assert.deepEqual(await (await open({ closeOnExit: false })).json(), { url: checkout.url });
	assert.equal((await post("discard-draft", { closeToken: checkout.closeToken })).status, 409);

	const { closeToken } = await (await open({ closeOnExit: true })).json();
	const entered = Promise.withResolvers(), release = Promise.withResolvers();
	remote.onCancel = async () => {
		entered.resolve();
		await release.promise;
		remote.first.status = "canceled";
		return remote.first;
	};
	const clearing = post("discard-draft", { closeToken });
	try {
		await entered.promise;
		const s = await session();
		assert.equal(s.quotaBytes, 0);
		assert.equal(s.billing.checkoutChecking, true);
		assert.equal(s.billing.checkoutEnabled, false);
		assert.deepEqual(s.billing.availableTiers, []);
		const verify = await post("discard-draft", { closeToken });
		assert.equal(verify.status, 202);
		assert.deepEqual(await verify.json(), { pending: true });
		const blocked = await post("checkout", { tier: "100gb", closeOnExit: true });
		assert.equal(blocked.status, 409);
		assert.deepEqual(await blocked.json(), { error: "billing_pending" });
		assert.equal((await write(first)).status, 403);
	} finally { release.resolve(); }
	const canceled = await clearing;
	assert.equal(canceled.status, 200);
	assert.deepEqual(await canceled.json(), { discarded: true });
	assert.deepEqual((await session()).billing.availableTiers, ["10gb", "50gb", "100gb"]);
	assert.equal((await session()).billing.checkoutChecking, undefined);
	assert.equal((await post("discard-draft", { closeToken })).status, 200);
	assert.equal(remote.calls.filter(c => c.startsWith("PATCH ")).length, 1);
	assert.equal(remote.requests.length, 1);

	const next = await (await post("checkout", { tier: "100gb", closeOnExit: true })).json();
	assert.notEqual(next.url, checkout.url);
	assert.equal((await post("discard-draft", { closeToken })).status, 409);
	remote.first.status = "paid";
	const pending = await post("discard-draft", { closeToken: next.closeToken });
	assert.equal(pending.status, 202);
	assert.deepEqual(await pending.json(), { pending: true });
	assert.equal((await session()).billing.checkoutChecking, true);
	assert.equal((await write(first)).status, 403);
	remote.pay();
	await relay(remote.signal());
	await eventually(async () => (await session()).billing.tier === "100gb");
	const active = await session();
	assert.equal(active.quotaBytes, 100_000_000_000);
	assert.equal(active.billing.checkoutChecking, undefined);
	assert.equal(active.billing.pendingTier, undefined);
	assert.equal(active.billing.paidUntil, remote.subscription.current_billing_period.ends_at);
	assert.equal((await write(first)).status, 201);
	assert.equal((await write(second)).status, 403);
	assert.equal((await post("discard-draft", { closeToken: next.closeToken })).status, 409);
	assert.equal(remote.calls.filter(c => c.startsWith("PATCH ")).length, 1);
	assert.equal(remote.requests.length, 2);
	assert.equal((await session(second)).quotaBytes, 0);
	assert.ok(config.PPT_PRICE_100GB);
});

test("both Workers retain the original paid quota through a no-charge upgrade until the same-subscription renewal is verified", async t => {
	const { first, second, config, remote, request, relay, mf, options, database, write } = await integrated(t);
	await mf.setOptions(options({ PPT_ADMISSION_MODE: "metered", PPT_UPGRADES_ENABLED: "renewal" }));
	const body = (account, path, data, headers) =>
		request(account, "billing/" + path, "POST", JSON.stringify(data), headers);
	const session = async account => (await request(account, "session")).json();
	assert.equal((await body(first, "checkout", { tier: "10gb" })).status, 200);
	remote.pay();
	await relay(remote.signal());
	await eventually(async () => (await session(first)).quotaBytes === 10e9);
	assert.equal((await write(first)).status, 201);
	await (await database()).prepare("UPDATE accounts SET used_bytes=? WHERE account_id=?").bind(11e9, first).run();
	assert.equal((await session(first)).canWrite, false);
	const preview = await body(first, "upgrade-preview", { tier: "50gb" });
	assert.equal(preview.status, 200);
	const { quoteId, mode, nowKrw, nextKrw, nextBilledAt } = await preview.json();
	assert.deepEqual({ mode, nowKrw, nextKrw, nextBilledAt }, {
		mode: "next-renewal", nowKrw: 0, nextKrw: 5900, nextBilledAt: remote.subscription.next_billed_at,
	});
	assert.equal((await body(second, "upgrade", { tier: "50gb", quoteId })).status, 409);
	assert.equal((await body(first, "upgrade", { tier: "50gb", quoteId }, { "x-decko-account": second })).status, 403);
	const res = await body(first, "upgrade", { tier: "50gb", quoteId });
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { pending: true });
	await eventually(async () => (await session(first)).billing.upgradeScheduled?.tier === "50gb");
	assert.equal((await session(first)).quotaBytes, 10e9);
	assert.equal((await session(first)).canWrite, false);
	assert.equal((await session(second)).quotaBytes, 0);
	const reentry = await body(first, "upgrade", { tier: "50gb", quoteId });
	assert.equal(reentry.status, 409);
	assert.equal(remote.updates.length, 1);
	assert.equal(remote.history.length, 0);

	const start = Date.now() - 1_000, end = start + 30 * 86400000;
	const ledger = await testLedger(mf);
	assert.equal(await ledger.testRenewal(remote.sub, start, end), 1);
	const renewal = remote.renew(config.PPT_PRICE_50GB, { starts_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString() });
	const signal = remote.signal("transaction.completed", { id: renewal.id, subscription_id: remote.sub });
	await relay(signal);
	await relay(signal);
	await eventually(async () => (await session(first)).quotaBytes === 50e9);
	assert.equal((await session(first)).canWrite, true);
	assert.equal((await session(second)).quotaBytes, 0);
	assert.equal(remote.requests.length, 1);
	assert.equal(remote.updates.length, 1);
});
