import { catalog, paddleId, provider, type Config, type Provider } from "./catalog";
import {
	checkoutUrl, createCheckout, draftLifetime, maintenance, randomOrder, reconcile, validateCatalog,
	type Event, type Order, type Snapshot,
} from "./paddle";
import { hexId } from "./receipts";

const min = 60_000;
export type Proof = { transactionId: string; priceId: string; subscriptionId: string | null; orderId: string | null };

// 외부 요청이 중첩돼도 주문 생성은 한 번만 실행한다. 외부 조회 결과는 세대가 같을 때만 반영한다.
export class Orders {
	private sql: SqlStorage;
	constructor(private storage: DurableObjectStorage, private env: Config) {
		this.sql = storage.sql;
		this.sql.exec(`
			CREATE TABLE IF NOT EXISTS orders (
				id TEXT PRIMARY KEY, owner TEXT, price TEXT NOT NULL, txn TEXT UNIQUE, sub TEXT UNIQUE, customer TEXT,
				created INTEGER NOT NULL, currentPrice TEXT NOT NULL, state TEXT NOT NULL, generation INTEGER NOT NULL,
				due INTEGER NOT NULL
			) WITHOUT ROWID;
			CREATE UNIQUE INDEX IF NOT EXISTS purchase ON orders(owner) WHERE state!='canceled';
			CREATE INDEX IF NOT EXISTS reserved_plans ON orders(currentPrice) WHERE state!='canceled';
			CREATE INDEX IF NOT EXISTS next_check ON orders(due) WHERE state!='canceled';
			CREATE TABLE IF NOT EXISTS signals (event TEXT PRIMARY KEY) WITHOUT ROWID;
		`);
	}

	private erased(owner: string) {
		return this.sql.exec("SELECT 1 FROM erased WHERE owner=?", owner).toArray().length > 0;
	}
	private current(owner: string) {
		return this.sql.exec<Order>("SELECT * FROM orders WHERE owner=? AND state!='canceled'", owner).toArray()[0];
	}

	// 주문 자체가 약속 용량의 예약이다. 생성 중·통신 결과 불명·정지·미납도 취소가 확인되기 전에는 남긴다.
	// 설정 변경으로 모르는 가격이 생기거나 총 약속이 한도를 넘으면 신규 판매만 닫는다.
	private available(cfg: Provider, existing?: Order) {
		const raw = this.env.PPT_PROMISED_BYTES_LIMIT;
		if (!cfg.enabled || !raw || !/^[1-9][0-9]{0,15}$/.test(raw)) return [];
		let left = Number(raw);
		if (!Number.isSafeInteger(left)) return [];
		const usage = this.sql.exec<{sku: string; n: number}>(`
			SELECT currentPrice AS sku, COUNT(*) AS n FROM orders WHERE state!='canceled' GROUP BY currentPrice
		`);
		for (const { sku, n } of usage) {
			const plan = cfg.prices.find(p => p.sku === sku);
			if (!plan || n > Math.floor(left / plan.quotaBytes)) return [];
			left -= n * plan.quotaBytes;
		}
		if (existing) {
			// 미결제 주문을 다시 열 때 이미 잡은 용량을 이중으로 청구하지 않는다.
			if (existing.state !== "pending" || !existing.txn || existing.created + draftLifetime <= Date.now()) return [];
			return cfg.prices.filter(p => p.sku === existing.price).map(p => p.tier);
		}
		return cfg.prices.filter(p => p.quotaBytes <= left).map(p => p.tier);
	}

	read(owner: string) {
		const prices = catalog(this.env)!.prices;
		const cfg = provider(this.env);
		const order = this.current(owner);
		const grants = this.sql.exec<{sku: string; ends: number}>(
			"SELECT sku, MAX(ends) AS ends FROM subscriptions WHERE owner=? AND ends>? GROUP BY sku", owner, Date.now(),
		).toArray();
		const price = prices.filter(p => grants.some(g => g.sku === p.sku)).at(-1);
		const ends = grants.find(g => g.sku === price?.sku)?.ends;
		const availableTiers = cfg && !ends && !this.erased(owner) && (!order || order.state === "pending")
			? this.available(cfg, order) : [];
		return {
			tier: price?.tier ?? null, quotaBytes: price?.quotaBytes ?? 0,
			status: ends ? "active" : "inactive", expiresAt: ends ? new Date(ends).toISOString() : null,
			checkoutEnabled: availableTiers.length > 0, availableTiers,
			manageEnabled: !!(cfg?.portal && order?.sub),
		};
	}

	canErase(owner: string) {
		return this.current(owner) || this.read(owner).status === "active" ? 409 : 200;
	}

	erase(owner: string) {
		// 계정 삭제가 유료 자동 갱신을 남기거나 결제 직전의 주문을 유실시키지 않게 한다.
		if (this.canErase(owner) !== 200) return 409;
		this.storage.transactionSync(() => {
			this.sql.exec("INSERT OR IGNORE INTO erased VALUES (?)", owner);
			this.sql.exec("UPDATE subscriptions SET owner=NULL, ends=0 WHERE owner=?", owner);
			this.sql.exec("UPDATE orders SET owner=NULL, customer=NULL WHERE owner=?", owner);
		});
		return 200;
	}

	async action(owner: string, tier: string | null) {
		const cfg = provider(this.env);
		if (!cfg) return 503;
		const existing = this.current(owner);
		if (tier === null) return existing?.sub && cfg.portal ? cfg.portal : 409;
		const price = cfg.prices.find(p => p.tier === tier);
		if (!price) return 422;
		const order = randomOrder(), now = Date.now();
		// 한 SQLite 트랜잭션에서 계정, 기존 예약, 전체 약속량을 확인하고 외부 통신보다 먼저 선점한다.
		const admitted = this.storage.transactionSync(() => {
			if (!this.read(owner).availableTiers.includes(price.tier)) return 409;
			if (existing) return existing.txn ? checkoutUrl(existing.txn) : 409;
			this.sql.exec("INSERT INTO orders(id,owner,price,currentPrice,created,state,generation,due) VALUES(?,?,?,?,?,'creating',0,?)",
				order, owner, price.sku, price.sku, now, now + min);
			return true;
		});
		if (admitted !== true) return admitted;
		try {
			if (!await validateCatalog(cfg, price)) return 503;
			// 타임아웃으로 검증 단계가 끝난 주문은 전송하지 않는다. 이 시점 이후의 실패는 생성 여부 불명이다.
			if (!this.sql.exec("UPDATE orders SET state='issuing' WHERE id=? AND state='creating'", order).rowsWritten)
				return 409;
			const txn = await createCheckout(cfg, price, order);
			const result = this.sql.exec("UPDATE orders SET txn=?,state='pending',due=? WHERE id=? AND state='issuing'",
				txn, Date.now() + 5 * min, order);
			return result.rowsWritten > 0 ? checkoutUrl(txn) : 409;
		} finally {
			// 생성 요청 전 가격 조회 실패만 즉시 해제한다. 전송 결과가 모호하면 재판매·재시도를 막는다.
			this.sql.exec("DELETE FROM orders WHERE id=? AND state='creating'", order);
		}
	}

	async verify(proof: Proof) {
		const cfg = provider(this.env);
		if (!cfg) return 503;
		const { transactionId: txn, priceId, subscriptionId: sub, orderId } = proof;
		const price = cfg.prices.find(p => p.sku === priceId);
		if (!paddleId(txn, "txn") || !price) return 403;
		if (sub === null && typeof orderId === "string" && hexId.test(orderId)) {
			const [match] = this.sql.exec<Order>("SELECT * FROM orders WHERE id=? AND txn=? AND price=? AND state='pending'",
				orderId, txn, priceId).toArray();
			return match && this.available(cfg, match).includes(price.tier) ? 200 : 403;
		}
		if (!paddleId(sub, "sub")) return 403;
		const order = this.sql.exec<Order>("SELECT * FROM orders WHERE sub=? AND currentPrice=? AND state!='canceled'", sub, priceId).toArray()[0];
		if (!order || (orderId != null && order.id !== orderId)) return 403;
		return await maintenance(cfg, txn, order, price) ? 200 : 403;
	}

	queue(event: Event) {
		const order = this.sql.exec<Order>("SELECT * FROM orders WHERE (txn=? OR sub=?) AND state!='canceled'",
			event.transaction, event.subscription).toArray()[0];
		if (!order) return false; // 같은 판매자 계정의 다른 제품과 미등록 거래
		return this.storage.transactionSync(() => {
			if (!this.sql.exec("INSERT OR IGNORE INTO signals VALUES(?)", event.id).rowsWritten) return false;
			this.sql.exec("UPDATE orders SET generation=generation+1,due=0 WHERE id=?", order.id);
			if (event.adverse && order.sub) this.sql.exec("UPDATE subscriptions SET ends=0 WHERE id=?", order.sub);
			return true;
		});
	}

	private materialize(order: Order, result: Snapshot) {
		// 연체나 미확정 변경만으로 기존 약속을 줄이지 않는다. 실제 갱신 결제는 신규 구매가 아니다.
		const sku = result.state === "active" && result.sku ? result.sku : order.currentPrice;
		const sub = result.sub ?? order.sub;
		const horizon = result.ends ?? 0;
		const due = result.state === "pending" ? Math.min(order.created + draftLifetime, Date.now() + 5 * min)
			: result.state === "active" ? Math.min(horizon, Date.now() + 6 * 60 * min) : Date.now() + 30 * min;
		this.storage.transactionSync(() => {
			if (!this.sql.exec(`UPDATE orders SET state=?,sub=?,customer=?,currentPrice=?,due=? WHERE id=?
				AND generation=? AND state!='canceled'`, result.state, sub, result.customer ?? order.customer, sku,
				Math.max(due, Date.now() + min), order.id, order.generation).rowsWritten) return;
			if (sub) this.sql.exec(`INSERT INTO subscriptions(id,owner,sku,revision,ends) VALUES (?,?,?,?,?)
				ON CONFLICT(id) DO UPDATE SET sku=excluded.sku,revision=excluded.revision,ends=excluded.ends
				WHERE subscriptions.owner=excluded.owner AND subscriptions.revision<excluded.revision`,
				sub, order.owner, sku, order.generation, horizon);
		});
	}

	async sweep() {
		const cfg = provider(this.env);
		if (!cfg) return;
		// 가격 검증 도중 중단된 주문만 정리한다. issuing은 응답이 없어도 Paddle 주문이 존재할 수 있다.
		this.sql.exec("DELETE FROM orders WHERE state='creating' AND due<?", Date.now());
		const batch = this.sql.exec<Order>(`SELECT * FROM orders WHERE state NOT IN ('canceled','creating','issuing')
			AND due<=? ORDER BY due LIMIT 6`, Date.now()).toArray();
		for (const order of batch) {
			order.generation++;
			if (!this.sql.exec("UPDATE orders SET generation=?,due=? WHERE id=? AND generation=? AND due<=?",
				order.generation, Date.now() + min, order.id, order.generation - 1, Date.now()).rowsWritten) continue;
			try {
				this.materialize(order, await reconcile(cfg, order));
			} catch {
				// 외부 응답이나 키를 기록하지 않는다. 일시 장애에는 예약된 재시도를 남기고 만료는 연장하지 않는다.
			}
		}
	}
}
