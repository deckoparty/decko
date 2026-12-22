import { createHmac, randomBytes } from "node:crypto";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

export const id = () => randomBytes(32).toString("hex");
export const base = "https://entitlements.internal/v1/decko_ppt/";
export const iso = delta => new Date(Date.now() + delta).toISOString();
export const priceId = "pri_" + "a".repeat(26);
export const settings = () => ({
	PPT_BILLING_ENV: "sandbox", PPT_PRODUCT_ID: "pro_" + "a".repeat(26),
	PPT_PRICE_10GB: priceId, PPT_PRICE_50GB: "pri_" + "b".repeat(26), PPT_PRICE_100GB: "pri_" + "c".repeat(26),
	PPT_SUBJECT_PEPPER: id(), PPT_RECEIPT_SECRET: id(),
});
export const enroll = (subscriptionId, accountId) => ({
	product: "decko_ppt", sku: priceId, eventId: id(), kind: "enroll", subscriptionId, accountId,
});
export const paid = (subscriptionId, revision = 1) => ({
	product: "decko_ppt", sku: priceId, eventId: id(), kind: "paid", subscriptionId, revision,
	startsAt: iso(-60_000), expiresAt: iso(86_400_000), amount: 2900, currency: "KRW",
});
export const stop = (subscriptionId, revision, kind = "refunded") => ({
	product: "decko_ppt", sku: priceId, eventId: id(), kind, subscriptionId, revision,
});

export function signed(data, config, options = {}) {
	const stamp = options.timestamp ?? Math.floor(Date.now() / 1000);
	const raw = typeof data === "string" ? data : JSON.stringify(data);
	const key = Buffer.from(config.PPT_RECEIPT_SECRET ?? id(), "hex");
	const signature = createHmac("sha256", key)
		.update("decko_ppt:receipt:v1:" + config.PPT_BILLING_ENV + ":" + stamp + ":" + raw).digest("hex");
	return {
		method: "POST",
		headers: {
			"x-decko-signature": signature, "x-decko-timestamp": String(stamp),
			"content-type": "application/json", ...options.headers,
		},
		body: options.body ?? raw,
	};
}

// Compiled only into a local Miniflare fixture. Advance one reconciliation,
// quote or draft deadline without changing production clocks or signatures.
const aging = `
import { PptSubscriptions as Base } from "./src/index.ts";
import { draftLifetime } from "./src/paddle.ts";
export * from "./src/index.ts";
export { default } from "./src/index.ts";
export class PptSubscriptions extends Base {
	expirePresenter(txn) {
		return this.ctx.storage.sql.exec("UPDATE checkout_presenters_v1 SET expires=0 WHERE txn=?", txn).rowsWritten;
	}
	testRenewal(sub, at, nextEnds) {
		return this.ctx.storage.sql.exec(\`UPDATE renewal_changes_v1 SET ends=?, nextEnds=?
			WHERE orderId=(SELECT id FROM orders WHERE sub=?)\`, at, nextEnds, sub).rowsWritten;
	}
	expireQuote(token) {
		return this.ctx.storage.sql.exec("UPDATE renewal_quotes_v1 SET expires=0 WHERE token=?", token).rowsWritten;
	}
	recheck(transaction) {
		this.ctx.storage.sql.exec("UPDATE orders SET due=0 WHERE txn=? OR sub=?", transaction, transaction);
		return this.sweep();
	}
	agePending(txn) {
		const write = this.ctx.storage.sql.exec(
			"UPDATE orders SET created=?,due=0 WHERE txn=? AND state IN ('pending','suspended','processing','discard-checking','discarding','payment-seen') RETURNING id",
			Date.now() - draftLifetime - 1, txn);
		return write.toArray().length;
	}
}
`;
export async function testLedger(mf) {
	const ledger = await mf.getDurableObjectNamespace("PPT_SUBSCRIPTIONS", "decko-ppt-entitlements");
	return ledger.getByName("decko_ppt:v1:sandbox");
}
export async function agePending(mf, txn) {
	if (await (await testLedger(mf)).agePending(txn) !== 1) throw Error("expected one unresolved checkout");
}

export async function entitlementWorker(config, { agingFixture = false } = {}) {
	const { outputFiles } = await build({
		...(agingFixture ? { stdin: { contents: aging, resolveDir: process.cwd(), loader: "ts" } }
			: { entryPoints: ["src/index.ts"] }),
		bundle: true, write: false, format: "esm", external: ["cloudflare:workers"],
	});
	return {
		name: "decko-ppt-entitlements", compatibilityDate: "2026-12-07", modules: true,
		script: outputFiles[0].text, bindings: config,
		durableObjects: { PPT_SUBSCRIPTIONS: { className: "PptSubscriptions", useSQLite: true } },
		outboundService: () => { throw Error("외부 통신 금지"); },
	};
}

// GET과 POST를 서로 다른 서비스 바인딩에 보낸다. 모의 호출기는 제품 코드나 배포 설정에 포함하지 않는다.
export const harness = {
	name: "caller", compatibilityDate: "2026-12-07", modules: true,
	serviceBindings: {
		READER: { name: "decko-ppt-entitlements", entrypoint: "EntitlementReader" },
		WRITER: { name: "decko-ppt-entitlements", entrypoint: "BillingReceipts" },
		BILLING: { name: "decko-ppt-entitlements", entrypoint: "PptBilling" },
		PROOF: { name: "decko-ppt-entitlements", entrypoint: "BillingGateway" },
		REVENUE: { name: "decko-ppt-entitlements", entrypoint: "PptRevenueReader" },
		OFFICE_READ: { name: "decko-ppt-entitlements", entrypoint: "PptSubscriptionReader" },
		OFFICE_WRITE: { name: "decko-ppt-entitlements", entrypoint: "PptSubscriptionIssuer" },
		VOUCHER_REDEEM: { name: "decko-ppt-entitlements", entrypoint: "PptVoucherRedeemer" },
	},
	script: `export default { fetch(request, env) {
		if (request.headers.get("x-fixture") === "billing") return env.BILLING.fetch(request);
		if (request.headers.get("x-fixture") === "verify") return env.PROOF.fetch(request);
		if (request.headers.get("x-fixture") === "revenue") return env.REVENUE.fetch(request);
		if (request.headers.get("x-fixture") === "office-read") return env.OFFICE_READ.fetch(request);
		if (request.headers.get("x-fixture") === "office-write") return env.OFFICE_WRITE.fetch(request);
		if (request.headers.get("x-fixture") === "voucher-redeem") return env.VOUCHER_REDEEM.fetch(request);
		return request.headers.get("x-fixture") === "reader" ? env.READER.fetch(request) : env.WRITER.fetch(request);
	} }`,
};

export async function local(t, config = settings(), outbound, options_) {
	const worker = await entitlementWorker(config, options_);
	if (outbound) worker.outboundService = outbound;
	const options = bindings => convertV4MiniflareOptions({
		host: "127.0.0.1", cf: false, workers: [{ ...worker, bindings }, harness],
	});
	const mf = new Miniflare(options(config));
	t.after(() => mf.dispose());
	const client = { fetch: async (...args) => (await mf.getWorker("caller")).fetch(...args) };
	const reload = async changes => mf.setOptions(options({ ...config, ...changes }));
	const read = (account, options = {}) =>
		client.fetch(base + account, { ...options, headers: { ...options.headers, "x-fixture": "reader" } });
	const apply = (data, options) => client.fetch(base + "receipts", signed(data, config, options));
	const state = async account => (await read(account)).json();
	return { mf, read, apply, state, client, config, reload };
}
