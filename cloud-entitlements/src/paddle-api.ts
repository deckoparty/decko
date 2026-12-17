import type { Catalog, Price, Provider } from "./catalog";

export type Row = Record<string, unknown>;
export function row(data: unknown): Row {
	return data && typeof data === "object" && !Array.isArray(data) ? data as Row : {};
}
export function only(list: unknown) {
	return Array.isArray(list) && list.length === 1 ? row(list[0]) : {};
}
export function time(instant: unknown) {
	return typeof instant === "string" ? Date.parse(instant) : NaN;
}
export function monthly(cycle: unknown) {
	return row(cycle).interval === "month" && row(cycle).frequency === 1;
}
export function matchesItem(data: Row, price: Price, cfg: Catalog) {
	const item = only(data.items);
	const p = row(item.price);
	return data.currency_code === "KRW" && data.collection_mode === "automatic" &&
		item.quantity === 1 && p.product_id === cfg.id && p.id === price.sku && monthly(p.billing_cycle);
}

export class ProviderError extends Error {
	constructor(readonly status: number, readonly code: string | null) { super("provider_unavailable"); }
}

// Paddle's refusal codes are more specific than transport status. Only parse
// bounded response metadata for statuses with documented definite refusals;
// an unknown/malformed response never turns a dispatched payment into a retry.
async function requestError(response: Response) {
	if (![400, 401, 403, 409, 429].includes(response.status) || !response.body) return null;
	const reader = response.body.getReader(), bytes = new Uint8Array(8192);
	let length = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			if (length + value.length > bytes.length) return null;
			bytes.set(value, length);
			length += value.length;
		}
		const e = row(row(JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes.subarray(0, length)))).error);
		return e.type === "request_error" && typeof e.code === "string" && /^[a-z][a-z0-9_]{0,120}$/.test(e.code) ? e.code : null;
	} catch { return null; }
	finally {
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}

export async function api(cfg: Provider, path: string, method = "GET", json?: unknown, timeout = 7000) {
	const response = await fetch(cfg.base + path, {
		method, redirect: "manual", signal: AbortSignal.timeout(timeout),
		headers: { Authorization: "Bearer " + cfg.key, "Paddle-Version": "1", "Content-Type": "application/json" },
		body: json ? JSON.stringify(json) : undefined,
	});
	if (!response.ok) throw new ProviderError(response.status, await requestError(response));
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
