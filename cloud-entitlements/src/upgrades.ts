import { paddleId, type Price, type Provider } from "./catalog";
import { api, matchesItem, monthly, only, ProviderError, row, time, type Row } from "./paddle-api";
import type { Order } from "./paddle";
import { maxTerm, product, subject } from "./receipts";

export const renewalLock = 30 * 60_000;
export type Term = { starts: number; ends: number };
export type Upgrade = Term & { source: string; target: string; nextEnds: number; confirmed: number };

// Only the pinned, undiscounted KRW monthly plan on the account's existing
// subscription is eligible. The real service never sends a prorated mutation.
export function matchesPlan(data: Row, cfg: Provider, order: Order, plan: Price, term: Term) {
	const period = row(data.current_billing_period), item = only(data.items);
	const price = row(item.price), unit = row(price.unit_price), custom = row(data.custom_data);
	return matchesItem(data, plan, cfg) && monthly(data.billing_cycle) && data.status === "active" &&
		item.status === "active" && item.recurring === true && price.status === "active" && price.trial_period === null &&
		price.tax_mode === "internal" && unit.currency_code === "KRW" && unit.amount === String(plan.amount) &&
		data.discount === null && data.scheduled_change === null && data.paused_at === null && data.canceled_at === null &&
		(data.custom_data === null || (custom.product === product && custom.orderId === order.id)) &&
		(!Array.isArray(data.consent_requirements) || data.consent_requirements.every(r => ["granted", "voided"].includes(String(row(r).status)))) &&
		time(period.starts_at) === term.starts && time(period.ends_at) === term.ends && time(data.next_billed_at) === term.ends;
}

function body(target: Price) {
	// Unlike the two next-period billing modes, this does not schedule an
	// extra change charge at renewal. Only the ordinary full monthly renewal
	// for the new item is billed. Never send a customer id, variable amount,
	// billing-date change, discount, or separately purchased product here.
	return { items: [{ price_id: target.sku, quantity: 1 }], proration_billing_mode: "do_not_bill" };
}

function fullMonth(details: Row, cfg: Provider, target: Price, terms: Term[]) {
	const line = only(details.line_items), totals = row(details.totals);
	const month = String(target.amount);
	const feePeriod = row(row(line.proration).billing_period);
	if (line.proration !== null && line.proration !== undefined && (
		!/^1(?:\.0+)?$/.test(String(row(line.proration).rate ?? "")) ||
		!terms.some(t => time(feePeriod.starts_at) === t.starts && time(feePeriod.ends_at) === t.ends)
	)) return false;
	return totals.currency_code === "KRW" && totals.total === month && totals.grand_total === month &&
		totals.balance === month && totals.discount === "0" && totals.credit === "0" && totals.credit_to_balance === "0" &&
		line.price_id === target.sku && line.quantity === 1 && row(line.product).id === cfg.id &&
		row(line.totals).total === month && row(line.totals).discount === "0";
}

export async function preview(cfg: Provider, order: Order, target: Price, term: Term) {
	const data = row((await api(cfg, "/subscriptions/" + order.sub + "/preview", "PATCH", body(target))).data);
	// The preview path, the payer and the newly proposed item must match the
	// same bound subscription. Don't proceed if there is a charge or credit now.
	if ((data.id !== undefined && data.id !== order.sub) || !paddleId(data.customer_id, "ctm") ||
		await subject("customer:" + data.customer_id, cfg.pepper) !== order.customer ||
		!matchesPlan(data, cfg, order, target, term) || data.immediate_transaction !== null) return null;
	const next = row(data.next_transaction), period = row(next.billing_period);
	const nextTerm = { starts: time(period.starts_at), ends: time(period.ends_at) };
	const length = nextTerm.ends - term.ends;
	return nextTerm.starts === term.ends && length >= 28 * 86400000 && length <= maxTerm &&
		Array.isArray(next.adjustments) && next.adjustments.length === 0 && data.update_summary === null &&
		fullMonth(row(next.details), cfg, target, [nextTerm]) && fullMonth(row(data.recurring_transaction_details), cfg, target, [term, nextTerm])
		? nextTerm : null;
}

export function refusal(error: ProviderError) {
	if (error.status === 400 && error.code === "subscription_update_when_past_due") return "billing_past_due";
	if (error.status === 409 && error.code === "subscription_locked_renewal") return "billing_renewal_lock";
	return 409;
}

export async function update(cfg: Provider, sub: string, target: Price) {
	try {
		await api(cfg, "/subscriptions/" + sub, "PATCH", body(target), 25_000);
	} catch (error) {
		if (error instanceof ProviderError && typeof error.code === "string") {
			if ((error.status === 409 && error.code === "subscription_locked_renewal") ||
				(error.status === 400 && ["subscription_update_when_past_due", "subscription_update_when_canceled",
					"subscription_update_when_trialing", "subscription_not_active"].includes(error.code))) return refusal(error);
			if (error.status === 401 || error.status === 403) return 503;
		}
	}
	// Success, timeout and an unknown response all require the same independent
	// read. No second PATCH is sent, even if service acknowledgement was lost.
	return 200;
}
