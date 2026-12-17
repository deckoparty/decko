import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import { endpoint, hexId, product, receive, subject, type Verified } from "./receipts";

import { catalog, provider, type Config } from "./catalog";
import { webhook, type Event } from "./paddle";
import { Orders, type Discard, type Proof } from "./orders";
import { RevenueJournal, revenueConfig, revenueEndpoint, type RevenueEnv, type Signal } from "./revenue";

interface Env extends Config, RevenueEnv {
	PPT_SUBSCRIPTIONS: DurableObjectNamespace<PptSubscriptions>;
}

function response(code: number, body?: unknown) {
	const headers = { "Cache-Control": "no-store" };
	return body ? Response.json(body, { status: code, headers }) : new Response(null, { status: code, headers });
}

// 도메인이나 미리보기 주소가 실수로 연결되어도 외부 요청에는 어떤 기능도 노출하지 않는다.
export default {
	fetch: () => response(404),
	async scheduled(_event: ScheduledController, env: Env) {
		if (provider(env)) await settings(env)?.ledger.sweep();
		if (revenueConfig(env)) await settings(env)?.ledger.sweepRevenue();
	},
};

function settings(env: Env) {
	const products = catalog(env);
	const { PPT_SUBJECT_PEPPER: pepper, PPT_RECEIPT_SECRET: key } = env;
	if (!products || !pepper || !hexId.test(pepper) || !env.PPT_SUBSCRIPTIONS) return null;
	const mock = products.mode === "sandbox" && !env.PPT_PADDLE_API_KEY;
	if (mock && (!key || !hexId.test(key) || key === pepper)) return null;
	const name = product + ":v1:" + (mock ? "isolated-fixture" : products.mode);
	return { ...products, pepper, key, ledger: env.PPT_SUBSCRIPTIONS.getByName(name) };
}

// 동기화 서버에는 이 읽기 전용 진입점만 연결한다. 계정 ID는 검증된 세션에서 서버가 계산한다.
export class EntitlementReader extends WorkerEntrypoint<Env> {
	async fetch(request: Request) {
		const accountId = request.url.slice(endpoint.length);
		if (request.method !== "GET" || !request.url.startsWith(endpoint) || !hexId.test(accountId)) return response(404);
		try {
			const cfg = settings(this.env);
			if (!cfg) return response(503);
			const state = await cfg.ledger.read(await subject(accountId, cfg.pepper));
			return response(200, { accountId, product, ...state });
		} catch {
			return response(503);
		}
	}
}

// 결제 검증 서버만 연결한다. 서비스 바인딩과 별개로 발급자의 서명도 확인한다.
export class BillingReceipts extends WorkerEntrypoint<Env> {
	async fetch(request: Request) {
		if (request.method !== "POST" || request.url !== endpoint + "receipts") return response(404);
		try {
			const cfg = settings(this.env);
			// 격리된 샌드박스의 서명 계약 테스트 전용이다. Paddle 연결 환경에서는 우회 경로가 없다.
			if (!cfg?.key || cfg.mode !== "sandbox" || this.env.PPT_PADDLE_API_KEY) return response(503);
			const value = await receive(request, cfg.mode, cfg.prices, cfg.key, cfg.pepper);
			return response(typeof value === "number" ? value : await cfg.ledger.apply(value));
		} catch {
			return response(503);
		}
	}
}

const billing = "https://billing.internal/v1/";

function canonicalDate(value: string) {
	const instant = Date.parse(value);
	return value.length === 24 && Number.isFinite(instant) && new Date(instant).toISOString() === value;
}

async function readObject(request: Request) {
	const body = await request.text();
	if (body.length > 2048) return null;
	try {
		const value: unknown = JSON.parse(body);
		return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
	} catch { return null; }
}

// 구매, 구독 관리, 계정 삭제는 인증·계정 고정을 마친 동기화 서버만 호출할 수 있다.
export class PptBilling extends WorkerEntrypoint<Env> {
	async fetch(request: Request) {
		const action = request.url.slice(billing.length);
		if (request.method !== "POST" || !request.url.startsWith(billing)
			|| !["webhook", "checkout", "manage", "erase", "can-erase", "discard-draft", "upgrade-preview", "upgrade"].includes(action)) return response(404);
		try {
			const cfg = settings(this.env);
			if (!cfg) return response(503);
			if (action === "webhook") {
				const paddle = provider(this.env);
				if (!paddle) return response(503);
				const event = await webhook(request, paddle);
				if (typeof event === "number") return response(event);
				// 먼저 내구성 있게 접수한다. 백그라운드 대조가 실패해도 예약 실행이 재시도한다.
				if (await cfg.ledger.queue(event)) this.ctx.waitUntil(cfg.ledger.sweep());
				if (revenueConfig(this.env)) {
					if (event.revenue && await cfg.ledger.queueRevenue(event.revenue))
						this.ctx.waitUntil(cfg.ledger.sweepRevenue());
					else if (!event.revenue && event.revenueRelevant)
						await cfg.ledger.invalidateRevenue(event.transaction, event.subscription);
				}
				return response(200);
			}
			const data = await readObject(request);
			if (!data || typeof data.accountId !== "string" || !hexId.test(data.accountId)) return response(400);
			const count = Object.keys(data).length;
			const owner = await subject(data.accountId, cfg.pepper);
			if (action === "discard-draft") {
				const { closeToken, tier, pendingUntil } = data;
				const proof = count === 2 && typeof closeToken === "string" && hexId.test(closeToken) ? { closeToken }
					: count === 3 && typeof tier === "string" && typeof pendingUntil === "string" && canonicalDate(pendingUntil)
						? { tier, pendingUntil } : null;
				if (!proof) return response(400);
				const code = await cfg.ledger.discard(owner, proof);
				if (code === 202) {
					this.ctx.waitUntil(cfg.ledger.sweep());
					return response(202, { pending: true });
				}
				return code === 200 ? response(200, { discarded: true }) : response(code, { error: "billing_unavailable" });
			}
			if (action === "upgrade-preview" || action === "upgrade") {
				if (typeof data.tier !== "string" || (action === "upgrade" ? count !== 3 || typeof data.quoteId !== "string" || !hexId.test(data.quoteId) : count !== 2)) return response(400);
				const result = await cfg.ledger.upgrade(owner, data.tier as string, action === "upgrade" ? data.quoteId as string : null);
				if (typeof result === "object") return response(200, result);
				if (typeof result === "string") return response(409, { error: result });
				if (result === 200) {
					this.ctx.waitUntil(cfg.ledger.sweep());
					return response(200, { pending: true });
				}
				return response(result, { error: "billing_unavailable" });
			}
			if (action === "checkout" ? typeof data.tier !== "string" || (count !== 2 &&
				(count !== 3 || typeof data.closeOnExit !== "boolean")) : count !== 1) return response(400);
			if (action === "can-erase") return response(await cfg.ledger.canErase(owner));
			if (action === "erase") return response(await cfg.ledger.erase(owner));
			const result = await cfg.ledger.action(owner, action === "checkout" ? data.tier as string : null, data.closeOnExit === true);
			if (typeof result === "object") return response(200, result);
			if (result === "billing_pending") return response(409, { error: result });
			return response(result, { error: "billing_unavailable" });
		} catch { return response(503); }
	}
}

// 결제 화면에는 일치 여부와 신규 주문의 공개 요금만 보낸다. 계정·구독 내역·결제 키는 보내지 않는다.
export class BillingGateway extends WorkerEntrypoint<Env> {
	async fetch(request: Request) {
		if (request.method !== "POST" || request.url !== billing + "verify") return response(404);
		try {
			const cfg = settings(this.env);
			if (!cfg) return response(503);
			const proof = await readObject(request);
			if (!proof || Object.keys(proof).some(k => !["transactionId", "priceId", "subscriptionId", "orderId"].includes(k))) return response(403);
			const code = await cfg.ledger.verify(proof as Proof);
			return code === 200 ? response(200, { verified: true }) : response(code);
		} catch { return response(503); }
	}
}

// No public routes, subjects, transaction identifiers or requested periods.
export class PptRevenueReader extends WorkerEntrypoint<Env> {
	async fetch(request: Request) {
		if (request.method !== "GET" || request.url !== revenueEndpoint || request.body ||
			["authorization", "cookie", "origin"].some(header => request.headers.has(header))) return response(404);
		try {
			if (!revenueConfig(this.env)) return response(503);
			const result = await settings(this.env)?.ledger.readRevenue();
			return result ? response(200, result) : response(503);
		} catch { return response(503); }
	}
}

type Binding = { owner: string | null; sku: string; revision: number; ends: number };

// 계정·구독·이벤트를 분할하면 한 영수증이 두 계정에 등록될 수 있어 한 SQLite 트랜잭션에서 처리한다.
export class PptSubscriptions extends DurableObject<Env> {
	private sql = this.ctx.storage.sql;
	private orders = new Orders(this.ctx.storage, this.env);
	private revenue?: RevenueJournal;
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.sql.exec(`
			CREATE TABLE IF NOT EXISTS subscriptions(
				id TEXT PRIMARY KEY, owner TEXT, sku TEXT NOT NULL, revision INTEGER NOT NULL, ends INTEGER NOT NULL
			) WITHOUT ROWID;
			CREATE INDEX IF NOT EXISTS by_owner ON subscriptions(owner, sku, ends);
			CREATE TABLE IF NOT EXISTS received(event TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, result INTEGER NOT NULL) WITHOUT ROWID;
			CREATE TABLE IF NOT EXISTS erased(owner TEXT PRIMARY KEY) WITHOUT ROWID;
		`);
	}

	read(owner: string) { return this.orders.read(owner); }
	action(owner: string, tier: string | null, closeOnExit: boolean) { return this.orders.action(owner, tier, closeOnExit); }
	discard(owner: string, proof: Discard) { return this.orders.discard(owner, proof); }
	upgrade(owner: string, tier: string, quoteId: string | null) { return this.orders.upgrade(owner, tier, quoteId); }
	canErase(owner: string) { return this.orders.canErase(owner); }
	erase(owner: string) { return this.orders.erase(owner); }
	verify(proof: Proof) { return this.orders.verify(proof); }
	queue(event: Event) { return this.orders.queue(event); }
	sweep() { return this.orders.sweep(); }
	queueRevenue(signal: Signal) {
		const config = revenueConfig(this.env);
		return config ? (this.revenue ??= new RevenueJournal(this.ctx.storage)).enqueue(signal, config) : false;
	}
	invalidateRevenue(transaction: string, subscription: string) {
		const config = revenueConfig(this.env);
		if (config) (this.revenue ??= new RevenueJournal(this.ctx.storage)).invalidate(transaction, subscription, config);
	}

	async sweepRevenue() {
		const config = revenueConfig(this.env);
		if (config) await (this.revenue ??= new RevenueJournal(this.ctx.storage)).sweep(config);
	}
	readRevenue() {
		const config = revenueConfig(this.env);
		return config ? (this.revenue ??= new RevenueJournal(this.ctx.storage)).read(config) : null;
	}

	apply({ sku, event, fingerprint, receipt: r }: Verified) {
		return this.ctx.storage.transactionSync(() => {
			const [old] = this.sql.exec<{ fingerprint: string; result: number }>(
				"SELECT fingerprint, result FROM received WHERE event=?", event,
			).toArray();
			if (old) return old.fingerprint === fingerprint ? old.result : 409;
			let result = 204;

			if (r.kind === "erase") {
				// 계정과 구독의 연결은 없애되 늦게 도착한 결제가 삭제된 계정을 되살리지 못하게 한다.
				this.sql.exec("INSERT OR IGNORE INTO erased VALUES (?)", r.account);
				this.sql.exec("UPDATE subscriptions SET owner=NULL, ends=0 WHERE owner=?", r.account);
			} else {
				const [existing] = this.sql.exec<Binding>(
					"SELECT owner,sku,revision,ends FROM subscriptions WHERE id=?", r.subscription,
				).toArray();
				if (r.kind === "enroll") {
					if (this.sql.exec("SELECT 1 FROM erased WHERE owner=?", r.account).toArray().length) return 409;
					if (existing && (existing.owner !== r.account || existing.sku !== sku)) return 409;
					if (!existing) this.sql.exec("INSERT INTO subscriptions VALUES (?,?,?,0,0)", r.subscription, r.account, sku);
				} else if (r.kind === "state") {
					// 등록 전 영수증은 재전송 가능해야 하므로 처리 완료로 기록하지 않는다.
					if (!existing) return 409;
					if (existing.owner !== null && r.revision > existing.revision) {
						this.sql.exec("UPDATE subscriptions SET revision=?,ends=?,sku=? WHERE id=?", r.revision, r.ends, sku, r.subscription);
					} else if (existing.owner !== null && r.revision === existing.revision && (existing.ends !== r.ends || existing.sku !== sku)) {
						// 같은 순번의 모순된 상태는 도착 순서에 관계없이 정지한다. 더 높은 순번으로만 복구한다.
						this.sql.exec("UPDATE subscriptions SET ends=0 WHERE id=?", r.subscription);
						result = 409;
					}
				}
			}
			this.sql.exec("INSERT INTO received VALUES (?,?,?)", event, fingerprint, result);
			return result;
		});
	}
}
