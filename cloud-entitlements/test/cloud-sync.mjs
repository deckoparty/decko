// 두 Worker와 D1, R2, SQLite를 함께 실행한다. 외부 로그인·결제 서비스만 대역이다.
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { agePending, entitlementWorker, harness, id } from "./local.mjs";
import { eventually, paddle } from "./provider.mjs";

test("마지막 자리를 잡은 만료 주문의 실제 결제를 인정하고, 구매·저장 중지와 환불에도 덱을 내보낸다", async t => {
	const folder = resolve(process.env.SYNC_PATH || "../cloud-sync");
	const remote = paddle();
	remote.config.PPT_PROMISED_BYTES_LIMIT = "100000000000";
	const config = remote.config;
	const service = await entitlementWorker(config, { agingFixture: true });
	service.outboundService = remote.outbound;
	const { outputFiles } = await build({
		entryPoints: [resolve(folder, "src/index.ts")], bundle: true, write: false,
		format: "esm", external: ["cloudflare:workers"],
	});
	const first = id(), second = id();
	const sessions = new Map([[first, "Bearer ppt.aa." + id()], [second, "Bearer ppt.bb." + id()]]);
	const options = changes => convertV4MiniflareOptions({
		host: "127.0.0.1", cf: false, workers: [{
			name: "sync", compatibilityDate: "2026-12-07", modules: true, script: outputFiles[0].text,
			d1Databases: ["DB"], r2Buckets: ["BLOBS"], bindings: { SYNC_ENABLED: "true", BILLING_ENABLED: "true", PPT_BILLING_ENV: "sandbox" },
			outboundService: () => { throw Error("외부 통신 금지"); },
			serviceBindings: {
				IDENTITY: async req => {
					const token = req.headers.get("authorization");
					const account = [...sessions.keys()].find(a => sessions.get(a) === token);
					return account && req.url === "https://land.decko.party/auth/ppt/me"
						? Response.json({ account }) : new Response(null, { status: 401 });
				},
				ENTITLEMENTS: harness.serviceBindings.READER, BILLING: harness.serviceBindings.BILLING,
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
	const request = (account, path, method = "GET", body) => mf.dispatchFetch("https://sync.decko.party/v1/" + path, {
		method, body, headers: { authorization: sessions.get(account), "x-decko-account": account, "x-pro": "true" },
	});
	const canWrite = async account => (await (await request(account, "session")).json()).canWrite;
	const file = { path: "deck.json", sha256: createHash("sha256").update("{}").digest("hex"), size: 2 };
	const path = "blobs/" + file.sha256;
	const write = account => request(account, path, "PUT", "{}");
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
