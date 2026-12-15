import { catalog, paddleId, provider, type Config } from "./catalog";

const isoPattern = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/;
const day = 86_400_000, kst = 32_400_000, freshness = 15 * 60_000;
const bound = 192 * 1024, maxMoney = 1_000_000_000_000;
const keyPattern = /^pdl_live_apikey_[0-9a-z]{26}_[a-zA-Z0-9]{22}_[a-zA-Z0-9]{3}$/;
const endpoint = "https://api.paddle.com";
export const revenueEndpoint = "https://office-revenue.internal/v1/decko_ppt";
export type RevenueEnv = Config & {
	PPT_REVENUE_READ_KEY?: string;
	// Operator attests this instant only after signed-event/backfill coverage,
	// independent from availability of the checkout or account rights.
	PPT_REVENUE_COMPLETE_FROM?: string;
	// Independent reconciler checkpoint, never the current wall clock or a webhook timestamp.
	PPT_REVENUE_COMPLETE_THROUGH?: string;
};
type RecordRow = Record<string, unknown>;
type Kind = "paid" | "canceled" | "refund" | "chargeback";
export type Signal = { event: string; kind: "paid" | "canceled" | "adjusted"; txn: string; sub: string; adj: string; occurred: number };
type Binding = { id: string; txn: string; sub: string | null; price: string };
type Entry = { txn: string; kind: Kind; key: string; at: number; krw: number };
type Pending = Signal & { due: number };
type Window = { grossKrw: number; refundsKrw: number; chargebacksKrw: number; paidCount: number; canceledCount: number };
const row = (data: unknown): RecordRow =>
	data && typeof data === "object" && !Array.isArray(data) ? data as RecordRow : {};
const amount = (value: unknown) =>
	typeof value === "string" && /^(0|[1-9]\d{0,11})$/.test(value) ? Number(value) : NaN;
const newWindow = (): Window => ({ grossKrw: 0, refundsKrw: 0, chargebacksKrw: 0, paidCount: 0, canceledCount: 0 });
const startDay = (now: number, span: number) => (Math.floor((now + kst) / day) - span + 1) * day - kst;

function instant(value: unknown) {
	const m = typeof value === "string" ? isoPattern.exec(value) : null;
	if (!m) return NaN;
	const canonical = m[1] + "." + (m[2] ?? "").padEnd(3, "0").slice(0, 3) + "Z";
	const time = Date.parse(canonical);
	return Number.isFinite(time) && new Date(time).toISOString() === canonical ? time : NaN;
}

// Called only after existing Paddle raw-byte signature verification.
export function relevantRevenue(message: RecordRow) {
	const type = message.event_type, data = row(message.data);
	return type === "transaction.completed" || type === "transaction.canceled" ||
		((type === "adjustment.created" || type === "adjustment.updated") && data.status === "approved" &&
		 (data.action === "refund" || data.action === "chargeback" || data.action === "chargeback_reverse"));
}

export function revenueSignal(message: RecordRow): Signal | undefined {
	const type = message.event_type, event = message.event_id;
	const occurred = instant(message.occurred_at);
	if (!paddleId(event, "evt") || !Number.isFinite(occurred) || occurred > Date.now()) return;
	const data = row(message.data);
	const sub = paddleId(data.subscription_id, "sub") ? data.subscription_id : "";
	if ((type === "transaction.completed" || type === "transaction.canceled") && paddleId(data.id, "txn")) {
		return { event, kind: type === "transaction.completed" ? "paid" : "canceled", txn: data.id, sub, adj: "", occurred };
	}
	if ((type === "adjustment.created" || type === "adjustment.updated") && data.status === "approved" &&
		(data.action === "refund" || data.action === "chargeback") && paddleId(data.transaction_id, "txn") && paddleId(data.id, "adj")) {
		return { event, kind: "adjusted", txn: data.transaction_id, sub, adj: data.id, occurred };
	}
}

export function revenueConfig(env: RevenueEnv, now = Date.now()) {
	const sku = catalog(env);
	const key = env.PPT_REVENUE_READ_KEY;
	const from = instant(env.PPT_REVENUE_COMPLETE_FROM);
	if (sku?.mode !== "live" || !provider(env) || !key || !keyPattern.test(key) || key === env.PPT_PADDLE_API_KEY ||
		key === env.PPT_PADDLE_WEBHOOK_SECRET || !Number.isFinite(from) || from > now ||
		env.PPT_REVENUE_COMPLETE_FROM !== new Date(from).toISOString()) return null;
	const through = instant(env.PPT_REVENUE_COMPLETE_THROUGH);
	return { sku, key, from, through: Number.isFinite(through) && through >= from && through <= now &&
		env.PPT_REVENUE_COMPLETE_THROUGH === new Date(through).toISOString() ? through : null };
}
type Source = NonNullable<ReturnType<typeof revenueConfig>>;

async function api(cfg: Source, suffix: string) {
	const res = await fetch(endpoint + suffix, {
		method: "GET", redirect: "manual", signal: AbortSignal.timeout(7000),
		headers: { Authorization: "Bearer " + cfg.key, "Paddle-Version": "1", Accept: "application/json" },
	});
	if (!res.ok || !res.body) throw Error("revenue_unavailable");
	const stream = res.body.getReader();
	const bytes = new Uint8Array(bound);
	let size = 0;
	try {
		while (true) {
			const { done, value } = await stream.read();
			if (done) break;
			if (size + value.length > bound) throw Error("revenue_unavailable");
			bytes.set(value, size);
			size += value.length;
		}
		return row(JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes.subarray(0, size))));
	} finally {
		await stream.cancel().catch(() => {});
		stream.releaseLock();
	}
}

function catalogOffer(raw: RecordRow, cfg: Source, signal: Signal) {
	if (raw.id !== signal.txn || raw.currency_code !== "KRW" || raw.collection_mode !== "automatic" ||
		raw.discount_id !== null || !Array.isArray(raw.items) || raw.items.length !== 1) return null;
	const item = row(raw.items[0]), price = row(item.price), cycle = row(price.billing_cycle);
	const offer = cfg.sku.prices.find(p => p.sku === price.id);
	if (!offer || item.quantity !== 1 || price.product_id !== cfg.sku.id || cycle.interval !== "month" || cycle.frequency !== 1 ||
		price.tax_mode !== "internal" || row(price.unit_price).currency_code !== "KRW" ||
		amount(row(price.unit_price).amount) !== offer.amount) return null;
	return offer;
}

function currentOffer(raw: RecordRow, cfg: Source, order: Binding, signal: Signal) {
	const offer = catalogOffer(raw, cfg, signal);
	if (!offer) return null;
	if (order.txn === signal.txn) {
		const proof = row(raw.custom_data);
		if (raw.origin !== "api" || proof.product !== "decko_ppt" || proof.orderId !== order.id || order.price !== offer.sku ||
			(order.sub && raw.subscription_id !== order.sub)) return null;
	} else if (raw.origin !== "subscription_recurring" || !order.sub ||
		raw.subscription_id !== order.sub || (signal.sub && signal.sub !== order.sub)) return null;
	return offer;
}

// The card-update flow can also return an actual past-due renewal; only
// Paddle's exact, completed zero-value maintenance transaction is a no-op.
function verifiedZeroMethodChange(raw: RecordRow, cfg: Source, order: Binding, signal: Signal) {
	if (signal.kind !== "paid" || raw.origin !== "subscription_payment_method_change" ||
		raw.status !== "completed" || order.txn === signal.txn || !order.sub ||
		signal.sub !== order.sub || raw.subscription_id !== order.sub || !catalogOffer(raw, cfg, signal) ||
		!Array.isArray(raw.payments) || raw.payments.length !== 0) return false;
	const totals = row(row(raw.details).totals);
	return totals.currency_code === "KRW" &&
		["subtotal", "tax", "discount", "total", "grand_total", "credit", "balance"].every(field => totals[field] === "0") &&
		["grand_total_tax", "credit_to_balance"].every(field => totals[field] === undefined || totals[field] === "0");
}

// Shared-account webhook traffic is never sufficient proof: fetch only the
// exact scoped bound transaction and preserve actual provider capture time.
export async function reconcileRevenue(cfg: Source, signal: Signal, order: Binding): Promise<Entry[] | null> {
	if (!paddleId(signal.txn, "txn")) return null;
	const raw = row((await api(cfg, "/transactions/" + signal.txn)).data);
	if (verifiedZeroMethodChange(raw, cfg, order, signal)) return [];
	const offer = currentOffer(raw, cfg, order, signal);
	if (!offer || !Array.isArray(raw.payments)) return null;
	const captured = raw.payments.map(row).filter(p => p.status === "captured");
	if (signal.kind === "canceled") {
		if (raw.status !== "canceled" || captured.length) return null;
		return [{ txn: signal.txn, kind: "canceled", key: signal.txn, at: signal.occurred, krw: 0 }];
	}
	const payment = captured[0], totals = row(row(raw.details).totals);
	const captureAt = instant(payment?.captured_at);
	if (raw.status !== "completed" || captured.length !== 1 || amount(payment?.amount) !== offer.amount ||
		!(captureAt <= signal.occurred) || totals.currency_code !== "KRW" || totals.credit !== "0" ||
		totals.discount !== "0" || totals.balance !== "0" || amount(totals.grand_total) !== offer.amount) return null;
	const paid: Entry = { txn: signal.txn, kind: "paid", key: signal.txn, at: captureAt, krw: offer.amount };
	if (signal.kind === "paid") return [paid];
	if (!paddleId(signal.adj, "adj")) return null;
	const res = await api(cfg, "/adjustments?id=" + signal.adj + "&per_page=1");
	if (!Array.isArray(res.data) || res.data.length !== 1 || row(row(res.meta).pagination).has_more !== false) return null;
	const adjust = row(res.data[0]), adjustTotals = row(adjust.totals);
	const kind = adjust.action, krw = amount(adjustTotals.total);
	if (adjust.id !== signal.adj || adjust.status !== "approved" || adjust.transaction_id !== signal.txn ||
		(kind !== "refund" && kind !== "chargeback") || adjust.currency_code !== "KRW" ||
		adjustTotals.currency_code !== "KRW" || !Number.isSafeInteger(krw) || krw <= 0 || krw > offer.amount) return null;
	return [paid, { txn: signal.txn, kind, key: signal.adj, at: signal.occurred, krw }];
}

export class RevenueJournal {
	private sql: SqlStorage;
	constructor(private storage: DurableObjectStorage) {
		this.sql = storage.sql;
		this.sql.exec(`
			CREATE TABLE IF NOT EXISTS revenue_coverage_v1(
				only_one INTEGER PRIMARY KEY CHECK(only_one=1), complete_from INTEGER NOT NULL, conflict INTEGER NOT NULL
			);
			CREATE TABLE IF NOT EXISTS revenue_signals_v1(
				event TEXT PRIMARY KEY, kind TEXT NOT NULL, txn TEXT NOT NULL, sub TEXT NOT NULL,
				adj TEXT NOT NULL, occurred INTEGER NOT NULL, due INTEGER NOT NULL, done INTEGER NOT NULL
			) WITHOUT ROWID;
			CREATE INDEX IF NOT EXISTS revenue_pending_v1 ON revenue_signals_v1(due) WHERE done=0;
			CREATE TABLE IF NOT EXISTS revenue_entries_v1(
				kind TEXT NOT NULL, key TEXT NOT NULL, txn TEXT NOT NULL, at INTEGER NOT NULL, krw INTEGER NOT NULL,
				PRIMARY KEY(kind,key)
			) WITHOUT ROWID;
			CREATE INDEX IF NOT EXISTS revenue_time_v1 ON revenue_entries_v1(at,kind);
			CREATE UNIQUE INDEX IF NOT EXISTS revenue_dedup_v1 ON revenue_entries_v1(key);
			CREATE INDEX IF NOT EXISTS revenue_tx_v1 ON revenue_entries_v1(txn,kind);
			CREATE TABLE IF NOT EXISTS revenue_link_v1(
				transaction_id TEXT PRIMARY KEY, order_id TEXT NOT NULL
			) WITHOUT ROWID;
		`);
	}
	private binding(signal: Pick<Signal, "txn" | "sub">) {
		// Historical canceled/erased accounts can have legitimate later refunds.
		// Do not read owner, account or customer columns.
		const candidates = this.sql.exec<Binding>(`SELECT id,txn,sub,price FROM orders WHERE txn=? OR sub=?
			OR id=(SELECT order_id FROM revenue_link_v1 WHERE transaction_id=?) LIMIT 2`,
			signal.txn, signal.sub || null, signal.txn).toArray();
		return candidates.length === 1 ? candidates[0] : null;
	}
	private coverage(from: number) {
		this.sql.exec("INSERT OR IGNORE INTO revenue_coverage_v1 VALUES(1,?,0)", from);
		const rec = this.sql.exec<{ complete_from: number; conflict: number }>("SELECT complete_from,conflict FROM revenue_coverage_v1").one();
		return rec.complete_from === from && rec.conflict === 0;
	}
	invalidate(transaction: string, subscription: string, cfg: Source) {
		if (!this.coverage(cfg.from) || !this.binding({ txn: transaction, sub: subscription })) return;
		this.sql.exec("UPDATE revenue_coverage_v1 SET conflict=1");
	}

	enqueue(signal: Signal, cfg: Source) {
		if (!this.coverage(cfg.from) || !this.binding(signal)) return false;
		return this.storage.transactionSync(() => {
			const previous = this.sql.exec<Signal>("SELECT event,kind,txn,sub,adj,occurred FROM revenue_signals_v1 WHERE event=?", signal.event).toArray()[0];
			if (previous) {
				if (previous.kind !== signal.kind || previous.txn !== signal.txn || previous.sub !== signal.sub ||
					previous.adj !== signal.adj || previous.occurred !== signal.occurred)
					this.sql.exec("UPDATE revenue_coverage_v1 SET conflict=1");
				return false;
			}
			this.sql.exec("INSERT INTO revenue_signals_v1 VALUES(?,?,?,?,?,?,0,0)",
				signal.event, signal.kind, signal.txn, signal.sub, signal.adj, signal.occurred);
			return true;
		});
	}
	// Separate from the entitlement state transitions. Payment/refund counts
	// don't depend on product access, nor does a reporting delay grant access.
	async sweep(cfg: Source, now = Date.now()) {
		if (!this.coverage(cfg.from)) return;
		const records = this.sql.exec<Pending>("SELECT * FROM revenue_signals_v1 WHERE done=0 AND due<=? ORDER BY due,event LIMIT 8", now).toArray();
		for (const signal of records) {
			if (!this.sql.exec("UPDATE revenue_signals_v1 SET due=? WHERE event=? AND done=0 AND due=?",
				now + 300_000, signal.event, signal.due).rowsWritten) continue;
			try {
				const order = this.binding(signal);
				const outcome = order ? await reconcileRevenue(cfg, signal, order) : null;
				if (!outcome) continue;
				this.storage.transactionSync(() => {
					const linked = this.sql.exec<{ order_id: string }>("SELECT order_id FROM revenue_link_v1 WHERE transaction_id=?", signal.txn).toArray()[0];
					if (linked && (linked.order_id !== order!.id || outcome.length === 0)) {
						this.sql.exec("UPDATE revenue_coverage_v1 SET conflict=1");
						return;
					}
					// A verified card update writes only the signed delivery's dedupe
					// receipt, never an order association or a cash entry.
					if (outcome.length > 0) {
						this.sql.exec("INSERT OR IGNORE INTO revenue_link_v1 VALUES(?,?)", signal.txn, order!.id);
						for (const entry of outcome) this.record(entry);
					}
					this.sql.exec("UPDATE revenue_signals_v1 SET done=1 WHERE event=?", signal.event);
				});
			} catch { /* pending is visible as unavailable; never log provider rows */ }
		}
	}
	private record(e: Entry) {
		const old = this.sql.exec<Entry>("SELECT * FROM revenue_entries_v1 WHERE key=? LIMIT 1", e.key).toArray()[0];
		if (old) {
			// An adjustment may be delivered as both created and updated. Use the
			// earliest ever verified approval timestamp, not arrival order.
			if (old.txn === e.txn && old.krw === e.krw && old.kind === e.kind) {
				if (e.kind === "refund" || e.kind === "chargeback" || e.kind === "canceled")
					this.sql.exec("UPDATE revenue_entries_v1 SET at=MIN(at,?) WHERE kind=? AND key=?", e.at, e.kind, e.key);
				else if (old.at !== e.at) this.sql.exec("UPDATE revenue_coverage_v1 SET conflict=1");
				return;
			}
			this.sql.exec("UPDATE revenue_coverage_v1 SET conflict=1");
			return;
		}
		if (e.kind === "refund" || e.kind === "chargeback") {
			const sums = this.sql.exec<{ paid: number; adjusted: number }>(`SELECT
				COALESCE(SUM(CASE WHEN kind='paid' THEN krw END),0) AS paid,
				COALESCE(SUM(CASE WHEN kind IN ('refund','chargeback') THEN krw END),0) AS adjusted FROM revenue_entries_v1 WHERE txn=?`, e.txn).one();
			if (sums.adjusted + e.krw > sums.paid) {
				this.sql.exec("UPDATE revenue_coverage_v1 SET conflict=1");
				return;
			}
		}
		this.sql.exec("INSERT INTO revenue_entries_v1 VALUES(?,?,?,?,?)", e.kind, e.key, e.txn, e.at, e.krw);
	}
	read(cfg: Source, now = Date.now()) {
		const asOf = cfg.through;
		if (asOf === null || now - asOf > freshness || startDay(now, 1) !== startDay(asOf, 1)) return null;
		const record = this.sql.exec<{ complete_from: number; conflict: number }>("SELECT complete_from,conflict FROM revenue_coverage_v1").toArray()[0];
		if (!record || record.complete_from !== cfg.from || record.conflict || cfg.from > startDay(asOf, 30) ||
			this.sql.exec("SELECT 1 FROM revenue_signals_v1 WHERE done=0 LIMIT 1").toArray().length) return null;
		const summarize = (days: number) => {
			const total = newWindow();
			for (const e of this.sql.exec<{ kind: Kind; n: number; sum: number }>(`
				SELECT kind,COUNT(*) AS n,SUM(krw) AS sum FROM revenue_entries_v1
				WHERE at>=? AND at<=? GROUP BY kind`, startDay(asOf, days), asOf)) {
				if (e.kind === "paid") { total.paidCount = e.n; total.grossKrw = e.sum; }
				else if (e.kind === "canceled") total.canceledCount = e.n;
				else if (e.kind === "refund") total.refundsKrw = e.sum;
				else if (e.kind === "chargeback") total.chargebacksKrw = e.sum;
			}
			return total;
		};
		const d7 = summarize(7), d30 = summarize(30);
		if (Object.values(d30).some(n => !Number.isSafeInteger(n) || n < 0 || n > maxMoney)) return null;
		return { app: "decko_ppt", version: 1, source: "verified_payment_ledger", currency: "KRW",
			asOf: new Date(asOf).toISOString(), completeFrom: new Date(cfg.from).toISOString(), windows: { d7, d30 } };
	}
}
