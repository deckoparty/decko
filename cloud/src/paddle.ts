// Paddle Billing API 얇은 층 (구독 · 결제는 Paddle 이 맡고, 서버는 알림(webhook)으로 상태를 받아 권한을 정한다).
// 문서: https://developer.paddle.com/api-reference/overview
import { PLAN_IDS, type PlanId } from "./plans";
import type { Ctx, Env } from "./types";
import { HttpError, bytesToHex, safeEqual } from "./util";

const base = (env: Env) => (env.PADDLE_ENV === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com");

export const priceOf = (env: Env, plan: PlanId) => ({ basic: env.PADDLE_PRICE_BASIC, plus: env.PADDLE_PRICE_PLUS, pro: env.PADDLE_PRICE_PRO })[plan];

/** Paddle 가격 id → 요금제 */
export function planOfPrice(env: Env, priceId: string | undefined): PlanId | null {
	return PLAN_IDS.find((p) => priceOf(env, p) && priceOf(env, p) === priceId) ?? null;
}

export async function paddle<T = any>(c: Ctx, method: string, path: string, body?: unknown): Promise<T> {
	const res = await c.fetch(base(c.env) + path, {
		method,
		headers: { authorization: `Bearer ${c.env.PADDLE_API_KEY}`, "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const text = await res.text();
	const data = text ? JSON.parse(text) : {};
	if (!res.ok) {
		const e = data?.error ?? {};
		throw new HttpError(res.status === 409 ? 409 : 502, "paddle_error", e.detail ?? "결제 서비스 요청이 실패했습니다", { paddleCode: e.code });
	}
	return data.data as T;
}

/** 사용자의 Paddle 고객을 하나 보장한다 (같은 이메일이 이미 있으면 그것을 쓴다) */
export async function ensureCustomer(c: Ctx, email: string, name: string, userId: string): Promise<string> {
	try {
		return (await paddle<{ id: string }>(c, "POST", "/customers", { email, name: name || undefined, custom_data: { user_id: userId } })).id;
	} catch (e) {
		const m = e instanceof HttpError && e.status === 409 ? /ctm_[a-z0-9]+/.exec(e.message) : null;
		if (m) return m[0];
		throw e;
	}
}

/** Paddle-Signature: ts=<초>;h1=<HMAC-SHA256 hex>. 서명 대상은 `<ts>:<본문 그대로>`. 5분 넘은 알림은 되돌려 막는다 */
export async function verifyWebhook(secret: string, header: string | null, raw: string, nowMs: number): Promise<boolean> {
	if (!header || !secret) return false;
	const parts = Object.fromEntries(header.split(";").map((p) => p.split("=") as [string, string]));
	const ts = Number(parts.ts);
	if (!parts.h1 || !Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
	const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const sig = bytesToHex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}:${raw}`)));
	return safeEqual(sig, parts.h1);
}
