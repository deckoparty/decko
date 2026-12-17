// 덱코 PPT 전용 상품이다. 계정, 저장 용량, 금액은 클라이언트의 결제 요청에서 받지 않는다.
export interface Config {
	PPT_BILLING_ENV?: string;
	PPT_PRODUCT_ID?: string;
	PPT_PRICE_10GB?: string;
	PPT_PRICE_50GB?: string;
	PPT_PRICE_100GB?: string;
	PPT_PADDLE_API_KEY?: string;
	PPT_PADDLE_WEBHOOK_SECRET?: string;
	PPT_PORTAL_ID?: string;
	PPT_CHECKOUT_ENABLED?: string;
	PPT_UPGRADES_ENABLED?: string;
	PPT_ADMISSION_MODE?: string;
	PPT_PROMISED_BYTES_LIMIT?: string;
	PPT_SUBJECT_PEPPER?: string;
	PPT_RECEIPT_SECRET?: string;
}

export const plans = {
	"10gb": { amount: 2900, quotaBytes: 10_000_000_000 },
	"50gb": { amount: 5900, quotaBytes: 50_000_000_000 },
	"100gb": { amount: 9900, quotaBytes: 100_000_000_000 },
};
export type Tier = keyof typeof plans;
export type Price = typeof plans[Tier] & { sku: string; tier: Tier };

export function paddleId(value: unknown, prefix: string): value is string {
	return typeof value === "string" && value.startsWith(prefix + "_") && /^[a-z0-9]{26}$/.test(value.slice(prefix.length + 1));
}
export function catalog(env: Config) {
	const mode = env.PPT_BILLING_ENV;
	const id = env.PPT_PRODUCT_ID;
	if ((mode !== "sandbox" && mode !== "live") || !paddleId(id, "pro")) return null;
	const prices: Price[] = [];
	for (const tier of Object.keys(plans) as Tier[]) {
		const sku = env[("PPT_PRICE_" + tier.toUpperCase()) as keyof Config];
		if (!paddleId(sku, "pri") || prices.some(p => p.sku === sku)) return null;
		prices.push({ sku, tier, ...plans[tier] });
	}
	return { mode, id, prices };
}
export type Catalog = NonNullable<ReturnType<typeof catalog>>;

export function provider(env: Config) {
	const products = catalog(env);
	const key = env.PPT_PADDLE_API_KEY;
	const secret = env.PPT_PADDLE_WEBHOOK_SECRET;
	const pepper = env.PPT_SUBJECT_PEPPER;
	if (!products || !key || !secret || !pepper || key === secret || secret === pepper || secret.length < 20 ||
		!key.startsWith(products.mode === "live" ? "pdl_live_apikey_" : "pdl_sdbx_apikey_")) return null;
	const base = products.mode === "live" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
	const portalHost = products.mode === "live" ? "customer-portal.paddle.com" : "sandbox-customer-portal.paddle.com";
	const portal = paddleId(env.PPT_PORTAL_ID, "cpl") ? "https://" + portalHost + "/" + env.PPT_PORTAL_ID : null;
	return { ...products, base, key, secret, pepper, portal, enabled: !!portal && env.PPT_CHECKOUT_ENABLED === "true" };
}
export type Provider = NonNullable<ReturnType<typeof provider>>;
