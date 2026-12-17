import { catalog, paddleId, provider, type Config, type Provider } from "./catalog";
import {
	checkoutUrl, createCheckout, discardDraft, draftLifetime, maintenance, randomOrder, reconcile, validateCatalog,
	type Event, type Order, type Snapshot,
} from "./paddle";
import { hexId } from "./receipts";

const min = 60_000, presenterLifetime = 10 * min;
type Presenter = { token: string; expires: number; claimed: number };
const deadline = (order: Order) => new Date(order.created + draftLifetime).toISOString();
type Checkout = { url: string; closeToken?: string };
export type Discard = { closeToken: string } | { tier: string; pendingUntil: string };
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
			CREATE INDEX IF NOT EXISTS order_versions ON orders(owner, created DESC);
			CREATE INDEX IF NOT EXISTS reserved_plans ON orders(currentPrice) WHERE state!='canceled';
			CREATE INDEX IF NOT EXISTS next_check ON orders(due) WHERE state!='canceled';
			CREATE TABLE IF NOT EXISTS signals (event TEXT PRIMARY KEY) WITHOUT ROWID;
			CREATE TABLE IF NOT EXISTS checkout_presenters_v1 (
				orderId TEXT PRIMARY KEY, txn TEXT NOT NULL, token TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL, claimed INTEGER NOT NULL
			) WITHOUT ROWID;
		`);
	}

	private erased(owner: string) {
		return this.sql.exec("SELECT 1 FROM erased WHERE owner=?", owner).toArray().length > 0;
	}
	private current(owner: string) {
		return this.sql.exec<Order>("SELECT * FROM orders WHERE owner=? AND state!='canceled'", owner).toArray()[0];
	}

	private latest(owner: string) {
		return this.sql.exec<Order>("SELECT * FROM orders WHERE owner=? ORDER BY created DESC LIMIT 1", owner).toArray()[0];
	}

	private presenter(order: Order) {
		return this.sql.exec<Presenter>("SELECT token,expires,claimed FROM checkout_presenters_v1 WHERE orderId=? AND txn=?",
			order.id, order.txn).toArray()[0];
	}

	// 주문 자체가 약속 용량의 예약이다. 결과 불명·정지·미납도 실제 취소가 확인되기 전에는 남긴다.
	private available(cfg: Provider, existing?: Order) {
		if (!cfg.enabled) return [];
		let offers = cfg.prices;
		if (existing) {
			if (existing.state !== "pending" || !existing.txn || existing.created + draftLifetime <= Date.now()) return [];
			offers = offers.filter(p => p.sku === existing.price);
		}
		// Keep the current production admission mode; a zero caps only capped mode.
		const mode = this.env.PPT_ADMISSION_MODE ?? "capped";
		if (mode === "metered") return offers.map(p => p.tier);
		const raw = this.env.PPT_PROMISED_BYTES_LIMIT;
		if (mode !== "capped" || !raw || !/^[1-9][0-9]{0,15}$/.test(raw)) return [];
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
		return (existing ? offers : offers.filter(p => p.quotaBytes <= left)).map(p => p.tier);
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
		const draft = !ends && order?.state === "pending" && order.txn && !order.sub && !order.customer
			? prices.find(p => p.sku === order.price) : null;
		const checkoutChecking = !ends && !!order && !order.sub &&
			(order.state !== "pending" || order.created + draftLifetime <= Date.now());
		const expires = draft && order ? this.presenter(order)?.expires ?? 0 : 0;
		return {
			...(draft && order ? { pendingTier: draft.tier, ...(expires <= Date.now() ? { pendingUntil: deadline(order) } : {}) } : {}),
			...(checkoutChecking ? { checkoutChecking: true } : {}),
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
			this.sql.exec("DELETE FROM checkout_presenters_v1 WHERE orderId IN (SELECT id FROM orders WHERE owner=?)", owner);
			this.sql.exec("UPDATE orders SET owner=NULL, customer=NULL WHERE owner=?", owner);
		});
		return 200;
	}

	// Called in the same SQLite transaction as issuing or reopening the order.
	// A native reopen replaces the previous capability; browser/legacy reopens
	// revoke it. No capability is emitted to the hosted checkout page.
	private present(orderId: string, txn: string, closeOnExit: boolean): Checkout {
		const url = checkoutUrl(txn);
		if (!closeOnExit) {
			this.sql.exec("DELETE FROM checkout_presenters_v1 WHERE orderId=?", orderId);
			return { url };
		}
		const closeToken = randomOrder();
		this.sql.exec(`INSERT INTO checkout_presenters_v1 VALUES(?,?,?,?,0)
			ON CONFLICT(orderId) DO UPDATE SET txn=excluded.txn, token=excluded.token, expires=excluded.expires, claimed=0`,
			orderId, txn, closeToken, Date.now() + presenterLifetime);
		return { url, closeToken };
	}

	async action(owner: string, tier: string | null, closeOnExit: boolean) {
		const cfg = provider(this.env);
		if (!cfg) return 503;
		const existing = this.current(owner);
		if (tier === null) return existing?.sub && cfg.portal ? { url: cfg.portal } : 409;
		const price = cfg.prices.find(p => p.tier === tier);
		if (!price) return 422;
		const order = randomOrder(), now = Date.now();
		// 한 SQLite 트랜잭션에서 계정, 기존 예약, 전체 약속량을 확인하고 외부 통신보다 먼저 선점한다.
		const admitted = this.storage.transactionSync(() => {
			const state = this.read(owner);
			if (state.checkoutChecking) return "billing_pending" as const;
			if (!state.availableTiers.includes(price.tier)) return 409;
			if (existing) return existing.txn ? this.present(existing.id, existing.txn, closeOnExit) : 409;
			// The deadline is also the legacy manual discard version. Never reuse
			// it for a new checkout, even when both issue in the same millisecond.
			const created = Math.max(now, (this.latest(owner)?.created ?? 0) + 1);
			this.sql.exec("INSERT INTO orders(id,owner,price,currentPrice,created,state,generation,due) VALUES(?,?,?,?,?,'creating',0,?)",
				order, owner, price.sku, price.sku, created, now + min);
			return true;
		});
		if (admitted !== true) return admitted;
		try {
			if (!await validateCatalog(cfg, price)) return 503;
			// 타임아웃으로 검증 단계가 끝난 주문은 전송하지 않는다. 이 시점 이후의 실패는 생성 여부 불명이다.
			if (!this.sql.exec("UPDATE orders SET state='issuing' WHERE id=? AND state='creating'", order).rowsWritten)
				return 409;
			const txn = await createCheckout(cfg, price, order);
			return this.storage.transactionSync(() => {
				const result = this.sql.exec("UPDATE orders SET txn=?,state='pending',due=? WHERE id=? AND state='issuing'",
					txn, Date.now() + 5 * min, order);
				return result.rowsWritten > 0 ? this.present(order, txn, closeOnExit) : 409;
			});
		} finally {
			// 생성 요청 전 가격 조회 실패만 즉시 해제한다. 전송 결과가 모호하면 재판매·재시도를 막는다.
			this.sql.exec("DELETE FROM orders WHERE id=? AND state='creating'", order);
		}
	}

	private claimDiscard(order: Order, expired = false) {
		if (!this.sql.exec(`UPDATE orders SET state='discard-checking',generation=generation+1,due=?
			WHERE id=? AND generation=? AND state=? AND state IN ('pending','processing') AND sub IS NULL AND customer IS NULL
			AND (?=0 OR due<=?)`, Date.now() + min, order.id, order.generation, order.state, expired ? 1 : 0, Date.now()).rowsWritten)
			return false;
		order.generation++;
		order.state = "discard-checking";
		return true;
	}

	private async finishDiscard(cfg: Provider, order: Order, price: Provider["prices"][number], foreground: boolean) {
		try {
			const result = await discardDraft(cfg, price, order, () => {
				// Recheck the exact row after await. A payment webhook or sweep
				// can supersede it before this synchronously starts the PATCH.
				if (!this.sql.exec(`UPDATE orders SET state='discarding',due=? WHERE id=? AND generation=?
					AND state='discard-checking' AND sub IS NULL AND customer IS NULL`,
					Date.now() + min, order.id, order.generation).rowsWritten) return false;
				order.state = "discarding";
				return true;
			});
			if (result === "payment-seen") {
				if (this.sql.exec(`UPDATE orders SET state='payment-seen' WHERE id=? AND generation=? AND state=?
					AND sub IS NULL AND customer IS NULL`, order.id, order.generation, order.state).rowsWritten)
					order.state = "payment-seen";
			}
			if (result === "canceled") {
				if (this.sql.exec(`UPDATE orders SET state='canceled' WHERE id=? AND generation=? AND state=?
					AND sub IS NULL AND customer IS NULL`, order.id, order.generation, order.state).rowsWritten) return 200;
				if (this.canceledDraft(order.id)) return 200; // the webhook won and proved the same result
			}
		} catch { /* GET/PATCH/GET was inconclusive; do not free any capacity or resend a PATCH. */ }
		if (foreground) this.sql.exec("UPDATE orders SET due=0 WHERE id=? AND generation=? AND state IN ('discard-checking','discarding','payment-seen')",
			order.id, order.generation);
		return 202;
	}

	private canceledDraft(id: string) {
		return !!this.sql.exec("SELECT 1 FROM orders WHERE id=? AND state='canceled' AND sub IS NULL AND customer IS NULL", id).toArray().length;
	}

	async discard(owner: string, proof: Discard) {
		const cfg = provider(this.env);
		if (!cfg) return 503;
		const claim = this.storage.transactionSync(() => {
			const order = this.current(owner) ?? this.latest(owner);
			if (!order?.txn || order.sub || order.customer || this.erased(owner)) return 409;
			const price = cfg.prices.find(p => p.sku === order.price);
			if (!price) return 409;
			const lease = this.presenter(order), liveLease = !!lease && lease.expires > Date.now();
			const native = "closeToken" in proof;
			if (native ? lease?.token !== proof.closeToken || (order.created + draftLifetime <= Date.now() && !lease?.claimed)
				: liveLease || proof.tier !== price.tier || proof.pendingUntil !== deadline(order)) return 409;
			if (order.state === "canceled" && this.canceledDraft(order.id)) return 200;
			if (["discard-checking", "discarding", "payment-seen"].includes(order.state)) return 202;
			if (!cfg.enabled || (native && lease?.claimed) || !this.claimDiscard(order)) return 409;
			if (native) this.sql.exec("UPDATE checkout_presenters_v1 SET claimed=1 WHERE orderId=?", order.id);
			else if (lease) this.sql.exec("DELETE FROM checkout_presenters_v1 WHERE orderId=?", order.id);
			return { order, price };
		});
		return typeof claim === "number" ? claim : this.finishDiscard(cfg, claim.order, claim.price, true);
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
			// An authenticated signal for this exact first transaction is
			// enough to forbid cancellation, but never enough to grant access.
			const paid = !order.sub && event.paymentReported && order.txn === event.transaction;
			this.sql.exec("UPDATE orders SET generation=generation+1,due=0,state=CASE WHEN ? THEN 'payment-seen' ELSE state END WHERE id=?",
				paid ? 1 : 0, order.id);
			if (event.adverse && order.sub) this.sql.exec("UPDATE subscriptions SET ends=0 WHERE id=?", order.sub);
			return true;
		});
	}

	private materialize(order: Order, result: Snapshot) {
		// 연체나 미확정 변경만으로 기존 약속을 줄이지 않는다. 실제 갱신 결제는 신규 구매가 아니다.
		const sku = result.state === "active" && result.sku ? result.sku : order.currentPrice;
		const sub = result.sub ?? order.sub;
		const horizon = result.ends ?? 0;
		// Sending PATCH is a one-way fence. A stale ready GET after a lost
		// PATCH response neither opens checkout nor authorizes a new PATCH.
		const unsettled = !result.sub && result.state !== "canceled";
		const state = !result.sub && order.state === "payment-seen" ? "payment-seen"
			: unsettled && result.state !== "payment-seen" && (order.state === "discard-checking" || order.state === "discarding")
				? order.state : result.state;
		const due = state === "pending" ? Math.min(order.created + draftLifetime, Date.now() + 5 * min)
			: state === "active" ? Math.min(horizon, Date.now() + 6 * 60 * min)
			: Date.now() + (["discard-checking", "discarding", "processing", "payment-seen"].includes(state) ? 5 : 30) * min;
		this.storage.transactionSync(() => {
			if (!this.sql.exec(`UPDATE orders SET state=?,sub=?,customer=?,currentPrice=?,due=? WHERE id=?
				AND generation=? AND state!='canceled'`, state, sub, result.customer ?? order.customer, sku,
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
			if (order.state === "pending" && order.created + draftLifetime <= Date.now() && cfg.enabled) {
				const price = cfg.prices.find(p => p.sku === order.price);
				// Expiry uses the same ownership, pending-only claim, payment
				// checks and non-retryable dispatch fence as a user close.
				if (!price || !this.claimDiscard(order, true)) continue;
				if (await this.finishDiscard(cfg, order, price, false) === 200) continue;
			} else {
				order.generation++;
				if (!this.sql.exec("UPDATE orders SET generation=?,due=? WHERE id=? AND generation=? AND due<=?",
					order.generation, Date.now() + min, order.id, order.generation - 1, Date.now()).rowsWritten) continue;
				// An X intent can survive an outage before the mutation. Resume
				// the preflight only; once dispatch was recorded, only read.
				if (order.state === "discard-checking" && cfg.enabled) {
					const price = cfg.prices.find(p => p.sku === order.price);
					if (price && await this.finishDiscard(cfg, order, price, false) === 200) continue;
				}
			}
			try {
				this.materialize(order, await reconcile(cfg, order));
			} catch {
				// 외부 응답이나 키를 기록하지 않는다. 일시 장애에는 예약된 재시도를 남기고 만료는 연장하지 않는다.
			}
		}
	}
}
