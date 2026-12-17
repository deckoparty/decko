import { paddleId, type Price, type Provider } from "./catalog";
import { hexId, maxTerm, product, subject } from "./receipts";
import { matchesPlan, type Upgrade } from "./upgrades";
import { relevantRevenue, revenueSignal, type Signal } from "./revenue";

export const checkoutPage = "https://decko.party/checkout/";
export const checkoutUrl = (txn: string) => checkoutPage + "?_ptxn=" + txn;
export const draftLifetime = 60 * 60_000;
const utf8 = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, x => x.toString(16).padStart(2, "0")).join("");
export const randomOrder = () => hex(crypto.getRandomValues(new Uint8Array(32)));
type Row = Record<string, unknown>;
function row(data: unknown): Row {
	return data && typeof data === "object" && !Array.isArray(data) ? data as Row : {};
}
function only(list: unknown) {
	return Array.isArray(list) && list.length === 1 ? row(list[0]) : {};
}
function time(instant: unknown) {
	return typeof instant === "string" ? Date.parse(instant) : NaN;
}
function monthly(cycle: unknown) {
	return row(cycle).interval === "month" && row(cycle).frequency === 1;
}
function matchesItem(data: Row, price: Price, cfg: Provider) {
	const item = only(data.items);
	const p = row(item.price);
	return data.currency_code === "KRW" && data.collection_mode === "automatic" &&
		item.quantity === 1 && p.product_id === cfg.id && p.id === price.sku && monthly(p.billing_cycle);
}

async function api(cfg: Provider, path: string, method = "GET", json?: unknown) {
	const response = await fetch(cfg.base + path, {
		method, redirect: "manual", signal: AbortSignal.timeout(7000),
		headers: { Authorization: "Bearer " + cfg.key, "Paddle-Version": "1", "Content-Type": "application/json" },
		body: json ? JSON.stringify(json) : undefined,
	});
	if (!response.ok) throw Error("provider_unavailable");
	const result = row(await response.json());
	if (!result.data) throw Error("provider_invalid");
	return result;
}

export async function validateCatalog(cfg: Provider, price: Price) {
	const p = row((await api(cfg, "/prices/" + price.sku)).data);
	const amount = row(p.unit_price), quantity = row(p.quantity);
	return p.id === price.sku && p.product_id === cfg.id && p.status === "active" &&
		p.tax_mode === "internal" && p.trial_period === null && monthly(p.billing_cycle) &&
		amount.amount === String(price.amount) && amount.currency_code === "KRW" &&
		quantity.minimum === 1 && quantity.maximum === 1 &&
		Array.isArray(p.unit_price_overrides) && p.unit_price_overrides.length === 0;
}

function initial(data: Row, order: string, cfg: Provider, price: Price) {
	const custom = row(data.custom_data);
	return data.origin === "api" && custom.product === product && custom.orderId === order &&
		matchesItem(data, price, cfg);
}

// A draft can exist before Paddle collects an address or computes totals.
function ownedDraft(data: Row, price: Price, cfg: Provider, order: Order) {
	return data.id === order.txn && initial(data, order.id, cfg, price) &&
		data.discount_id === null && draftState(data);
}

function draftState(data: Row) { return data.status === "draft" || data.status === "ready"; }

function unpaid(data: Row) {
	return data.subscription_id === null && data.billed_at === null && Array.isArray(data.payments) &&
		data.payments.every(p => {
			const payment = row(p);
			return (payment.status === "canceled" || payment.status === "error") && payment.captured_at === null;
		});
}

function paymentSeen(data: Row) {
	return data.status === "paid" || data.status === "completed" ||
		(Array.isArray(data.payments) && data.payments.some(p => {
			const attempt = row(p);
			return attempt.status === "captured" && Number.isFinite(time(attempt.captured_at));
		}));
}

function canceled(data: Row, price: Price, cfg: Provider, order: Order) {
	return !order.sub && !order.customer && data.id === order.txn && initial(data, order.id, cfg, price) &&
		data.status === "canceled" && unpaid(data);
}

// The caller commits a non-retryable local hold synchronously immediately
// before PATCH. An error after that point is read-only until terminal proof.
export async function discardDraft(cfg: Provider, price: Price, order: Order, reserve: () => boolean) {
	if (!order.txn || order.sub || order.customer) return "unconfirmed";
	const path = "/transactions/" + order.txn;
	const inspect = (data: Row) =>
		data.id === order.txn && initial(data, order.id, cfg, price) && paymentSeen(data) ? "payment-seen"
			: canceled(data, price, cfg, order) ? "canceled" : "unconfirmed";
	const before = row((await api(cfg, path)).data), state = inspect(before);
	if (state !== "unconfirmed") return state;
	if (!ownedDraft(before, price, cfg, order) || !unpaid(before) || !reserve()) return "unconfirmed";
	const patched = row((await api(cfg, path, "PATCH", { status: "canceled" })).data);
	if (patched.id !== order.txn || patched.status !== "canceled") return "unconfirmed";
	return inspect(row((await api(cfg, path)).data));
}

export async function createCheckout(cfg: Provider, price: Price, order: string) {
	const txn = row((await api(cfg, "/transactions", "POST", {
		items: [{ price_id: price.sku, quantity: 1 }], currency_code: "KRW",
		collection_mode: "automatic", custom_data: { product, orderId: order }, checkout: { url: checkoutPage },
	})).data);
	if (!paddleId(txn.id, "txn") || !initial(txn, order, cfg, price) || txn.subscription_id !== null ||
		(txn.status !== "draft" && txn.status !== "ready") || row(txn.checkout).url !== checkoutUrl(txn.id))
		throw Error("unexpected_checkout");
	return txn.id;
}

export type Event = { id: string; transaction: string; subscription: string; adverse: boolean; paymentReported: boolean; revenue?: Signal; revenueRelevant?: boolean };

// Paddle의 수신 키 문자열 그대로, 원본 바이트와 5초 허용 오차로 검증한다. 키 회전 시 h1은 여러 개일 수 있다.
export async function webhook(req: Request, cfg: Provider): Promise<Event | number> {
	const parts = (req.headers.get("paddle-signature") ?? "").split(";").map(s => s.trim());
	const stamp = parts.filter(p => p.startsWith("ts="));
	const hashes = parts.filter(p => p.startsWith("h1=")).map(p => p.slice(3));
	const ts = stamp[0]?.slice(3) ?? "";
	const fresh = () => Math.abs(Math.floor(Date.now() / 1000) - Number(ts)) <= 5;
	if (!req.body || parts.length !== hashes.length + 1 || stamp.length !== 1 || !/^\d{10}$/.test(ts)
		|| hashes.length === 0 || hashes.length > 4 || !hashes.every(s => hexId.test(s)) || !fresh()) return 401;
	const bytes = new Uint8Array(262144 + ts.length + 1);
	let size = bytes.length - 262144;
	bytes.set(utf8.encode(ts + ":"));
	const reader = req.body.getReader();
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		if (size + value.length > bytes.length) {
			await reader.cancel();
			return 413;
		}
		bytes.set(value, size);
		size += value.length;
	}
	const key = await crypto.subtle.importKey("raw", utf8.encode(cfg.secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
	const matches = await Promise.all(hashes.map(hash =>
		crypto.subtle.verify("HMAC", key, Uint8Array.from(hash.match(/../g)!, h => parseInt(h, 16)), bytes.subarray(0, size))));
	if (!fresh() || !matches.includes(true)) return 401;
	let message: Row;
	try {
		message = row(JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes.subarray(ts.length + 1, size))));
	} catch { return 400; }
	const { event_id: id, event_type: type } = message;
	if (!paddleId(id, "evt") || typeof type !== "string") return 400;
	if (!/^(transaction\.(paid|completed|canceled|past_due|payment_failed)|subscription\.\w+|adjustment\.(created|updated))$/.test(type)) return 200;
	const data = row(message.data);
	const t = type.startsWith("transaction.") ? data.id : data.transaction_id;
	const s = type.startsWith("subscription.") ? data.id : data.subscription_id;
	if (!paddleId(t, "txn") && !paddleId(s, "sub")) return 400;
	return { id, transaction: paddleId(t, "txn") ? t : "", subscription: paddleId(s, "sub") ? s : "",
		paymentReported: type === "transaction.paid" || type === "transaction.completed",
		adverse: /adjustment\.|\.(canceled|paused|past_due|payment_failed)$/.test(type), revenue: revenueSignal(message), revenueRelevant: relevantRevenue(message) };
}

export type Order = {
	id: string; owner: string; price: string; txn: string | null; sub: string | null; customer: string | null;
	created: number; generation: number; currentPrice: string; state: string;
};

function captured(txn: Row, price: Price, cfg: Provider) {
	const totals = row(row(txn.details).totals);
	const payments = Array.isArray(txn.payments) ? txn.payments.map(row).filter(p => p.status === "captured") : [];
	return matchesItem(txn, price, cfg) && txn.status === "completed" && totals.currency_code === "KRW" &&
		totals.grand_total === String(price.amount) && totals.balance === "0" &&
		payments.length === 1 && payments[0]?.amount === String(price.amount);
}

export interface Snapshot {
	state: "canceled" | "pending" | "processing" | "payment-seen" | "active" | "suspended";
	sub?: string;
	customer?: string;
	sku?: string;
	ends?: number;
	starts?: number;
	upgradable?: boolean;
	pastDue?: boolean;
	noRenewal?: boolean;
	renewalConfirmed?: boolean;
	renewalEnded?: boolean;
}

// 알림은 재조회 신호일 뿐이다. 서버에서 만든 주문으로만 구독을 찾고 실제 유료 기간만 반영한다.
export async function reconcile(cfg: Provider, order: Order, upgrade?: Upgrade): Promise<Snapshot> {
	const price = cfg.prices.find(p => p.sku === order.price);
	if (!price || !order.txn) throw Error("unknown_order");
	const first = row((await api(cfg, "/transactions/" + order.txn)).data);
	if (first.id !== order.txn || !initial(first, order.id, cfg, price)) return { state: "suspended" };
	if (canceled(first, price, cfg, order)) return { state: "canceled" };
	// Host checkout and cancellation stay locked while authentication, capture,
	// billing, or the shape of the provider response is uncertain. Cron is
	// read-only here; expiry claims enter the same explicit cancellation path.
	if (!order.sub && draftState(first) && first.subscription_id === null)
		return { state: paymentSeen(first) ? "payment-seen" : ownedDraft(first, price, cfg, order) && unpaid(first) ? "pending" : "processing" };
	const sub = first.subscription_id, customerId = first.customer_id;
	if (!paddleId(sub, "sub") || !paddleId(customerId, "ctm") || !captured(first, price, cfg) ||
		(order.sub && sub !== order.sub)) return { state: order.sub ? "suspended" : paymentSeen(first) ? "payment-seen" : "processing" };
	const customer = await subject("customer:" + customerId, cfg.pepper);
	if (order.customer && customer !== order.customer) return { state: "suspended" };
	const subscription = row((await api(cfg, "/subscriptions/" + sub)).data);
	if (subscription.id !== sub || subscription.customer_id !== customerId) return { state: "suspended" };
	if (subscription.status === "canceled") return { state: "canceled", sub, customer, renewalEnded: !!upgrade };
	const item = only(subscription.items);
	const current = cfg.prices.find(p => p.sku === row(item.price).id);
	const denied: Snapshot = { state: "suspended", sub, customer, sku: current?.sku ?? order.currentPrice };
	if (current && matchesItem(subscription, current, cfg) && monthly(subscription.billing_cycle) && subscription.status === "past_due")
		return { ...denied, pastDue: true };
	if (!current || !matchesItem(subscription, current, cfg) || !monthly(subscription.billing_cycle)
		|| item.status !== "active" || subscription.status !== "active") return denied;
	const period = row(subscription.current_billing_period);
	const start = time(period.starts_at), end = time(period.ends_at);
	const change = row(subscription.scheduled_change);
	const noRenewal = change.action === "cancel" || change.action === "pause";
	const ends = noRenewal ? Math.min(end, time(change.effective_at)) : end;
	if (!(start <= Date.now() && ends > Date.now() && end - start <= maxTerm)) return denied;

	let txn = first;
	if (Math.abs(start - time(subscription.first_billed_at)) <= 300000) {
		// 첫 거래에는 billing_period가 비어 있을 수 있어 최초 청구일과 첫 결제까지 대조한다.
		if (Math.abs(start - time(first.billed_at)) > 300000 || !Number.isFinite(time(first.billed_at))) return denied;
	} else {
		const list = await api(cfg, "/transactions?subscription_id=" + sub + "&status=completed&order_by=created_at%5BDESC%5D&per_page=10");
		if (!Array.isArray(list.data)) throw Error("invalid_history");
		const candidates = list.data.map(row).filter(t => t.origin === "subscription_recurring" &&
			t.subscription_id === sub && t.customer_id === customerId &&
			time(row(t.billing_period).starts_at) === start && time(row(t.billing_period).ends_at) === end);
		if (candidates.length !== 1) return denied;
		txn = candidates[0]!;
	}
	// 예약 변경으로 다음 상품이 먼저 보여도 현재 기간을 실제로 결제한 상품만 인정한다.
	const paid = cfg.prices.find(p => p.sku === row(only(txn.items).price).id);
	if (!paid || !paddleId(txn.id, "txn") || !captured(txn, paid, cfg)) return denied;
	if (paid.sku !== current.sku && paid.sku !== order.currentPrice) return denied;
	const changes = await api(cfg, "/adjustments?transaction_id=" + txn.id);
	if (!Array.isArray(changes.data) || row(row(changes.meta).pagination).has_more !== false) throw Error("invalid_adjustments");
	// 애매한 부분 환불이나 분쟁은 원본을 대조하기 전까지 보수적으로 중단한다.
	if (changes.data.some(a => row(a).transaction_id !== txn.id || row(a).status !== "rejected")) return denied;
	const totals = row(row(txn.details).totals);
	const term = { starts: start, ends: end };
	const upgradable = paid.sku === current.sku && txn.discount_id === null && totals.discount === "0" && totals.credit === "0" &&
		totals.total === totals.grand_total && matchesPlan(subscription, cfg, order, paid, term);
	const renewalConfirmed = !!upgrade && upgrade.source === paid.sku && upgrade.target === current.sku &&
		start === upgrade.starts && end === upgrade.ends && matchesPlan(subscription, cfg, order, current, term);
	// An independent, fully paid monthly renewal on the bound subscription
	// grants its verified catalog plan. The reservation is no longer needed.
	const verifiedPayments = Array.isArray(txn.payments) ? txn.payments.map(row) : [];
	const capture = time(verifiedPayments.find(entry => entry.status === "captured")?.captured_at);
	const renewedOnTarget = !!upgrade && capture >= start - 300_000 && capture <= Date.now() + 30_000 &&
		verifiedPayments.every(p => p.status === "captured" || ((p.status === "canceled" || p.status === "error") && p.captured_at === null)) &&
		start === upgrade.ends && end === upgrade.nextEnds &&
		paid.sku === upgrade.target && current.sku === paid.sku && txn.origin === "subscription_recurring" &&
		txn.discount_id === null && totals.discount === "0" && totals.credit === "0" && totals.total === totals.grand_total;
	if (upgrade && paid.sku !== upgrade.source && !renewedOnTarget) return denied;
	const renewalEnded = renewedOnTarget;
	return { state: "active", sub, customer, sku: paid.sku, ends, starts: start, upgradable, noRenewal, renewalConfirmed, renewalEnded };
}

// 구매자 정보는 외부 게이트웨이에 돌려주지 않는다. 실제로 연결한 구독에 대한 유지 거래만 허용한다.
export async function maintenance(cfg: Provider, txn: string, order: Order, price: Price) {
	const data = row((await api(cfg, "/transactions/" + txn)).data);
	return data.id === txn && paddleId(data.customer_id, "ctm") &&
		await subject("customer:" + data.customer_id, cfg.pepper) === order.customer &&
		data.subscription_id === order.sub && matchesItem(data, price, cfg) &&
		((data.origin === "subscription_payment_method_change" && (data.status === "ready" || data.status === "draft")) ||
		(data.origin === "subscription_recurring" && data.status === "past_due"));
}
